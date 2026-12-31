import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePoStore } from './po'

describe('pesanan campuran per pembeli', () => {
  const request = vi.fn()
  const items = [
    { productId: 'halu', qty: 1, unitPrice: 35000 },
    { productId: 'ayam', variant: 'kukus', qty: 3, unitPrice: 16000 },
    { productId: 'ayam', variant: 'bakar', qty: 2, unitPrice: 18000 },
    { productId: 'ayam', variant: 'kuah keju', qty: 2, unitPrice: 18000 },
    { productId: 'chili', qty: 2, unitPrice: 2000 },
  ]

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('$fetch', request.mockReset().mockResolvedValue({ status: 'ok' }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('menyimpan tiap varian, lalu mengubah porsi dan status bayar tanpa menghilangkan item lain', async () => {
    const store = usePoStore()
    const po = await store.createOrder('Tes')
    const buyer = (await store.addCustomer(po.id, 'Ayu'))!
    await store.setCustomerItems(po.id, buyer.id, items)
    expect(request).toHaveBeenLastCalledWith(`/api/orders/${po.id}/customers/${buyer.id}/items`, {
      method: 'PUT', body: { items },
    })
    expect(store.orderTotal(po.id)).toBe(159000)

    const edited = items.filter(i => i.variant !== 'bakar')
      .map(i => i.variant === 'kukus' ? { ...i, qty: 2 } : i)
    await store.setCustomerItems(po.id, buyer.id, edited)
    await store.togglePaid(po.id, buyer.id)
    expect(store.getOrderById(po.id)?.customers[0]).toMatchObject({ items: edited, paid: true })
    expect(store.orderTotal(po.id)).toBe(107000)
  })

  it('mempertahankan pesanan di layar jika penyimpanan gagal', async () => {
    const store = usePoStore()
    const po = await store.createOrder('Tes')
    const buyer = (await store.addCustomer(po.id, 'Ayu'))!
    await store.setCustomerItems(po.id, buyer.id, items)
    request.mockRejectedValueOnce(new Error('Offline'))
    await expect(store.setCustomerItems(po.id, buyer.id, [])).rejects.toThrow('Offline')
    expect(store.getOrderById(po.id)?.customers[0]?.items).toEqual(items)
  })
})
