import type { CustomerOrder, Product } from '~/types'

// ─── Merchant Info ───

export const MERCHANT_INFO = {
  bank: 'BCA',
  accountNumber: '2802430397',
  accountName: 'LUSIANA ARLAN',
  brand: 'Love at first bite',
  name: 'Delulu Dimsum',
  title: 'NOTA PEMBELIAN',
  phone1: '082129897952',
  phone2: '082116815427',
  ig: '@deluludimsum',
  address: 'Jl Saluyu Indah III NO33',
  footer: 'Have a sweet day!',
} as const

// ─── Helpers ───

/** Format number as Rupiah string, e.g. 35000 → "Rp35.000" */
function rp(n: number): string {
  return 'Rp' + n.toLocaleString('id-ID')
}

/** Left-pad string to width */
function padL(s: string, w: number): string {
  return s.length >= w ? s : ' '.repeat(w - s.length) + s
}

/** Right-pad string to width */
function padR(s: string, w: number): string {
  return s.length >= w ? s : s + ' '.repeat(w - s.length)
}

// ─── Column widths ───
const W_NO = 5       // "1.   "
const W_PROD = 20    // product / item name
const W_QTY = 6      // qty / porsi
const W_PRICE = 12   // price per unit (e.g. "   Rp18.000")
const W_TOTAL = 14   // line total (e.g. "    Rp350.000")

/** Build a single item line with consistent column widths */
function itemLine(no: string, name: string, qty: string, price: string, total: string): string {
  return (
    padR(no, W_NO) +
    padR(name, W_PROD) +
    padL(qty, W_QTY) +
    padL(price, W_PRICE) +
    padL(total, W_TOTAL)
  )
}

function headerLine(col2: string): string {
  return itemLine('No.', col2, 'Qty', 'Harga', 'Total')
}

const ITEM_BODY_WIDTH = W_NO + W_PROD + W_QTY + W_PRICE

function separator(): string {
  return ' '.repeat(ITEM_BODY_WIDTH) + '─'.repeat(W_TOTAL)
}

// ─── Main formatter ───

export function formatInvoiceText(
  customer: CustomerOrder,
  poLabel: string,
  getProductById: (id: string) => Product | undefined,
): string {
  const lines: string[] = []

  // ── Header ──
  lines.push(MERCHANT_INFO.brand)
  lines.push(MERCHANT_INFO.name)
  lines.push(MERCHANT_INFO.title)
  lines.push('')

  // Bank info
  lines.push(MERCHANT_INFO.bank)
  lines.push(MERCHANT_INFO.accountNumber)
  lines.push(MERCHANT_INFO.accountName)
  lines.push('')

  // Customer & delivery
  lines.push(`Nama Pembeli: ${customer.name}`)
  lines.push(`Tanggal Pengiriman: ${poLabel}`)
  lines.push('')

  // ── Items ──
  let hasItems = false
  let total = 0
  let itemNo = 0
  if (customer.items.length > 0) {
    lines.push(headerLine('Produk'))
    for (const item of customer.items) {
      const product = getProductById(item.productId)
      if (!product) continue
      const price = item.unitPrice
      const qty = item.qty
      const lineTotal = price * qty
      total += lineTotal
      itemNo++
      hasItems = true
      const name = item.variant
        ? `${product.name} (${item.variant})`
        : product.name
      lines.push(itemLine(
        `${itemNo}.`,
        name,
        String(qty),
        rp(price),
        rp(lineTotal),
      ))
    }
  }

  // ── Totals ──
  if (hasItems) {
    // Shipping fee
    if (customer.shippingFee > 0) {
      total += customer.shippingFee
      lines.push(itemLine('', 'Ongkir', '', '', rp(customer.shippingFee)))
    }

    lines.push(separator())
    // TOTAL aligned left, amount right-aligned at total column
    lines.push('TOTAL' + ' '.repeat(ITEM_BODY_WIDTH - 'TOTAL'.length) + padL(rp(total), W_TOTAL))
  }

  // ── Footer ──
  lines.push('')
  lines.push('Transfer')
  lines.push(`${MERCHANT_INFO.bank} ${MERCHANT_INFO.accountNumber}`)
  lines.push(`a.n. ${MERCHANT_INFO.accountName}`)
  lines.push('')
  lines.push(`${MERCHANT_INFO.phone1} / ${MERCHANT_INFO.phone2}`)
  lines.push(MERCHANT_INFO.ig)
  lines.push(MERCHANT_INFO.address)
  lines.push('')
  lines.push(MERCHANT_INFO.footer)

  return lines.join('\n')
}
