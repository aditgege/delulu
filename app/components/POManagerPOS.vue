<script setup lang="ts">
import { usePoStore } from '~/stores/po'
import { usePackageStore } from '~/stores/packages'
import type { CustomerOrder, OrderLine } from '~/types'

const props = defineProps<{ poId: string }>()

const poStore = usePoStore()
const pkgStore = usePackageStore()

const { methodOf } = pkgStore
const po = computed(() => poStore.getOrderById(props.poId))
const allProducts = computed(() => pkgStore.getAllPackages())
const bundleProducts = computed(() => allProducts.value.filter(p => p.type === 'bundle'))
const singleProducts = computed(() => allProducts.value.filter(p => p.type === 'single'))
const addonProducts = computed(() => allProducts.value.filter(p => p.type === 'addon'))

// ── Form state (single customer) ──
const editingCustomerId = ref<string | null>(null)
const name = ref('')
const items = ref<Record<string, number>>({})
const bkItems = ref<Record<string, number>>({}) // key: "menuId::caraMasak"
const addonQty = ref<Record<string, number>>({})
const shippingFee = ref(0)
const discount = ref(0)
const paid = ref(false)
const shipped = ref(false)
const saving = ref(false)
const saveError = ref('')

function resetForm() {
  saveError.value = ''
  editingCustomerId.value = null
  name.value = ''
  items.value = {}
  bkItems.value = {}
  addonQty.value = {}
  shippingFee.value = 0
  discount.value = 0
  paid.value = false
  shipped.value = false
}

function loadCustomer(c: CustomerOrder) {
  saveError.value = ''
  editingCustomerId.value = c.id
  name.value = c.name
  items.value = {}
  bkItems.value = {}
  addonQty.value = {}
  for (const item of (c.items || [])) {
    const cm = methodOf(item.variant)
    if (cm) {
      bkItems.value[`${item.productId}::${cm.id}`] = item.qty
    } else if (item.variant) {
      continue
    } else if (isAddon(item.productId)) {
      addonQty.value[item.productId] = item.qty
    } else {
      items.value[item.productId] = item.qty
    }
  }
  shippingFee.value = c.shippingFee || 0
  discount.value = c.discount || 0
  paid.value = c.paid
  shipped.value = c.shipped
}

function getQty(pkgId: string) { return items.value[pkgId] || 0 }
function incQty(pkgId: string) { items.value[pkgId] = (items.value[pkgId] || 0) + 1 }
function decQty(pkgId: string) {
  const cur = items.value[pkgId] || 0
  if (cur <= 1) delete items.value[pkgId]
  else items.value[pkgId] = cur - 1
}

function getBk(key: string) { return bkItems.value[key] || 0 }
function incBk(menuId: string, cm: string) {
  if (!methodOf(cm)?.active) return
  const key = `${menuId}::${cm}`
  bkItems.value[key] = (bkItems.value[key] || 0) + 1
}
function decBk(menuId: string, cm: string) {
  const key = `${menuId}::${cm}`
  const cur = bkItems.value[key] || 0
  if (cur <= 1) delete bkItems.value[key]
  else bkItems.value[key] = cur - 1
}

function selectedMethods(menuId: string) {
  return pkgStore.cookingMethods.filter(cm => getBk(`${menuId}::${cm.id}`) > 0)
}

function isAddon(productId: string) { return pkgStore.getProductById(productId)?.type === 'addon' }
function getAddon(id: string) { return addonQty.value[id] || 0 }
function incAddon(id: string) { addonQty.value[id] = getAddon(id) + 1 }
function decAddon(id: string) {
  const cur = getAddon(id)
  if (cur <= 1) delete addonQty.value[id]
  else addonQty.value[id] = cur - 1
}

// ── Totals ──
function fmtRp(n: number) { return 'Rp ' + (n || 0).toLocaleString('id-ID') }

// Pertahankan harga dan HPP saat mengedit pesanan yang sudah tersimpan.
const originalLines = computed(() =>
  po.value?.customers.find(c => c.id === editingCustomerId.value)?.items ?? [],
)

