<script setup lang="ts">
import { toPng } from 'html-to-image'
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
}

const props = defineProps<Props>()

const invoiceEl = ref<HTMLDivElement | null>(null)
const copying = ref(false)
const copied = ref(false)

// ── Computed ──

const packagesWithQty = computed<PackageWithQty[]>(() => {
  return props.customer.items
    .filter(i => {
      const v = i.variant?.toLowerCase()
      return v !== 'bakar' && v !== 'kukus' && i.productId !== 'chili-oil'
    })
    .map(item => {
      const pkg = props.getPackageById(item.productId)
      return {
        id: item.productId,
        name: pkg?.name ?? item.productId,
        price: pkg?.price ?? 0,
        qty: item.qty,
        extraChiliOil: 0,
      }
    })
    .filter(p => p.qty > 0)
})

const bakarKukusLines = computed(() => {
  const items = props.customer.items.filter(i => {
    const v = i.variant?.toLowerCase()
    return v === 'bakar' || v === 'kukus'
  })
  return items.map(item => {
    const cm = item.variant!.toLowerCase()
    const harga = props.getHargaPorsi?.(item.productId, cm) ?? (cm === 'bakar' ? 18000 : 16000)
    return {
      menuId: item.productId,
      caraMasak: cm as 'bakar' | 'kukus',
      name: props.getMenuName(item.productId) ?? item.productId,
      jumlahPorsi: item.qty,
      harga,
      total: item.qty * harga,
    }
  })
})

const chiliItem = computed(() =>
  props.customer.items.find(i => i.productId === 'chili-oil'),
)
const chiliCount = computed(() => chiliItem.value?.qty ?? 0)
const chiliTotal = computed(() => chiliCount.value * (chiliItem.value?.unitPrice ?? 2000))

const subtotalItems = computed(() => {
  const pkgTotal = packagesWithQty.value.reduce((s, p) => s + p.price * p.qty, 0)
  const bkTotal = bakarKukusLines.value.reduce((s, b) => s + b.total, 0)
  return pkgTotal + bkTotal + chiliTotal.value
})

const grandTotal = computed(() =>
  Math.max(0, subtotalItems.value + (props.customer.shippingFee || 0) - (props.customer.discount || 0)),
)

const hasItems = computed(() =>
  packagesWithQty.value.length > 0 || bakarKukusLines.value.length > 0,
)

// ── Image generation ──

