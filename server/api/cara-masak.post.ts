import { addMethodSchema } from '../../app/utils/validation'

export default defineEventHandler(async (event) => {
  const result = addMethodSchema.safeParse(await readBody(event))
  if (!result.success) throw createError({ statusCode: 400, statusMessage: 'Data cara masak tidak valid' })

  const { name, short, price, hpp } = result.data
  const id = name.toLowerCase()
  const sql = useDb()
  // Satu pernyataan agar metode dan semua harga produknya berhasil bersama.
  const [created] = await sql`
    WITH added AS (
      INSERT INTO cooking_methods (id, name, short, price, hpp)
      SELECT ${id}, ${name}, ${short}, ${price}, ${hpp}
      WHERE NOT EXISTS (SELECT FROM product_variants WHERE lower(name) = ${id})
      ON CONFLICT DO NOTHING RETURNING *
    ), variants AS (
      INSERT INTO product_variants (id, product_id, name, price, hpp)
      SELECT 'method:' || p.id || ':' || m.id, p.id, m.name, m.price, m.hpp
      FROM products p CROSS JOIN added m WHERE p.type = 'single'
    )
    SELECT id FROM added`
  if (!created) throw createError({ statusCode: 409, statusMessage: 'Nama atau kode sudah digunakan' })
  return { status: 'ok' }
})