function formLine(productId: string, qty: number, variant?: string): OrderLine {
  const original = originalLines.value.find(line =>
    line.productId === productId && line.variant?.toLowerCase() === variant,
  )
  return {
    productId, variant, qty,
    unitPrice: original?.unitPrice ?? pkgStore.getProductPrice(productId, variant),
    unitHpp: original ? pkgStore.orderItemHpp(original) : pkgStore.getProductHpp(productId, variant),
  }
}

const formItems = computed(() => {
  const lines: OrderLine[] = []
  for (const p of bundleProducts.value) {
    const qty = getQty(p.id)
    if (qty > 0) lines.push(formLine(p.id, qty))
  }
  for (const [key, qty] of Object.entries(bkItems.value)) {
    const [productId, variant] = key.split('::')
    if (!productId || !variant || qty <= 0) continue
    lines.push(formLine(productId, qty, variant))
  }
  for (const p of addonProducts.value) {
    const qty = getAddon(p.id)
    if (qty > 0) lines.push(formLine(p.id, qty))
  }
  // Simpan baris lama yang tidak memiliki kontrol pada form saat ini.
  const other = originalLines.value.filter(line => line.variant
    ? !methodOf(line.variant)
    : !bundleProducts.value.some(p => p.id === line.productId) && !isAddon(line.productId))
  return [...lines, ...other]
})

const totalForm = computed(() => {
  const subtotal = formItems.value.reduce((sum, item) => sum + item.qty * item.unitPrice, 0)
  return Math.max(0, subtotal + (shippingFee.value || 0) - (discount.value || 0))
})

// ── Save ──
async function saveCustomer() {
  if (!name.value.trim() || !po.value || saving.value || !pkgStore.loaded) return
  saveError.value = ''
  saving.value = true
  try {
    const customer = editingCustomerId.value
      ? po.value.customers.find(c => c.id === editingCustomerId.value)
      : await poStore.addCustomer(props.poId, name.value.trim())
    if (!customer) return
    editingCustomerId.value = customer.id

    await poStore.setCustomerItems(props.poId, customer.id, formItems.value)
    if (shippingFee.value !== customer.shippingFee) await poStore.setShippingFee(props.poId, customer.id, shippingFee.value)
    if (discount.value !== customer.discount) await poStore.setDiscount(props.poId, customer.id, discount.value)
    if (paid.value !== customer.paid) await poStore.togglePaid(props.poId, customer.id)
    if (shipped.value !== customer.shipped) await poStore.toggleShipped(props.poId, customer.id)
    resetForm()
  } catch (err) {
    saveError.value = (err as { statusCode?: number }).statusCode === 409
      ? 'Pesanan tidak dapat diperbarui. Cek status cara masak dan item ganda, lalu muat ulang.'
      : 'Gagal menyimpan pesanan. Periksa koneksi lalu coba lagi.'
  } finally { saving.value = false }
}

// ── Delete customer ──
async function deleteCustomer(id: string) {
  if (!po.value) return
  if (editingCustomerId.value === id) resetForm()
  await poStore.removeCustomer(props.poId, id)
}

// ── Invoice ──
const showInvoiceDrawer = ref(false)
const invoiceCustomer = ref<CustomerOrder | null>(null)

function openInvoice(c: CustomerOrder) {
  invoiceCustomer.value = c
  showInvoiceDrawer.value = true
}
function closeInvoice() {
  showInvoiceDrawer.value = false
  setTimeout(() => { invoiceCustomer.value = null }, 300)
}

function getPackageById(id: string): { name: string; price?: number } | undefined {
  const p = pkgStore.getProductById(id)
  return p ? { name: p.name, price: p.basePrice } : undefined
}
function getMenuName(id: string) {
  return pkgStore.getMenuById(id)?.name
}
function getHargaPorsi(menuId: string, caraMasak: string) {
  return pkgStore.getProductPrice(menuId, caraMasak)
}

