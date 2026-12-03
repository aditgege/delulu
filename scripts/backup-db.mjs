#!/usr/bin/env node
/**
 * Logical backup of the Neon Postgres database into a single restorable .sql file
 * plus an optional JSON snapshot.
 *
 *   npm run db:backup
 *   npm run db:backup -- --out backups --schemas public,neon_auth
 *   npm run db:backup -- --no-json --clean
 *
 * Restore with: psql "$DATABASE_URL_UNPOOLED" -f backups/<file>.sql
 *
 * The dump is generated from the system catalogs (information_schema/pg_catalog)
 * because the local pg_dump client is older than the remote server and refuses
 * to connect. Data is written as portable INSERT statements so it can be
 * replayed by psql, the Neon HTTP driver, or PGlite.
 */
import { Pool, neonConfig } from '@neondatabase/serverless'
import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'

neonConfig.webSocketConstructor = globalThis.WebSocket

function readArgs(argv) {
  const opts = { out: 'backups', schemas: ['public'], json: true, clean: false, label: '' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--out') opts.out = argv[++i]
    else if (arg === '--schemas') opts.schemas = String(argv[++i]).split(',').map((s) => s.trim()).filter(Boolean)
    else if (arg === '--label') opts.label = argv[++i]
    else if (arg === '--no-json') opts.json = false
    else if (arg === '--clean') opts.clean = true
    else if (arg === '-h' || arg === '--help') {
      console.log('Usage: node scripts/backup-db.mjs [--out dir] [--schemas a,b] [--label name] [--clean] [--no-json]')
      process.exit(0)
    } else {
      console.error(`Unknown argument: ${arg}`)
      process.exit(2)
    }
  }
  return opts
}

const ident = (name) => `"${String(name).replace(/"/g, '""')}"`
const qualified = (schema, name) => `${ident(schema)}.${ident(name)}`

