
import { z } from 'zod'

const orderSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1),
    variant: z.string().trim().min(1).nullish(),
    qty: z.number().int().positive(),
    unitPrice: z.number().int().nonnegative(),
    unitHpp: z.number().int().nonnegative().nullish(),
  })),
})

export default defineEventHandler(async (event) => {
  const sql = useDb()
  const customerId = getRouterParam(event, 'customerId')
  const poId = getRouterParam(event, 'poId')
  const body = orderSchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Item tidak valid' })

  const [customers = [], existing = [], methods = []] = await sql.transaction([
    sql`SELECT id FROM order_customers WHERE id = ${customerId} AND po_id = ${poId}`,
    sql`SELECT id, product_id, lower(variant) AS variant, qty FROM order_items WHERE customer_id = ${customerId}`,
    sql`SELECT id FROM cooking_methods WHERE active`,
  ])
  if (!customers.length) throw createError({ statusCode: 404, statusMessage: 'Pembeli tidak ditemukan' })

  const active = new Set(methods.map(m => m.id))
  const changes = []
  const kept = new Set<number>()
  const seen = new Set<string>()
  for (const item of body.data.items) {
    const variant = item.variant?.toLowerCase() ?? null
    const key = JSON.stringify([item.productId, variant])
    if (seen.has(key)) throw createError({ statusCode: 400, statusMessage: 'Item ganda' })
    seen.add(key)
    const old = existing.find(i => i.product_id === item.productId && i.variant === variant)
    if (variant && !active.has(variant) && item.qty > (old?.qty ?? 0)) {
      throw createError({ statusCode: 409, statusMessage: 'Cara masak sudah nonaktif' })
    }
    if (old) {
      kept.add(old.id)
      changes.push(sql`UPDATE order_items SET qty = ${item.qty},
        unit_hpp = coalesce(unit_hpp, ${item.unitHpp ?? null})
        WHERE id = ${old.id} AND customer_id = ${customerId}`)
    } else {
      changes.push(sql`INSERT INTO order_items (customer_id, product_id, variant, qty, unit_price, unit_hpp)
        VALUES (${customerId}, ${item.productId}, ${variant}, ${item.qty}, ${item.unitPrice}, ${item.unitHpp ?? null})`)
    }
  }

  // Hanya hapus baris yang dikeluarkan dari pesanan. Semua perubahan harus berhasil bersama.
  for (const old of existing) {
    if (kept.has(old.id)) continue
    if (seen.has(JSON.stringify([old.product_id, old.variant]))) {
      throw createError({ statusCode: 409, statusMessage: 'Pesanan lama memiliki item ganda' })
    }
    changes.push(sql`DELETE FROM order_items WHERE id = ${old.id} AND customer_id = ${customerId}`)
  }
  if (changes.length) await sql.transaction(changes)
  return { status: 'ok' }
})