// ── Emoji ──
const emojiMap: Record<string, string> = {
  'paket-halu': '🌟', 'paket-when-ya': '✨', 'paket-solulu': '🌈',
  'siomay-ayam': '🥟', 'siomay-udang': '🍤', 'siomay-kepiting': '🦀',
  'siomay-seafood': '🦐', 'siomay-nori': '🌿', 'siomay-mozzarella': '🧀',
  'hisitkau': '🥢', 'lumpia-kulit-tahu-ayam': '🌯', 'lumpia-kulit-tahu-udang': '🥟',
  'chili-oil': '🌶️',
}
function e(id: string) { return emojiMap[id] || '📦' }
function mn(id: string) { return pkgStore.getMenuById(id)?.name || id }
function pn(id: string) { return pkgStore.getProductById(id)?.name || id }

// ── Delete PO with PIN ──
const deleting = ref(false)
const pinInput = ref('')
const pinError = ref(false)
const pinLoading = ref(false)

function startDelete() { deleting.value = true; pinInput.value = ''; pinError.value = false }
function cancelDelete() { deleting.value = false; pinInput.value = ''; pinError.value = false }
async function confirmDelete() {
  if (!pinInput.value) return
  pinLoading.value = true; pinError.value = false
  try {
    const res = await $fetch<{ status: string }>('/api/auth', { method: 'PUT', body: { pin: pinInput.value } })
    if (res.status === 'ok') {
      await poStore.deleteOrder(props.poId)
      navigateTo('/')
    } else { pinError.value = true }
  } catch { pinError.value = true }
  finally { pinLoading.value = false }
}
</script>