// E'' literal: backslashes doubled, quotes escaped, so newlines/unicode/backslashes survive.
const lit = (value) =>
  value === null || value === undefined ? 'NULL' : `E'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

const stamp = () => {
  const d = new Date()
  const p = (n, len = 2) => String(n).padStart(len, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

async function main() {
  const opts = readArgs(process.argv.slice(2))
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
  if (!connectionString) {
    console.error('DATABASE_URL (or DATABASE_URL_UNPOOLED) is not set. Try: npm run db:backup (uses .env)')
    process.exit(1)
  }

  const pool = new Pool({ connectionString, max: 1 })
  const client = await pool.connect()
  const out = []

  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')

    const {
      rows: [meta],
    } = await client.query('select current_database() as db, current_user as usr, version() as version')

    const { rows: tables } = await client.query(
      `select c.relname, n.nspname, c.relpersistence
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r' and n.nspname = any($1)
        order by n.nspname, c.relname`,
      [opts.schemas],
    )

    const { rows: sequences } = await client.query(
      `select schemaname, sequencename, data_type, start_value, min_value, max_value,
              increment_by, cycle, cache_size, last_value
         from pg_sequences where schemaname = any($1)
        order by schemaname, sequencename`,
      [opts.schemas],
    )

    const { rows: seqOwners } = await client.query(
      `select n.nspname as schema, c.relname as seq, tn.nspname as table_schema,
              t.relname as table_name, a.attname as column_name, d.deptype
         from pg_depend d
         join pg_class c on c.oid = d.objid and c.relkind = 'S'
         join pg_namespace n on n.oid = c.relnamespace
         join pg_class t on t.oid = d.refobjid
         join pg_namespace tn on tn.oid = t.relnamespace
         join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
        where d.classid = 'pg_class'::regclass and d.deptype in ('a', 'i')`,
    )
    // 'i' = identity columns: the sequence is implicit, do not script it separately.
    const ownedSeq = new Map(
      seqOwners.filter((r) => r.deptype === 'a').map((r) => [`${r.schema}.${r.seq}`, r]),
    )
    const implicitSeq = new Set(
      seqOwners.filter((r) => r.deptype === 'i').map((r) => `${r.schema}.${r.seq}`),
    )

    const counts = {}
    const jsonTables = {}

    out.push(
      '--',
      `-- Database backup: ${meta.db}`,
      `-- Server: ${meta.version}`,
      `-- Generated: ${new Date().toISOString()} by scripts/backup-db.mjs`,
      `-- Schemas: ${opts.schemas.join(', ')}${opts.label ? ` | label: ${opts.label}` : ''}`,
      '--',
      '',
      'SET statement_timeout = 0;',
      'SET lock_timeout = 0;',
      "SET client_encoding = 'UTF8';",
      'SET standard_conforming_strings = on;',
      'SET client_min_messages = warning;',
      '',
      'BEGIN;',
      '',
    )

    for (const schema of opts.schemas) {
      out.push(`CREATE SCHEMA IF NOT EXISTS ${ident(schema)};`)
    }
    out.push('')

    for (const seq of sequences) {
      const key = `${seq.schemaname}.${seq.sequencename}`
      if (implicitSeq.has(key)) continue
      out.push(
        `CREATE SEQUENCE IF NOT EXISTS ${qualified(seq.schemaname, seq.sequencename)}`,
        `    AS ${seq.data_type}`,
        `    START WITH ${seq.start_value}`,
        `    INCREMENT BY ${seq.increment_by}`,
        `    MINVALUE ${seq.min_value}`,
        `    MAXVALUE ${seq.max_value}`,
        `    CACHE ${seq.cache_size}`,
        `    ${seq.cycle ? 'CYCLE' : 'NO CYCLE'};`,
        '',
      )
    }

    // --- tables -------------------------------------------------------------
    const tableDefs = []
    for (const table of tables) {
      const rel = qualified(table.nspname, table.relname)

      const { rows: columns } = await client.query(
        `select a.attname, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull,
                pg_get_expr(d.adbin, d.adrelid) as default_expr, a.attidentity, a.attgenerated
           from pg_attribute a
           join pg_class c on c.oid = a.attrelid
           join pg_namespace n on n.oid = c.relnamespace
           left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
          where n.nspname = $1 and c.relname = $2 and a.attnum > 0 and not a.attisdropped
          order by a.attnum`,
        [table.nspname, table.relname],
      )

      const lines = columns.map((col) => {
        const parts = [`    ${ident(col.attname)} ${col.type}`]
        if (col.attgenerated === 's') parts.push(`GENERATED ALWAYS AS (${col.default_expr}) STORED`)
        else if (col.attidentity) {
          parts.push(`GENERATED ${col.attidentity === 'a' ? 'ALWAYS' : 'BY DEFAULT'} AS IDENTITY`)
        } else if (col.default_expr) parts.push(`DEFAULT ${col.default_expr}`)
        if (col.attnotnull) parts.push('NOT NULL')
        return parts.join(' ')
      })

      if (opts.clean) out.push(`DROP TABLE IF EXISTS ${rel} CASCADE;`)
      tableDefs.push(
        `CREATE TABLE IF NOT EXISTS ${rel} (\n${lines.join(',\n')}\n);`,
        '',
      )
    }
    out.push(...tableDefs)

    // --- primary keys, uniques, checks (before data so duplicates surface) ---
    const fkDefs = []
    for (const table of tables) {
      const rel = qualified(table.nspname, table.relname)
      const { rows: cons } = await client.query(
        `select conname, contype, pg_get_constraintdef(oid) as def
           from pg_constraint where conrelid = $1::regclass order by contype, conname`,
        [rel],
      )
      for (const con of cons) {
        if (con.contype === 'f') {
          fkDefs.push(`ALTER TABLE ${rel} ADD CONSTRAINT ${ident(con.conname)} ${con.def};`)
        } else if (con.contype === 'p' || con.contype === 'u' || con.contype === 'c' || con.contype === 'x') {
          out.push(`ALTER TABLE ${rel} ADD CONSTRAINT ${ident(con.conname)} ${con.def};`)
        }
      }
    }
    out.push('')

    // --- data ---------------------------------------------------------------
    for (const table of tables) {
      const rel = qualified(table.nspname, table.relname)
      const { rows: cols } = await client.query(
        `select attname from pg_attribute
          where attrelid = $1::regclass and attnum > 0 and not attisdropped and attgenerated = ''
          order by attnum`,
        [rel],
      )
      const colList = cols.map((c) => ident(c.attname)).join(', ')
      const selectList = cols.map((c) => `${ident(c.attname)}::text`).join(', ')

      const { rows } = await client.query(`select ${selectList} from ${rel} order by ctid`)
      counts[`${table.nspname}.${table.relname}`] = rows.length

      if (rows.length) {
        const rowsSql = rows.map(
          (row) => `  (${cols.map((c) => lit(row[c.attname])).join(', ')})`,
        )
        out.push(`-- ${table.nspname}.${table.relname}: ${rows.length} rows`)
        out.push(`INSERT INTO ${rel} (${colList}) VALUES`)
        out.push(`${rowsSql.join(',\n')};`)
        out.push('')
      } else {
        out.push(`-- ${table.nspname}.${table.relname}: empty`)
      }

      if (opts.json) {
        const { rows: raw } = await client.query(`select * from ${rel} order by ctid`)
        jsonTables[`${table.nspname}.${table.relname}`] = raw
      }
    }

    if (fkDefs.length) {
      out.push('-- foreign keys', ...fkDefs, '')
    }

    // --- indexes not implied by constraints --------------------------------
    for (const table of tables) {
      const rel = qualified(table.nspname, table.relname)
      const { rows: idx } = await client.query(
        `select pg_get_indexdef(i.indexrelid) as def
           from pg_index i
          where i.indrelid = $1::regclass
            and not exists (select 1 from pg_constraint c where c.conindid = i.indexrelid)
          order by def`,
        [rel],
      )
      for (const { def } of idx) out.push(`${def};`)
    }
    out.push('')

    // --- sequence positions -------------------------------------------------
    for (const seq of sequences) {
      const key = `${seq.schemaname}.${seq.sequencename}`
      const owner = ownedSeq.get(key)
      if (owner) {
        out.push(
          `ALTER SEQUENCE ${qualified(seq.schemaname, seq.sequencename)} OWNED BY ` +
            `${qualified(owner.table_schema, owner.table_name)}.${ident(owner.column_name)};`,
        )
      }
      if (seq.last_value !== null) {
        out.push(`SELECT setval('${qualified(seq.schemaname, seq.sequencename)}', ${seq.last_value}, true);`)
      }
    }

    out.push('', 'COMMIT;', '')
    await client.query('COMMIT')

    // --- write files --------------------------------------------------------
    const dir = resolve(opts.out)
    await mkdir(dir, { recursive: true })
    const base = `${meta.db}${opts.label ? '-' + opts.label.replace(/[^\w.-]+/g, '-') : ''}-${stamp()}`
    const sqlPath = join(dir, `${base}.sql`)
    const sql = out.join('\n')
    await writeFile(sqlPath, sql, 'utf8')

    const totalRows = Object.values(counts).reduce((a, b) => a + b, 0)
    const sha = createHash('sha256').update(sql).digest('hex')
    console.log(`SQL   ${sqlPath}  ${(Buffer.byteLength(sql) / 1024).toFixed(1)} KB  sha256=${sha.slice(0, 16)}…`)

    if (opts.json) {
      const jsonPath = join(dir, `${base}.json`)
      await writeFile(
        jsonPath,
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            database: meta.db,
            server: meta.version,
            serverUser: meta.usr,
            counts,
            tables: jsonTables,
          },
          null,
          2,
        ) + '\n',
        'utf8',
      )
      console.log(`JSON  ${jsonPath}`)
    }

    console.log(`\n${tables.length} tables, ${totalRows} rows:`)
    for (const [name, n] of Object.entries(counts)) console.log(`  ${String(n).padStart(6)}  ${name}`)
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {}
    throw error
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
