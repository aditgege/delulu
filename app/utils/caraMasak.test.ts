import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { usePackageStore } from '~/stores/packages'
import { DEFAULT_METHODS, caraMasakOf } from './caraMasak'
import { computeNeeds } from './optimizer'
import { addMethodSchema, updateMethodSchema } from './validation'

const custom = { id: 'saus pedas', name: 'Saus Pedas', short: 'SP', price: 19000, hpp: 13000, active: false }

describe('Kelola cara masak', () => {
  it('menyediakan Goreng Rp17.000 dengan HPP Rp12.000 dan mempertahankan Bakar aktif', () => {
    expect(caraMasakOf('Goreng')).toMatchObject({ short: 'G', active: true, price: 17000, hpp: 12000 })
    expect(caraMasakOf('Bakar')?.active).toBe(true)
  })

  it('menyembunyikan metode nonaktif dari pilihan baru tanpa menghilangkan label dan HPP lama', () => {
    setActivePinia(createPinia())
    const store = usePackageStore()
    store.methods = [...DEFAULT_METHODS, custom]
    expect(store.activeMethods.some(m => m.id === custom.id)).toBe(false)
    expect(store.methodOf('Saus Pedas')?.short).toBe('SP')
    expect(store.getProductPrice('ayam', custom.id)).toBe(19000)
    store.variants = [{ id: 'v', productId: 'ayam', name: 'Saus Pedas', price: 21000, hpp: 15000, legacyHpp: 12000 }]
    const line = { productId: 'ayam', variant: custom.id, qty: 2, unitPrice: 17000 }
    expect(store.getProductPrice('ayam', custom.id)).toBe(21000)
    expect(store.getProductHpp('ayam', custom.id)).toBe(15000)
    expect(store.orderItemHpp(line)).toBe(12000)
    expect(store.orderItemHpp({ ...line, unitHpp: 13000 })).toBe(13000)
    expect(store.orderItemHpp({ ...line, unitHpp: 0 })).toBe(0)
  })

  it('menghitung Goreng, Bakar, dan metode nonaktif dalam satuan 4 pcs per porsi', () => {
    const [need] = computeNeeds([
      { productId: 'ayam', variant: 'goreng', qty: 2, unitPrice: 17000 },
      { productId: 'ayam', variant: 'Bakar', qty: 1, unitPrice: 18000 },
      { productId: 'ayam', variant: 'Saus Pedas', qty: 1, unitPrice: 19000 },
    ], [], [{ id: 'ayam', name: 'Ayam', unit: 'pcs' }], [{ menuId: 'ayam', qtyOnHand: 5 }], [...DEFAULT_METHODS, custom])
    expect(need).toMatchObject({ grossNeed: 16, netNeed: 11 })
  })

  it('menormalkan kode dan memisahkan perubahan status dari perubahan harga', () => {
    const data = { name: ' Saus Pedas ', short: 'sp', price: 19000, hpp: 13000 }
    expect(addMethodSchema.parse(data)).toMatchObject({ name: 'Saus Pedas', short: 'SP' })
    expect(addMethodSchema.safeParse({ ...data, name: 'a::b' }).success).toBe(false)
    expect(addMethodSchema.safeParse({ ...data, hpp: -1 }).success).toBe(false)
    expect(updateMethodSchema.safeParse({ id: 'bakar', active: false }).success).toBe(true)
    expect(updateMethodSchema.safeParse({ id: 'bakar', active: false, price: 1, hpp: 0 }).success).toBe(false)
  })
})
