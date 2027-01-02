import { updateMethodSchema } from '../../app/utils/validation'

export default defineEventHandler(async (event) => {
  const result = updateMethodSchema.safeParse(await readBody(event))
  if (!result.success) throw createError({ statusCode: 400, statusMessage: 'Perubahan tidak valid' })

  const data = result.data
  const sql = useDb()
  // Toggle tidak boleh menimpa harga khusus per produk.
  const [updated] = 'active' in data
    ? await sql`UPDATE cooking_methods SET active = ${data.active} WHERE id = ${data.id} RETURNING id`
    : await sql`
      WITH changed AS (
        UPDATE cooking_methods SET price = ${data.price}, hpp = ${data.hpp}
        WHERE id = ${data.id} RETURNING *
      ), variants AS (
        UPDATE product_variants v
        SET price = m.price, hpp = m.hpp, legacy_hpp = coalesce(v.legacy_hpp, v.hpp, p.hpp, 0)
        FROM changed m, products p
        WHERE lower(v.name) = m.id AND v.product_id = p.id AND p.type = 'single'
      )
      SELECT id FROM changed`
  if (!updated) throw createError({ statusCode: 404, statusMessage: 'Cara masak tidak ditemukan' })
  return { status: 'ok' }
})
