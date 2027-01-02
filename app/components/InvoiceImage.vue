<script setup lang="ts">
import { toPng } from 'html-to-image'
import { usePackageStore } from '~/stores/packages'
import type { CustomerOrder } from '~/types'
import { MERCHANT_INFO } from '~/utils/invoice'

interface PackageWithQty {
  id: string
  name: string
  price: number
  qty: number
  extraChiliOil: number
}

interface Props {
  customer: CustomerOrder
  poLabel: string
  getPackageById: (id: string) => { name: string; price?: number } | undefined
  getMenuName: (id: string) => string | undefined
  getHargaPorsi?: (menuId: string, caraMasak: string) => number
  isAddon?: (productId: string) => boolean
}

const props = defineProps<Props>()
const { methodOf } = usePackageStore()

const invoiceEl = ref<HTMLDivElement | null>(null)
const copying = ref(false)
const copied = ref(false)
const sharing = ref(false)
const downloadReady = ref<Blob | null>(null)

// ── Computed ──

const addonOf = (productId: string) => props.isAddon ? props.isAddon(productId) : productId === 'chili-oil'

const packagesWithQty = computed<PackageWithQty[]>(() => {
  return props.customer.items
    .filter(i => !methodOf(i.variant) && !addonOf(i.productId))
    .map(item => {
      const pkg = props.getPackageById(item.productId)
      return {
        id: item.productId,
        name: pkg?.name ?? item.productId,
        price: item.unitPrice ?? pkg?.price ?? 0,
        qty: item.qty,
        extraChiliOil: 0,
      }
    })
    .filter(p => p.qty > 0)
})

const matangLines = computed(() => {
  const items = props.customer.items.filter(i => methodOf(i.variant))
  return items.map(item => {
    const cm = methodOf(item.variant)!
    const harga = item.unitPrice || props.getHargaPorsi?.(item.productId, cm.id) || cm.price
    return {
      menuId: item.productId,
      caraMasak: cm,
      name: props.getMenuName(item.productId) ?? item.productId,
      jumlahPorsi: item.qty,
      harga,
      total: item.qty * harga,
    }
  })
})

const addonLines = computed(() =>
  props.customer.items
    .filter(i => addonOf(i.productId) && i.qty > 0)
    .map(item => {
      const pkg = props.getPackageById(item.productId)
      const price = item.unitPrice || pkg?.price || 0
      return {
        id: item.productId,
        name: pkg?.name ?? item.productId,
        qty: item.qty,
        price,
        total: item.qty * price,
      }
    }),
)

const subtotalItems = computed(() => {
  const pkgTotal = packagesWithQty.value.reduce((s, p) => s + p.price * p.qty, 0)
  const bkTotal = matangLines.value.reduce((s, b) => s + b.total, 0)
  const addonTotal = addonLines.value.reduce((s, a) => s + a.total, 0)
  return pkgTotal + bkTotal + addonTotal
})

const grandTotal = computed(() =>
  Math.max(0, subtotalItems.value + (props.customer.shippingFee || 0) - (props.customer.discount || 0)),
)

const hasItems = computed(() =>
  packagesWithQty.value.length > 0 || matangLines.value.length > 0,
)

// ── Image generation ──
// Capture the VISIBLE preview element (not a hidden clone) so fonts & layout
// are fully rendered. The preview is already displayed in the drawer.
async function generateImage(): Promise<Blob | null> {
  if (!invoiceEl.value) return null
  try {
    // Wait for Vue reactivity + browser paint to settle
    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => setTimeout(r, 100))

    const dataUrl = await toPng(invoiceEl.value, {
      quality: 1,
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      style: {
        transform: 'scale(1)',
        transformOrigin: 'top left',
      },
    })
    const bin = atob(dataUrl.split(',')[1]!)
    const buf = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
    return new Blob([buf], { type: 'image/png' })
  } catch (err) {
    console.error('InvoiceImage: failed to generate image', err)
    return null
  }
}

async function copyOrDownload() {
  if (copying.value) return
  copying.value = true
  copied.value = false
  downloadReady.value = null

  const blob = await generateImage()
  if (!blob) { copying.value = false; return }

  // Try clipboard first
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': blob }),
    ])
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
    return
  } catch {
    // Clipboard unsupported (Safari <16.4, HTTP, etc) → fallback to download
    downloadReady.value = blob
  } finally {
    copying.value = false
  }
}

async function shareImage() {
  if (sharing.value) return
  sharing.value = true
  const blob = await generateImage()
  if (!blob) { sharing.value = false; return }

  const file = new File([blob], `invoice-${props.customer.name}.png`, { type: 'image/png' })
  try {
    await navigator.share({ files: [file], title: `Invoice ${props.customer.name}` })
  } catch {
    // user cancelled or unsupported — silent
  } finally {
    sharing.value = false
  }
}

function downloadImage() {
  if (!downloadReady.value) return
  const url = URL.createObjectURL(downloadReady.value)
  const a = document.createElement('a')
  a.href = url
  a.download = `invoice-${props.customer.name}-${props.poLabel}.png`
  a.click()
  URL.revokeObjectURL(url)
  downloadReady.value = null
}

