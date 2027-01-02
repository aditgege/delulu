import type { CookingMethod } from '../../app/types'

export default defineEventHandler(async () => {
  const sql = useDb()
  const rows = await sql`SELECT id, name, short, price, hpp, active FROM cooking_methods
    ORDER BY CASE id WHEN 'kukus' THEN 1 WHEN 'bakar' THEN 2 WHEN 'goreng' THEN 3
      WHEN 'kuah keju' THEN 4 ELSE 5 END, name`
  return rows as CookingMethod[]
})