async function generateImage(): Promise<Blob | null> {
  if (!invoiceEl.value) return null
  try {
    const dataUrl = await toPng(invoiceEl.value, {
      quality: 1,
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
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

async function copyImageToClipboard() {
  if (copying.value) return
  copying.value = true
  copied.value = false
  try {
    const blob = await generateImage()
    if (!blob) throw new Error('generate failed')
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': blob }),
    ])
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch (err) {
    console.error('copy failed', err)
  } finally {
    copying.value = false
  }
}

defineExpose({ generateImage, copyImageToClipboard })

function rp(n: number): string {
  return 'Rp' + n.toLocaleString('id-ID')
}

const itemNo = (i: number) => String(i + 1)
</script>

<template>
  <!-- Invoice preview — user sees this in dialog -->
  <div style="background: #fff8f6; border-radius: 24px; padding: 28px 20px; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; box-sizing: border-box; width: 100%;">
    <!-- Render target for html-to-image (cloned, so stays invisible) -->
    <div ref="invoiceEl" style="position: absolute; left: -9999px; top: 0; width: 600px; background: #fff8f6; border-radius: 24px; padding: 32px; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; box-sizing: border-box;">
      <!-- ═══ Header ═══ -->
      <div style="text-align: center; margin-bottom: 24px;">
        <div style="font-size: 28px; line-height: 1.4;">🥟✨🫶</div>
        <div style="margin-top: 4px; font-size: 22px; font-weight: 800; color: #e85d75; letter-spacing: 1px;">{{ MERCHANT_INFO.name }}</div>
        <div style="font-size: 10px; color: #f0a0b0; font-weight: 600; letter-spacing: 3px; text-transform: uppercase; margin-top: 2px;">{{ MERCHANT_INFO.brand }}</div>
        <div style="display: inline-block; margin-top: 10px; padding: 6px 20px; border-radius: 100px; background: #fce4ec; color: #d6335a; font-size: 13px; font-weight: 700; letter-spacing: 1px;">{{ MERCHANT_INFO.title }}</div>
      </div>
      <div style="background: #ffffff; border-radius: 16px; padding: 16px 20px; margin-bottom: 16px; border: 2px dashed #fbc4c4;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;"><span style="font-size: 16px;">👤</span><span style="font-size: 14px; font-weight: 700; color: #2d2d2d;">{{ customer.name }}</span></div>
        <div style="display: flex; align-items: center; gap: 8px;"><span style="font-size: 12px;">📅</span><span style="font-size: 12px; color: #888; font-weight: 500;">{{ poLabel }}</span></div>
      </div>
      <div v-if="hasItems" style="background: #ffffff; border-radius: 16px; overflow: hidden; border: 2px dashed #fbc4c4;">
        <div style="display: grid; grid-template-columns: 32px 1fr 48px 90px 90px; gap: 4px; padding: 10px 16px; background: #fce4ec; font-size: 10px; font-weight: 700; color: #d6335a; text-transform: uppercase; letter-spacing: 0.5px;">
          <div>No</div><div>Produk</div><div style="text-align: center;">Qty</div><div style="text-align: right;">Harga</div><div style="text-align: right;">Total</div>
        </div>
        <div v-for="(pkg, i) in packagesWithQty" :key="pkg.id" style="display: grid; grid-template-columns: 32px 1fr 48px 90px 90px; gap: 4px; padding: 10px 16px; border-top: 1px solid #fce4ec;">
          <div style="font-size: 11px; color: #bbb; font-weight: 600;">{{ itemNo(i) }}</div>
          <div style="font-size: 12px; font-weight: 700; color: #2d2d2d;">{{ pkg.name }}</div>
          <div style="font-size: 12px; text-align: center; font-weight: 600; color: #555;">{{ pkg.qty }}</div>
          <div style="font-size: 11px; text-align: right; color: #888;">{{ rp(pkg.price) }}</div>
          <div style="font-size: 12px; text-align: right; font-weight: 700; color: #e85d75;">{{ rp(pkg.qty * pkg.price) }}</div>
        </div>
        <div v-for="item in bakarKukusLines" :key="item.menuId + item.caraMasak" style="display: grid; grid-template-columns: 32px 1fr 48px 90px 90px; gap: 4px; padding: 10px 16px; border-top: 1px solid #fce4ec;">
          <div style="font-size: 11px; color: #bbb; font-weight: 600;"></div>
          <div style="font-size: 12px; font-weight: 700; color: #2d2d2d;">{{ item.name }}<span style="display: inline-block; padding: 1px 8px; border-radius: 100px; font-size: 9px; font-weight: 700; margin-left: 4px; vertical-align: middle;" :style="{ background: item.caraMasak === 'bakar' ? '#fff0e6' : '#e6f0ff', color: item.caraMasak === 'bakar' ? '#c2410c' : '#1d4ed8' }">{{ item.caraMasak === 'bakar' ? 'Bakar' : 'Kukus' }}</span></div>
          <div style="font-size: 12px; text-align: center; font-weight: 600; color: #555;">{{ item.jumlahPorsi }}</div>
          <div style="font-size: 11px; text-align: right; color: #888;">{{ rp(item.harga) }}</div>
          <div style="font-size: 12px; text-align: right; font-weight: 700; color: #e85d75;">{{ rp(item.total) }}</div>
        </div>
        <div v-if="chiliCount > 0" style="display: grid; grid-template-columns: 32px 1fr 48px 90px 90px; gap: 4px; padding: 10px 16px; border-top: 1px solid #fce4ec; background: #fffbeb;">
          <div style="font-size: 11px; color: #bbb;"></div>
          <div style="font-size: 12px; font-weight: 600; color: #b45309;">🌶️ Extra Chili Oil</div>
          <div style="font-size: 12px; text-align: center; font-weight: 600; color: #b45309;">{{ chiliCount }}</div>
          <div style="font-size: 11px; text-align: right; color: #b45309;">{{ rp(2000) }}</div>
          <div style="font-size: 12px; text-align: right; font-weight: 700; color: #b45309;">{{ rp(chiliTotal) }}</div>
        </div>
        <div v-if="customer.shippingFee > 0" style="display: grid; grid-template-columns: 32px 1fr 48px 90px 90px; gap: 4px; padding: 10px 16px; border-top: 1px solid #fce4ec; background: #f0f9ff;">
          <div style="font-size: 11px; color: #bbb;"></div>
          <div style="font-size: 12px; font-weight: 600; color: #0369a1;">🚚 Ongkir</div>
          <div style="font-size: 12px; text-align: center;"></div>
          <div style="font-size: 11px; text-align: right;"></div>
          <div style="font-size: 12px; text-align: right; font-weight: 700; color: #0369a1;">{{ rp(customer.shippingFee) }}</div>
        </div>
        <div v-if="customer.discount > 0" style="display: grid; grid-template-columns: 32px 1fr 48px 90px 90px; gap: 4px; padding: 10px 16px; border-top: 1px solid #fce4ec; background: #fef2f2;">
          <div style="font-size: 11px; color: #bbb;"></div>
          <div style="font-size: 12px; font-weight: 600; color: #b91c1c;">🏷️ Diskon</div>
          <div style="font-size: 12px; text-align: center;"></div>
          <div style="font-size: 11px; text-align: right;"></div>
          <div style="font-size: 12px; text-align: right; font-weight: 700; color: #b91c1c;">−{{ rp(customer.discount) }}</div>
        </div>
      </div>
      <div v-if="hasItems" style="margin-top: 12px; background: #e85d75; border-radius: 16px; padding: 14px 20px; display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 14px; font-weight: 800; color: #ffffff; letter-spacing: 1px;">TOTAL</span>
        <span style="font-size: 20px; font-weight: 800; color: #ffffff;">{{ rp(grandTotal) }}</span>
      </div>
      <div style="margin-top: 20px; background: #ffffff; border-radius: 16px; padding: 16px 20px; border: 2px dashed #fbc4c4;">
        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px;"><span style="font-size: 14px;">🏦</span><span style="font-size: 12px; font-weight: 700; color: #2d2d2d;">Transfer ke:</span></div>
        <div style="font-size: 14px; font-weight: 800; color: #e85d75;">{{ MERCHANT_INFO.bank }} {{ MERCHANT_INFO.accountNumber }}</div>
        <div style="font-size: 12px; color: #888; font-weight: 500;">a.n. {{ MERCHANT_INFO.accountName }}</div>
      </div>
      <div style="margin-top: 20px; text-align: center; border-top: 2px dotted #fbc4c4; padding-top: 16px;">
        <div style="font-size: 11px; color: #f0a0b0; line-height: 1.8; font-weight: 500;">{{ MERCHANT_INFO.phone1 }} / {{ MERCHANT_INFO.phone2 }}</div>
        <div style="font-size: 11px; color: #f0a0b0; font-weight: 500;">{{ MERCHANT_INFO.ig }} · {{ MERCHANT_INFO.address }}</div>
        <div style="margin-top: 10px; font-size: 13px; font-weight: 700; color: #e85d75; font-style: italic;">{{ MERCHANT_INFO.footer }} 🥟</div>
      </div>
    </div>

    <!-- ═══ Visible preview (same content, scaled to fit dialog) ═══ -->
    <div style="overflow-x: auto;">
      <div style="width: 600px; margin: 0 auto;">
        <div style="text-align: center; margin-bottom: 20px;">
          <div style="font-size: 26px; line-height: 1.4;">🥟✨🫶</div>
          <div style="margin-top: 4px; font-size: 20px; font-weight: 800; color: #e85d75; letter-spacing: 1px;">{{ MERCHANT_INFO.name }}</div>
          <div style="font-size: 9px; color: #f0a0b0; font-weight: 600; letter-spacing: 3px; text-transform: uppercase; margin-top: 2px;">{{ MERCHANT_INFO.brand }}</div>
          <div style="display: inline-block; margin-top: 8px; padding: 4px 18px; border-radius: 100px; background: #fce4ec; color: #d6335a; font-size: 12px; font-weight: 700; letter-spacing: 1px;">{{ MERCHANT_INFO.title }}</div>
        </div>
        <div style="background: #ffffff; border-radius: 14px; padding: 14px 18px; margin-bottom: 14px; border: 2px dashed #fbc4c4;">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 2px;"><span style="font-size: 14px;">👤</span><span style="font-size: 13px; font-weight: 700; color: #2d2d2d;">{{ customer.name }}</span></div>
          <div style="display: flex; align-items: center; gap: 8px;"><span style="font-size: 11px;">📅</span><span style="font-size: 11px; color: #888; font-weight: 500;">{{ poLabel }}</span></div>
        </div>
        <div v-if="hasItems" style="background: #ffffff; border-radius: 14px; overflow: hidden; border: 2px dashed #fbc4c4;">
          <div style="display: grid; grid-template-columns: 28px 1fr 44px 80px 80px; gap: 2px; padding: 8px 14px; background: #fce4ec; font-size: 9px; font-weight: 700; color: #d6335a; text-transform: uppercase; letter-spacing: 0.5px;">
            <div>No</div><div>Produk</div><div style="text-align: center;">Qty</div><div style="text-align: right;">Harga</div><div style="text-align: right;">Total</div>
          </div>
          <div v-for="(pkg, i) in packagesWithQty" :key="pkg.id" style="display: grid; grid-template-columns: 28px 1fr 44px 80px 80px; gap: 2px; padding: 8px 14px; border-top: 1px solid #fce4ec;">
            <div style="font-size: 10px; color: #bbb; font-weight: 600;">{{ itemNo(i) }}</div>
            <div style="font-size: 11px; font-weight: 700; color: #2d2d2d;">{{ pkg.name }}</div>
            <div style="font-size: 11px; text-align: center; font-weight: 600; color: #555;">{{ pkg.qty }}</div>
            <div style="font-size: 10px; text-align: right; color: #888;">{{ rp(pkg.price) }}</div>
            <div style="font-size: 11px; text-align: right; font-weight: 700; color: #e85d75;">{{ rp(pkg.qty * pkg.price) }}</div>
          </div>
          <div v-for="item in bakarKukusLines" :key="item.menuId + item.caraMasak" style="display: grid; grid-template-columns: 28px 1fr 44px 80px 80px; gap: 2px; padding: 8px 14px; border-top: 1px solid #fce4ec;">
            <div style="font-size: 10px; color: #bbb;"></div>
            <div style="font-size: 11px; font-weight: 700; color: #2d2d2d;">{{ item.name }}<span style="display: inline-block; padding: 1px 6px; border-radius: 100px; font-size: 8px; font-weight: 700; margin-left: 4px; vertical-align: middle;" :style="{ background: item.caraMasak === 'bakar' ? '#fff0e6' : '#e6f0ff', color: item.caraMasak === 'bakar' ? '#c2410c' : '#1d4ed8' }">{{ item.caraMasak === 'bakar' ? 'Bakar' : 'Kukus' }}</span></div>
            <div style="font-size: 11px; text-align: center; font-weight: 600; color: #555;">{{ item.jumlahPorsi }}</div>
            <div style="font-size: 10px; text-align: right; color: #888;">{{ rp(item.harga) }}</div>
            <div style="font-size: 11px; text-align: right; font-weight: 700; color: #e85d75;">{{ rp(item.total) }}</div>
          </div>
          <div v-if="chiliCount > 0" style="display: grid; grid-template-columns: 28px 1fr 44px 80px 80px; gap: 2px; padding: 8px 14px; border-top: 1px solid #fce4ec; background: #fffbeb;">
            <div style="font-size: 10px; color: #bbb;"></div>
            <div style="font-size: 11px; font-weight: 600; color: #b45309;">🌶️ Extra Chili Oil</div>
            <div style="font-size: 11px; text-align: center; font-weight: 600; color: #b45309;">{{ chiliCount }}</div>
            <div style="font-size: 10px; text-align: right; color: #b45309;">{{ rp(2000) }}</div>
            <div style="font-size: 11px; text-align: right; font-weight: 700; color: #b45309;">{{ rp(chiliTotal) }}</div>
          </div>
          <div v-if="customer.shippingFee > 0" style="display: grid; grid-template-columns: 28px 1fr 44px 80px 80px; gap: 2px; padding: 8px 14px; border-top: 1px solid #fce4ec; background: #f0f9ff;">
            <div style="font-size: 10px; color: #bbb;"></div>
            <div style="font-size: 11px; font-weight: 600; color: #0369a1;">🚚 Ongkir</div>
            <div style="font-size: 11px; text-align: center;"></div>
            <div style="font-size: 10px; text-align: right;"></div>
            <div style="font-size: 11px; text-align: right; font-weight: 700; color: #0369a1;">{{ rp(customer.shippingFee) }}</div>
          </div>
          <div v-if="customer.discount > 0" style="display: grid; grid-template-columns: 28px 1fr 44px 80px 80px; gap: 2px; padding: 8px 14px; border-top: 1px solid #fce4ec; background: #fef2f2;">
            <div style="font-size: 10px; color: #bbb;"></div>
            <div style="font-size: 11px; font-weight: 600; color: #b91c1c;">🏷️ Diskon</div>
            <div style="font-size: 11px; text-align: center;"></div>
            <div style="font-size: 10px; text-align: right;"></div>
            <div style="font-size: 11px; text-align: right; font-weight: 700; color: #b91c1c;">−{{ rp(customer.discount) }}</div>
          </div>
        </div>
        <div v-if="hasItems" style="margin-top: 10px; background: #e85d75; border-radius: 14px; padding: 12px 18px; display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 13px; font-weight: 800; color: #ffffff; letter-spacing: 1px;">TOTAL</span>
          <span style="font-size: 18px; font-weight: 800; color: #ffffff;">{{ rp(grandTotal) }}</span>
        </div>
        <div style="margin-top: 16px; background: #ffffff; border-radius: 14px; padding: 14px 18px; border: 2px dashed #fbc4c4;">
          <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px;"><span style="font-size: 13px;">🏦</span><span style="font-size: 11px; font-weight: 700; color: #2d2d2d;">Transfer ke:</span></div>
          <div style="font-size: 13px; font-weight: 800; color: #e85d75;">{{ MERCHANT_INFO.bank }} {{ MERCHANT_INFO.accountNumber }}</div>
          <div style="font-size: 11px; color: #888; font-weight: 500;">a.n. {{ MERCHANT_INFO.accountName }}</div>
        </div>
        <div style="margin-top: 16px; text-align: center; border-top: 2px dotted #fbc4c4; padding-top: 14px;">
          <div style="font-size: 10px; color: #f0a0b0; line-height: 1.8; font-weight: 500;">{{ MERCHANT_INFO.phone1 }} / {{ MERCHANT_INFO.phone2 }}</div>
          <div style="font-size: 10px; color: #f0a0b0; font-weight: 500;">{{ MERCHANT_INFO.ig }} · {{ MERCHANT_INFO.address }}</div>
          <div style="margin-top: 8px; font-size: 12px; font-weight: 700; color: #e85d75; font-style: italic;">{{ MERCHANT_INFO.footer }} 🥟</div>
        </div>
      </div>
    </div>

    <!-- ═══ Copy Button ═══ -->
    <div style="margin-top: 12px;">
      <button
        @click="copyImageToClipboard"
        :disabled="copying || !hasItems"
        style="width: 100%; padding: 12px 0; border-radius: 14px; border: none; font-size: 13px; font-weight: 700; cursor: pointer; transition: all 0.15s; display: flex; align-items: center; justify-content: center; gap: 8px;"
        :style="{
          background: copied ? '#d1fae5' : copying ? '#fef3c7' : '#e85d75',
          color: copied ? '#065f46' : copying ? '#92400e' : '#ffffff',
          opacity: (!hasItems || copying) ? 0.6 : 1,
        }"
      >
        <span v-if="copied">✅</span>
        <span v-else-if="copying">⏳</span>
        <span v-else>📋</span>
        <span>{{ copied ? 'Tersalin!' : copying ? 'Memproses...' : 'Salin Invoice' }}</span>
      </button>
    </div>
  </div>
</template>