<template>
  <div v-if="po" class="space-y-3">

    <!-- Header -->
    <div class="flex items-center gap-2">
      <button class="text-sm font-bold active:scale-90" style="color: var(--color-blue-600);" @click="navigateTo('/po')">←</button>
      <span class="font-display text-base font-bold" style="color: var(--color-ink-900);">{{ po.label }}</span>
      <span class="ml-auto text-xs font-semibold rounded-full px-2 py-0.5" style="background: var(--color-blue-50); color: var(--color-blue-700);">
        {{ po.customers.length }} pembeli
      </span>
    </div>

    <!-- Form -->
    <div class="rounded-2xl border bg-white p-3.5 gap-2 flex flex-col" style="border-color: var(--color-blue-100);">
      <!-- Customer name -->
      <div class="flex items-center gap-2 mb-3">
        <span class="text-lg">👤</span>
        <input v-model="name" type="text" placeholder="Nama pembeli..."
          class="flex-1 rounded-2xl border px-4 py-3 text-base font-semibold outline-none"
          style="border-color: var(--color-blue-200); color: var(--color-ink-900); background: transparent;"
          :disabled="saving"
        />
      </div>

      <!-- Product grid: Frozen packages -->
      <div class="mb-3">
        <div class="text-xs font-bold mb-2" style="color: var(--color-ink-500);">❄️ Frozen</div>
        <div class="grid grid-cols-2 gap-2">
          <div v-for="pkg in bundleProducts" :key="pkg.id"
            class="rounded-2xl border p-3 text-center" :class="{ 'ring-2 ring-blue-300': getQty(pkg.id) > 0 }"
            :style="{ borderColor: getQty(pkg.id) > 0 ? 'var(--color-blue-300)' : 'var(--color-blue-100)' }"
          >
            <div class="text-2xl mb-1">{{ e(pkg.id) }}</div>
            <div class="text-xs font-bold" style="color: var(--color-ink-800);">{{ pkg.name }}</div>
            <div class="text-[10px] font-semibold mb-2" style="color: var(--color-ink-500);">{{ fmtRp(pkg.basePrice || 0) }}</div>
            <div class="flex items-center justify-center gap-1">
              <button @click="decQty(pkg.id)"
                class="flex h-8 w-8 items-center justify-center rounded-xl border-2 text-base font-bold active:scale-90 disabled:opacity-30"
                :disabled="getQty(pkg.id) <= 0 || saving"
                style="border-color: var(--color-blue-200); color: var(--color-blue-600); background: white;"
              >−</button>
              <span class="flex h-8 w-10 items-center justify-center font-display text-base font-bold" style="color: var(--color-ink-900);">
                {{ getQty(pkg.id) }}
              </span>
              <button @click="incQty(pkg.id)"
                class="flex h-8 w-8 items-center justify-center rounded-xl border-2 text-base font-bold text-white active:scale-90 disabled:opacity-30"
                :disabled="saving"
                style="background: var(--color-blue-500); border-color: var(--color-blue-500);"
              >+</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Menu matang -->
      <div v-if="pkgStore.activeMethods.length || Object.keys(bkItems).length" class="mb-3">
        <div class="text-xs font-bold mb-1 text-ink-700">🔥 Matang</div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px] mb-2 text-ink-500">
          <span v-for="cm in pkgStore.activeMethods" :key="cm.id">{{ cm.short }} = {{ cm.name }}</span>
        </div>
        <div class="space-y-1">
          <div v-for="m in singleProducts" :key="m.id"
            class="rounded-xl px-2 py-1.5"
            :class="{ 'bg-orange-50': selectedMethods(m.id).length }"
          >
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-sm shrink-0">{{ e(m.id) }}</span>
              <span class="flex-1 min-w-24 text-xs font-semibold text-ink-900">{{ m.name }}</span>
              <div class="ml-auto flex max-w-full flex-wrap justify-end gap-1">
                <button v-for="cm in pkgStore.activeMethods" :key="cm.id" @click="incBk(m.id, cm.id)"
                class="h-9 min-w-9 rounded-xl px-1.5 text-xs font-bold border active:scale-90 disabled:opacity-50"
                :disabled="saving"
                :style="getBk(`${m.id}::${cm.id}`) > 0
                  ? { background: cm.solid, borderColor: cm.solid, color: 'white' }
                  : { background: 'white', borderColor: cm.border, color: cm.fg }"
                :aria-label="`Tambah 1 porsi ${m.name} ${cm.name}`"
                :title="`${cm.name} · ${fmtRp(pkgStore.getProductPrice(m.id, cm.id))}/porsi`"
              >+{{ cm.short }}</button>
              </div>
            </div>
            <div v-for="cm in selectedMethods(m.id)" :key="cm.id"
              class="mt-1.5 flex items-center gap-1.5 rounded-xl bg-white p-1.5 pl-3"
            >
              <div class="flex-1 text-xs font-bold" :style="{ color: cm.fg }">
                {{ cm.name }}{{ cm.active ? '' : ' · Nonaktif' }}
                <div class="text-[11px] font-semibold text-ink-500">
                  {{ fmtRp(getBk(`${m.id}::${cm.id}`) * formLine(m.id, 1, cm.id).unitPrice) }}
                </div>
              </div>
              <button @click="decBk(m.id, cm.id)" :disabled="saving"
                :aria-label="`Kurangi ${m.name} ${cm.name}`"
                class="size-9 rounded-xl border-2 text-lg font-bold active:scale-90 disabled:opacity-50"
                :style="{ borderColor: cm.border, color: cm.fg }"
              >−</button>
              <span class="min-w-12 text-center text-xs font-bold tabular-nums text-ink-900">
                {{ getBk(`${m.id}::${cm.id}`) }} porsi
              </span>
              <button @click="incBk(m.id, cm.id)" :disabled="saving || !cm.active"
                :aria-label="`Tambah ${m.name} ${cm.name}`"
                class="size-9 rounded-xl text-lg font-bold text-white active:scale-90 disabled:opacity-50"
                :style="{ background: cm.solid }"
              >+</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 🌶️ Tambahan (addon products from DB) -->
      <div v-if="addonProducts.length > 0" class="mb-3">
        <div class="text-xs font-bold mb-2" style="color: var(--color-ink-500);">🌶️ Tambahan</div>
        <div v-for="m in addonProducts" :key="m.id"
          class="flex items-center justify-between rounded-2xl border px-4 py-2.5 mb-1.5"
          :style="{ borderColor: getAddon(m.id) > 0 ? 'var(--color-orange-300)' : 'var(--color-orange-200)', background: 'var(--color-orange-50)' }">
          <div class="flex items-center gap-2">
            <span class="text-lg">{{ e(m.id) }}</span>
            <div>
              <div class="text-sm font-semibold" style="color: var(--color-ink-800);">{{ m.name }}</div>
              <div class="text-[10px] font-semibold" style="color: var(--color-ink-500);">{{ fmtRp(m.basePrice || 0) }}/{{ m.unit || 'pc' }}</div>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <button @click="decAddon(m.id)"
              class="flex h-8 w-8 items-center justify-center rounded-xl border-2 text-base font-bold active:scale-90 disabled:opacity-30"
              :disabled="getAddon(m.id) <= 0 || saving"
              style="border-color: var(--color-orange-300); color: #B45309; background: white;"
            >−</button>
            <span class="flex h-8 w-10 items-center justify-center font-display text-base font-bold" style="color: var(--color-ink-900);">{{ getAddon(m.id) }}</span>
            <button @click="incAddon(m.id)"
              class="flex h-8 w-8 items-center justify-center rounded-xl text-base font-bold text-white active:scale-90 disabled:opacity-30"
              :disabled="saving"
              style="background: #B45309; border: 2px solid #B45309;"
            >+</button>
          </div>
        </div>
      </div>

      <!-- ═══ Summary: Ongkir + Diskon + Total ═══ -->
      <div class="rounded-2xl border p-4 space-y-3" style="border-color: var(--color-blue-100); background: white;">
        <div class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--color-ink-500);">Ringkasan</div>

        <!-- Ongkir -->
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm" style="background: var(--color-blue-50);">🚚</span>
            <span class="text-xs font-semibold" style="color: var(--color-ink-500);">Ongkir</span>
          </div>
          <div class="flex items-center gap-2">
            <input type="number" min="0" step="1000" v-model.number="shippingFee"
              class="w-24 rounded-xl border px-3 py-2 text-sm font-bold text-right outline-none"
              style="border-color: var(--color-blue-200); color: var(--color-ink-900);"
              placeholder="0"
            />
          </div>
        </div>

        <!-- Diskon -->
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm" style="background: #FEF2F2;">🏷️</span>
            <span class="text-xs font-semibold" style="color: #B91C1C;">Diskon</span>
          </div>
          <div class="flex items-center gap-2">
            <input type="number" min="0" step="1000" v-model.number="discount"
              class="w-24 rounded-xl border px-3 py-2 text-sm font-bold text-right outline-none"
              style="border-color: #FECACA; color: var(--color-ink-900);"
              placeholder="0"
            />
          </div>
        </div>

        <!-- Divider -->
        <div class="border-t" style="border-color: var(--color-blue-50);"></div>

        <!-- Total -->
        <div class="flex w-full justify-between gap-2 flex-col">
            <div class="flex items-center justify-between">
              <span class="font-display text-sm font-bold" style="color: var(--color-red-900);">Diskon</span>
              <span class="font-display text-sm font-bold" style="color: var(--color-red-900);">−{{ fmtRp(discount) }}</span>
            </div>
            
            <div class="flex items-center justify-between">
              <span class="font-display text-sm font-bold" style="color: var(--color-ink-900);">Ongkir</span>
              <span class="font-display text-sm font-bold" style="color: var(--color-blue-700);">{{ fmtRp(shippingFee) }}</span>
            </div>

            <div class="flex items-center justify-between">
              <span class="font-display text-sm font-bold" style="color: var(--color-ink-900);">Total</span>
              <span class="font-display text-lg font-bold" style="color: var(--color-blue-700);">{{ fmtRp(totalForm) }}</span>
            </div>
         </div>
      </div>

      <!-- Payment status -->
      <div class="flex gap-2.5">
        <button @click="paid = !paid"
          class="flex-1 rounded-xl py-3 text-xs font-bold active:scale-95 transition-all"
          :style="{
            background: paid ? 'var(--color-green-100)' : '#f5f5f5',
            color: paid ? 'var(--color-green-700)' : 'var(--color-ink-500)',
          }"
        >{{ paid ? '✅ Lunas' : '💳 Bayar' }}</button>
        <button @click="shipped = !shipped"
          class="flex-1 rounded-xl py-3 text-xs font-bold active:scale-95 transition-all"
          :style="{
            background: shipped ? 'var(--color-blue-100)' : '#f5f5f5',
            color: shipped ? 'var(--color-blue-700)' : 'var(--color-ink-500)',
          }"
        >{{ shipped ? '📦 Dikirim' : '📬 Kirim' }}</button>
      </div>

      <p v-if="saveError" role="alert" class="text-xs text-red-700">{{ saveError }}</p>
      <!-- Save / Cancel -->
      <div class="flex gap-2.5">
        <button v-if="editingCustomerId"
          @click="resetForm"
          class="flex-1 rounded-2xl py-3 text-sm font-bold active:scale-95 transition-all"
          style="background: #f5f5f5; color: var(--color-ink-500);"
        >✕ Batal</button>
        <button @click="saveCustomer"
          :disabled="!name.trim() || saving || !pkgStore.loaded"
          class="flex-1 rounded-2xl py-3 text-sm font-bold text-white active:scale-95 disabled:opacity-40 transition-all"
          style="background: linear-gradient(135deg, var(--color-blue-400), var(--color-blue-600));"
        >{{ saving ? '⏳' : editingCustomerId ? '💾 Simpan' : '➕ Tambah' }}</button>
      </div>
    </div>

    <!-- Customer list (saved) -->
    <div v-if="po.customers.length > 0" class="space-y-1.5">
      <div class="flex items-center gap-2 mb-1">
        <span class="text-sm">👥</span>
        <span class="font-display text-xs font-bold" style="color: var(--color-ink-900);">Daftar Pembeli</span>
        <span class="text-[10px] font-semibold" style="color: var(--color-ink-500);">— tap buat edit</span>
      </div>
      <div v-for="c in po.customers" :key="c.id"
        class="rounded-2xl border bg-white p-3 active:scale-[0.98] transition-all cursor-pointer"
        :class="{ 'ring-2 ring-blue-300': editingCustomerId === c.id }"
        style="border-color: var(--color-blue-100);"
        @click="loadCustomer(c)"
      >
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-display text-sm font-bold truncate" style="color: var(--color-ink-900);">{{ c.name }}</span>
            <span class="text-xs font-bold shrink-0" style="color: var(--color-blue-600);">{{ fmtRp(poStore.customerTotal(c)) }}</span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <span v-if="c.paid" class="rounded-full px-1.5 py-0.5 text-[10px] font-bold" style="background: var(--color-green-100); color: var(--color-green-700);">✅</span>
            <span v-if="c.shipped" class="rounded-full px-1.5 py-0.5 text-[10px] font-bold" style="background: var(--color-blue-100); color: var(--color-blue-700);">📦</span>
            <button @click.stop="openInvoice(c)"
              class="flex h-7 w-7 items-center justify-center rounded-xl text-xs active:scale-90"
              style="color: var(--color-blue-500); background: var(--color-blue-50);"
              title="Salin Invoice"
            >📄</button>
            <button @click.stop="deleteCustomer(c.id)"
              class="flex h-7 w-7 items-center justify-center rounded-xl text-xs font-bold active:scale-90"
              style="color: var(--color-red-400); background: #FEE2E2;"
            >✕</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1 mt-1">
          <span v-for="item in (c.items || []).filter((i: any) => i.qty > 0 && !isAddon(i.productId) && !methodOf(i.variant))" :key="item.productId"
            class="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
            style="background: var(--color-blue-50); color: var(--color-blue-600);"
          >{{ e(item.productId) }}{{ item.qty }}</span>
          <span v-for="item in c.items.filter(i => i.qty > 0 && methodOf(i.variant))" :key="item.productId + item.variant"
            class="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
            :style="{ background: methodOf(item.variant)?.bg, color: methodOf(item.variant)?.fg }"
          >{{ mn(item.productId) }} {{ methodOf(item.variant)?.short }}×{{ item.qty }}</span>
          <span v-for="item in (c.items || []).filter((i: any) => i.qty > 0 && isAddon(i.productId))" :key="item.productId"
            class="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
            style="background: var(--color-orange-50); color: #B45309;"
            :title="pn(item.productId)"
          >{{ e(item.productId) }}{{ item.qty }}</span>
        </div>
        <div v-if="c.shippingFee > 0" class="text-[10px] font-semibold mt-0.5" style="color: var(--color-ink-400);">🚚 {{ fmtRp(c.shippingFee) }}</div>
        <div v-if="c.discount > 0" class="text-[10px] font-semibold" style="color: #B91C1C;">🏷️ Diskon Rp{{ (c.discount || 0).toLocaleString('id-ID') }}</div>
      </div>
    </div>

    <!-- Invoice Drawer -->
    <UDrawer v-model:open="showInvoiceDrawer" title="🧾 Invoice" direction="bottom" dismissible close>
      <template #body>
        <div v-if="invoiceCustomer" class="px-1 pb-6">
          <InvoiceImage
            :key="invoiceCustomer.id"
            :customer="invoiceCustomer"
            :po-label="po?.label ?? ''"
            :get-package-by-id="getPackageById"
            :get-menu-name="getMenuName"
            :get-harga-porsi="getHargaPorsi"
            :is-addon="isAddon"
          />
        </div>
      </template>
    </UDrawer>

    <!-- Close PO -->
    <button v-if="po?.closed === false" @click="poStore.closeOrder(props.poId)"
      class="w-full rounded-2xl border py-3 text-xs font-bold active:scale-95 transition-all"
      style="background: var(--color-orange-50); border-color: var(--color-orange-200); color: var(--color-orange-700);"
    >📦 Tutup PO</button>

    <!-- Delete PO (require PIN) -->
    <button @click="startDelete"
      class="w-full rounded-2xl border py-3 text-xs font-bold active:scale-95 transition-all"
      style="background: #FEF2F2; border-color: #FECACA; color: #DC2626;"
    >🗑️ Hapus PO ini</button>

  </div>

  <!-- PIN confirmation drawer -->
  <UDrawer v-model:open="deleting" title="⚠️ Hapus PO" direction="bottom" dismissible close>
    <template #body>
      <div class="space-y-4 pb-6">
        <div class="text-xs font-semibold text-center" style="color: var(--color-ink-500);">Semua data PO akan dihapus permanen. Masukkan PIN buat konfirmasi.</div>
        <input v-model="pinInput" type="password" inputmode="numeric" maxlength="6" placeholder="Masukkan PIN"
          class="w-full rounded-xl border px-4 py-3 text-center text-lg font-bold outline-none"
          :style="{ borderColor: pinError ? '#DC2626' : 'var(--color-blue-200)' }"
          @keyup.enter="confirmDelete" autofocus>
        <div v-if="pinError" class="text-center text-xs font-bold" style="color: #DC2626;">PIN salah, coba lagi</div>
        <div class="flex gap-2">
          <button @click="cancelDelete"
            class="flex-1 rounded-xl py-3 text-sm font-bold active:scale-95"
            style="background: var(--color-cream-50); color: var(--color-ink-700);">Batal</button>
          <button @click="confirmDelete" :disabled="pinLoading || !pinInput"
            class="flex-1 rounded-xl py-3 text-sm font-bold text-white active:scale-95 disabled:opacity-50"
            style="background: #DC2626;">
            {{ pinLoading ? 'Memverifikasi...' : '🗑️ Hapus' }}
          </button>
        </div>
      </div>
    </template>
  </UDrawer>
</template>