defineExpose({ generateImage, copyImageToClipboard: copyOrDownload })

function rp(n: number): string {
  return 'Rp' + n.toLocaleString('id-ID')
}

const itemNo = (i: number) => String(i + 1)
</script>

<template>
  <div class="space-y-4">
    <!-- ═══ Invoice preview — captured directly for PNG ═══ -->
    <div
      ref="invoiceEl"
      class="rounded-2xl border p-5 w-full"
      style="background: var(--color-cream-50); border-color: var(--color-cream-200); font-family: 'Plus Jakarta Sans', system-ui, sans-serif; box-sizing: border-box;"
    >
      <!-- Header -->
      <div class="text-center mb-5">
        <div class="text-2xl leading-tight">🥟✨🫶</div>
        <div class="font-display text-xl font-bold mt-0.5" style="color: var(--color-blue-600); letter-spacing: 0.5px;">{{ MERCHANT_INFO.name }}</div>
        <div class="text-[9px] font-semibold tracking-widest uppercase mt-0.5" style="color: var(--color-ink-400);">{{ MERCHANT_INFO.brand }}</div>
        <div class="inline-block mt-2 px-4 py-1.5 rounded-full text-xs font-bold" style="background: var(--color-blue-50); color: var(--color-blue-700);">{{ MERCHANT_INFO.title }}</div>
      </div>

      <!-- Customer -->
      <div class="rounded-xl border-2 border-dashed p-3.5 mb-4" style="background: white; border-color: var(--color-cream-200);">
        <div class="flex items-center gap-2 mb-0.5"><span class="text-sm">👤</span><span class="text-sm font-bold" style="color: var(--color-ink-900);">{{ customer.name }}</span></div>
        <div class="flex items-center gap-2"><span class="text-[11px]">📅</span><span class="text-[11px] font-semibold" style="color: var(--color-ink-500);">{{ poLabel }}</span></div>
      </div>

      <!-- Items table -->
      <div v-if="hasItems" class="rounded-xl border overflow-hidden" style="background: white; border-color: var(--color-cream-200);">
        <!-- Table header -->
        <div class="grid gap-0.5 px-3.5 py-2 text-[9px] font-bold uppercase tracking-wide" style="grid-template-columns: 24px 1fr 36px 70px 70px; background: var(--color-cream-100); color: var(--color-blue-600);">
          <div>No</div><div>Produk</div><div class="text-center">Qty</div><div class="text-right">Harga</div><div class="text-right">Total</div>
        </div>

        <div v-for="(pkg, i) in packagesWithQty" :key="pkg.id" class="grid gap-0.5 px-3.5 py-2" style="grid-template-columns: 24px 1fr 36px 70px 70px; border-top: 1px solid var(--color-cream-100);">
          <div class="text-[10px]" style="color: var(--color-ink-300); font-weight: 600;">{{ itemNo(i) }}</div>
          <div class="text-[11px] font-bold" style="color: var(--color-ink-900);">{{ pkg.name }}</div>
          <div class="text-[11px] text-center font-semibold" style="color: var(--color-ink-700);">{{ pkg.qty }}</div>
          <div class="text-[10px] text-right" style="color: var(--color-ink-500);">{{ rp(pkg.price) }}</div>
          <div class="text-[11px] text-right font-bold" style="color: var(--color-blue-600);">{{ rp(pkg.qty * pkg.price) }}</div>
        </div>

        <div v-for="item in matangLines" :key="item.menuId + item.caraMasak.id" class="grid gap-0.5 px-3.5 py-2" style="grid-template-columns: 24px 1fr 36px 70px 70px; border-top: 1px solid var(--color-cream-100);">
          <div class="text-[10px]" style="color: var(--color-ink-300);"></div>
          <div class="text-[11px] font-bold" style="color: var(--color-ink-900);">{{ item.name }}<span class="inline-block ml-1 px-1.5 py-0.5 rounded-full text-[8px] font-bold align-middle" :style="{ background: item.caraMasak.bg, color: item.caraMasak.fg }">{{ item.caraMasak.name }}</span></div>
          <div class="text-[11px] text-center font-semibold" style="color: var(--color-ink-700);">{{ item.jumlahPorsi }}</div>
          <div class="text-[10px] text-right" style="color: var(--color-ink-500);">{{ rp(item.harga) }}</div>
          <div class="text-[11px] text-right font-bold" style="color: var(--color-blue-600);">{{ rp(item.total) }}</div>
        </div>

        <div v-for="item in addonLines" :key="item.id" class="grid gap-0.5 px-3.5 py-2" style="grid-template-columns: 24px 1fr 36px 70px 70px; border-top: 1px solid var(--color-cream-100); background: var(--color-cream-50);">
          <div class="text-[10px]"></div>
          <div class="text-[11px] font-semibold" style="color: #B45309;">{{ item.name }}</div>
          <div class="text-[11px] text-center font-semibold" style="color: #B45309;">{{ item.qty }}</div>
          <div class="text-[10px] text-right" style="color: #B45309;">{{ rp(item.price) }}</div>
          <div class="text-[11px] text-right font-bold" style="color: #B45309;">{{ rp(item.total) }}</div>
        </div>

        <div v-if="customer.shippingFee > 0" class="grid gap-0.5 px-3.5 py-2" style="grid-template-columns: 24px 1fr 36px 70px 70px; border-top: 1px solid var(--color-cream-100);">
          <div class="text-[10px]"></div>
          <div class="text-[11px] font-semibold" style="color: var(--color-blue-600);">🚚 Ongkir</div>
          <div class="text-[11px] text-center"></div>
          <div class="text-[10px] text-right"></div>
          <div class="text-[11px] text-right font-bold" style="color: var(--color-blue-600);">{{ rp(customer.shippingFee) }}</div>
        </div>

        <div v-if="customer.discount > 0" class="grid gap-0.5 px-3.5 py-2" style="grid-template-columns: 24px 1fr 36px 70px 70px; border-top: 1px solid var(--color-cream-100);">
          <div class="text-[10px]"></div>
          <div class="text-[11px] font-semibold" style="color: #B91C1C;">🏷️ Diskon</div>
          <div class="text-[11px] text-center"></div>
          <div class="text-[10px] text-right"></div>
          <div class="text-[11px] text-right font-bold" style="color: #B91C1C;">−{{ rp(customer.discount) }}</div>
        </div>
      </div>

      <!-- Grand Total -->
      <div v-if="hasItems" class="mt-3 rounded-xl flex justify-between items-center px-4 py-3" style="background: var(--color-blue-500);">
        <span class="font-display text-sm font-bold text-white tracking-wider">TOTAL</span>
        <span class="font-display text-lg font-bold text-white">{{ rp(grandTotal) }}</span>
      </div>

      <!-- Payment Info -->
      <div class="mt-4 rounded-xl border-2 border-dashed p-3.5" style="background: white; border-color: var(--color-cream-200);">
        <div class="flex items-center gap-1.5 mb-1.5"><span class="text-sm">🏦</span><span class="text-[11px] font-bold" style="color: var(--color-ink-900);">Transfer ke:</span></div>
        <div class="text-sm font-bold" style="color: var(--color-blue-600);">{{ MERCHANT_INFO.bank }} {{ MERCHANT_INFO.accountNumber }}</div>
        <div class="text-[11px] font-semibold" style="color: var(--color-ink-500);">a.n. {{ MERCHANT_INFO.accountName }}</div>
      </div>

      <!-- Footer -->
      <div class="mt-4 text-center border-t-2 border-dotted pt-3.5" style="border-color: var(--color-cream-200);">
        <div class="text-[10px] leading-relaxed font-semibold" style="color: var(--color-ink-400);">{{ MERCHANT_INFO.phone1 }} / {{ MERCHANT_INFO.phone2 }}</div>
        <div class="text-[10px] font-semibold" style="color: var(--color-ink-400);">{{ MERCHANT_INFO.ig }} · {{ MERCHANT_INFO.address }}</div>
        <div class="mt-2 text-sm font-bold italic" style="color: var(--color-ink-500);">{{ MERCHANT_INFO.footer }} 🥟</div>
      </div>
    </div>

    <!-- ═══ Buttons ═══ -->
    <div class="flex gap-2.5">
      <!-- Copy / Download -->
      <button
        v-if="!downloadReady"
        @click="copyOrDownload"
        :disabled="copying || !hasItems"
        class="flex-1 rounded-xl py-3.5 text-sm font-bold active:scale-[0.97] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
        :class="copied ? 'bg-green-100 text-green-700' : copying ? 'bg-yellow-50 text-yellow-700' : 'text-white'"
        :style="!copied && !copying ? { background: 'var(--color-blue-500)' } : {}"
      >
        <span v-if="copied">✅</span>
        <span v-else-if="copying">⏳</span>
        <span v-else>📋</span>
        <span>{{ copied ? 'Tersalin!' : copying ? 'Memproses...' : 'Salin' }}</span>
      </button>
      <button v-else
        @click="downloadImage"
        class="flex-1 rounded-xl py-3.5 text-sm font-bold active:scale-[0.97] transition-all flex items-center justify-center gap-2"
        style="background: var(--color-cream-200); color: var(--color-ink-700);"
      >
        ⬇️ Download
      </button>

      <!-- Share (Web Share API) -->
      <button
        @click="shareImage"
        :disabled="sharing || !hasItems"
        class="flex-1 rounded-xl py-3.5 text-sm font-bold active:scale-[0.97] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
        :class="sharing ? 'bg-yellow-50 text-yellow-700' : 'text-white'"
        :style="!sharing ? { background: 'var(--color-blue-600)' } : {}"
      >
        <span v-if="sharing">⏳</span>
        <span v-else>📤</span>
        <span>{{ sharing ? 'Memproses...' : 'Share' }}</span>
      </button>
    </div>
  </div>
</template>
