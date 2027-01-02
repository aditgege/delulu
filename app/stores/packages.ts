import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { caraMasakOf, styleMethod } from '~/utils/caraMasak'
import type { CookingMethod, OrderLine, Menu, SupplierPack, SupplierMix, Product, ProductVariant, ProductComposition } from '~/types'

export const usePackageStore = defineStore('packages', () => {
  const packages = ref<Product[]>([])
  const menus = ref<Menu[]>([])
  const supplierPacks = ref<SupplierPack[]>([])
  const mixes = ref<SupplierMix[]>([])
  const variants = ref<ProductVariant[]>([])
  const compositions = ref<ProductComposition[]>([])
  const methods = ref<CookingMethod[]>([])
  const cookingMethods = computed(() => methods.value.map(styleMethod))
  const activeMethods = computed(() => cookingMethods.value.filter(m => m.active))
  const loaded = ref(false)

  async function ensureLoaded() {
    if (loaded.value) return
    await $fetch('/api/_migrate', { method: 'GET' })

    const raw = await Promise.all([
      $fetch<any[]>('/api/products'),
      $fetch<any[]>('/api/menus'),
      $fetch<any[]>('/api/supplier-packs'),
      $fetch<any[]>('/api/mixes'),
      $fetch<any[]>('/api/product-variants'),
      $fetch<any[]>('/api/product-compositions'),
      $fetch<CookingMethod[]>('/api/cara-masak'),
    ])

    packages.value = raw[0].map((p: any) => ({ id: p.id, name: p.name, unit: p.unit, type: p.type, basePrice: p.base_price, hpp: p.hpp }))
    menus.value = raw[1].map((m: any) => ({ id: m.id, name: m.name, unit: m.unit, category: m.category, basePrice: m.base_price }))
    supplierPacks.value = raw[2].map((p: any) => ({ menuId: p.menu_id, label: p.label, sizePcs: p.size_pcs, price: p.price }))
    mixes.value = raw[3]
    variants.value = raw[4].map((v: any) => ({ id: v.id, productId: v.product_id, name: v.name, price: v.price, hpp: v.hpp, legacyHpp: v.legacy_hpp }))
    compositions.value = raw[5].map((c: any) => ({ productId: c.product_id, menuId: c.menu_id, qty: c.qty }))
    methods.value = raw[6]
    loaded.value = true
  }

  // ── Product queries ──
  async function reload() {
    loaded.value = false
    await ensureLoaded()
  }

  function getProductById(id: string): Product | undefined {
    return packages.value.find(p => p.id === id)
  }

  function getAllPackages(): Product[] {
    return packages.value
  }

  function getVariants(productId: string): ProductVariant[] {
    return variants.value.filter(v => v.productId === productId)
  }

  function variantOf(productId: string, variant: string) {
    return variants.value.find(v => v.productId === productId && v.name.toLowerCase() === variant.toLowerCase())
  }

  function methodOf(variant?: string | null) {
    return caraMasakOf(variant, methods.value)
  }

  function getProductPrice(productId: string, variant?: string): number {
    const base = getProductById(productId)?.basePrice ?? 0
    return variant ? variantOf(productId, variant)?.price ?? methodOf(variant)?.price ?? base : base
  }

  function getProductHpp(productId: string, variant?: string): number {
    const base = getProductById(productId)?.hpp ?? 0
    return variant ? variantOf(productId, variant)?.hpp ?? methodOf(variant)?.hpp ?? base : base
  }

  function orderItemHpp(line: OrderLine): number {
    const variant = line.variant && variantOf(line.productId, line.variant)
    return line.unitHpp ?? (variant ? variant.legacyHpp : undefined) ?? getProductHpp(line.productId, line.variant)
  }

  function getCompositions(productId: string): ProductComposition[] {
    return compositions.value.filter(c => c.productId === productId)
  }

  // ── Menu queries ──
  function getMenuById(id: string): Menu | undefined {
    return menus.value.find(s => s.id === id)
  }

  function getAllMenus(): Menu[] {
    return menus.value
  }

  // ── Supplier queries ──
  function getSupplierPack(menuId: string): SupplierPack[] {
    return supplierPacks.value.filter(p => p.menuId === menuId)
  }

  function getAllSupplierPacks(): SupplierPack[] {
    return supplierPacks.value
  }

  function getAllMixes(): SupplierMix[] {
    return mixes.value
  }

  function getMixById(id: string): SupplierMix | undefined {
    return mixes.value.find(m => m.id === id)
  }

  async function saveMethod(data: Pick<CookingMethod, 'name' | 'short' | 'price' | 'hpp'>
    | Pick<CookingMethod, 'id' | 'price' | 'hpp'> | Pick<CookingMethod, 'id' | 'active'>) {
    if ('id' in data) {
      await $fetch('/api/cara-masak', { method: 'PUT', body: data })
    } else {
      await $fetch('/api/cara-masak', { method: 'POST', body: data })
    }
    await reload()
  }

  return {
    packages, menus, supplierPacks, mixes, loaded, variants, compositions, methods,
    ensureLoaded, reload,
    getProductById, getAllPackages, getVariants, getProductPrice, getCompositions,
    getMenuById, getAllMenus, getSupplierPack,
    getAllSupplierPacks, getAllMixes, getMixById,
    cookingMethods, activeMethods, methodOf, saveMethod, getProductHpp, orderItemHpp,
  }
})
