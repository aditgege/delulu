import { describe, it, expect } from 'vitest'

// ─── Pure calcModal (sama kayak di laporan.vue) ───
function calcModal(
  customers: { items: { productId: string; variant?: string; qty: number }[] }[],
  hppLookup: Record<string, number>,
  variantHppLookup: Record<string, number>,
): number {
  let total = 0
  for (const c of customers) {
    for (const item of c.items) {
      let hpp = hppLookup[item.productId] ?? 0
      if (item.variant) {
        const key = `${item.productId}::${item.variant.toLowerCase()}`
        hpp = variantHppLookup[key] ?? hpp
      }
      total += hpp * item.qty
    }
  }
  return total
}

// ─── HPP values from DB seed ───
const HPP: Record<string, number> = {
  'paket-halu': 26000,
  'paket-when-ya': 26000,
  'paket-solulu': 26000,
  'siomay-ayam': 11000,
  'siomay-kepiting': 11000,
  'siomay-mozzarella': 11000,
  'siomay-nori': 11000,
  'siomay-seafood': 11000,
  'siomay-udang': 11000,
  'hisitkau': 11000,
  'lumpia-kulit-tahu-ayam': 11000,
  'lumpia-kulit-tahu-udang': 11000,
  'chili-oil': 2000,
}

const VARIANTS: Record<string, number> = {
  'siomay-ayam::bakar': 12000,
  'siomay-ayam::kukus': 11000,
  'siomay-kepiting::bakar': 12000,
  'siomay-kepiting::kukus': 11000,
  'siomay-mozzarella::bakar': 12000,
  'siomay-mozzarella::kukus': 11000,
  'siomay-nori::bakar': 12000,
  'siomay-nori::kukus': 11000,
  'siomay-seafood::bakar': 12000,
  'siomay-seafood::kukus': 11000,
  'siomay-udang::bakar': 12000,
  'siomay-udang::kukus': 11000,
  'hisitkau::bakar': 12000,
  'hisitkau::kukus': 11000,
  'lumpia-kulit-tahu-ayam::bakar': 12000,
  'lumpia-kulit-tahu-ayam::kukus': 11000,
  'lumpia-kulit-tahu-udang::bakar': 12000,
  'lumpia-kulit-tahu-udang::kukus': 11000,
}

// ─── PO 19 Juli 2026 data (dari API) ───
const poJuli19 = {
  label: '19 Juli 2026',
  customers: [
    { items: [{ productId: 'paket-solulu', qty: 1 }, { productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }, { productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'paket-solulu', qty: 1 }, { productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'paket-solulu', qty: 1 }] },
    { items: [{ productId: 'paket-solulu', qty: 1 }] },
    { items: [{ productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }] },
    { items: [{ productId: 'paket-solulu', qty: 1 }] },
    { items: [{ productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }] },
    { items: [{ productId: 'paket-solulu', qty: 1 }] },
  ],
}

// ─── PO 24-25 Juli 2026 data (dari API) ───
const poJuli24 = {
  label: '24-25 Juli 2026',
  customers: [
    { items: [{ productId: 'paket-when-ya', qty: 1 }, { productId: 'siomay-nori', variant: 'bakar', qty: 1 }, { productId: 'siomay-mozzarella', variant: 'bakar', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }, { productId: 'paket-solulu', qty: 1 }, { productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'siomay-ayam', variant: 'kukus', qty: 1 }] },
    { items: [{ productId: 'lumpia-kulit-tahu-ayam', variant: 'bakar', qty: 1 }] },
    { items: [{ productId: 'siomay-ayam', variant: 'kukus', qty: 1 }, { productId: 'siomay-mozzarella', variant: 'bakar', qty: 1 }] },
    { items: [{ productId: 'siomay-ayam', variant: 'kukus', qty: 1 }, { productId: 'siomay-nori', variant: 'bakar', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }, { productId: 'paket-solulu', qty: 1 }, { productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'siomay-ayam', variant: 'kukus', qty: 1 }, { productId: 'hisitkau', variant: 'bakar', qty: 1 }] },
    { items: [{ productId: 'siomay-mozzarella', variant: 'kukus', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }, { productId: 'paket-when-ya', qty: 1 }] },
    { items: [{ productId: 'paket-solulu', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }] },
    { items: [{ productId: 'paket-halu', qty: 1 }, { productId: 'lumpia-kulit-tahu-udang', variant: 'bakar', qty: 1 }] },
    { items: [{ productId: 'paket-when-ya', qty: 3 }] },
  ],
}

describe('calcModal', () => {
  it('PO 19 Juli — 16 paket × 26.000 = 416.000', () => {
    // 13 customer, total 16 item paket
    const modal = calcModal(poJuli19.customers, HPP, VARIANTS)
    expect(modal).toBe(416000)
  })

  it('PO 24-25 Juli — mixed paket+bakar/kukus = 555.000', () => {
    // Hitung manual: paket × 26000, bakar × 12000, kukus × 11000
    const modal = calcModal(poJuli24.customers, HPP, VARIANTS)
    expect(modal).toBe(555000)
  })

  it('tidak double count bakar/kukus', () => {
    const customers = [
      { items: [
        { productId: 'siomay-nori', variant: 'bakar', qty: 2 },
        { productId: 'siomay-ayam', variant: 'kukus', qty: 3 },
      ]},
    ]
    // Bakar × 2 = 24.000, Kukus × 3 = 33.000. Total = 57.000
    const result = calcModal(customers, HPP, VARIANTS)
    expect(result).toBe(12000 * 2 + 11000 * 3)
    // Kalau double count: 57000*2 = 114000. Pastikan bukan itu.
    expect(result).not.toBe(114000)
  })

  it('item tanpa variant — pakai HPP produk dasar', () => {
    expect(calcModal([{ items: [{ productId: 'paket-halu', qty: 1 }] }], HPP, VARIANTS)).toBe(26000)
    expect(calcModal([{ items: [{ productId: 'chili-oil', qty: 2 }] }], HPP, VARIANTS)).toBe(4000)
  })

  it('produk tidak dikenal — HPP 0', () => {
    expect(calcModal([{ items: [{ productId: 'tidak-ada', qty: 5 }] }], HPP, VARIANTS)).toBe(0)
  })

  it('empty customers — total 0', () => {
    expect(calcModal([], HPP, VARIANTS)).toBe(0)
  })

  it('total kedua PO = 971.000', () => {
    const total = calcModal(poJuli19.customers, HPP, VARIANTS) + calcModal(poJuli24.customers, HPP, VARIANTS)
    expect(total).toBe(971000)
  })
})
