<script setup lang="ts">
import type { CookingMethod } from '~/types'
import { usePackageStore } from '~/stores/packages'
import { addMethodSchema, updateMethodSchema } from '~/utils/validation'

definePageMeta({ title: 'Kelola Cara Masak' })

const catalog = usePackageStore()
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editor = ref<HTMLDialogElement>()
const editingId = ref('')
const draft = reactive({ name: '', short: '', price: '' as string | number, hpp: '' as string | number })
const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID')

async function load() {
  loading.value = true
  error.value = ''
  try {
    await catalog.reload()
  } catch {
    error.value = 'Cara masak belum bisa dimuat. Cek koneksi lalu coba lagi.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

function openEditor(method?: CookingMethod) {
  error.value = notice.value = ''
  editingId.value = method?.id ?? ''
  draft.name = method?.name ?? ''
  draft.short = method?.short ?? ''
  draft.price = method?.price ?? ''
  draft.hpp = method?.hpp ?? ''
  editor.value?.showModal()
}

async function save(data: Parameters<typeof catalog.saveMethod>[0], message: string) {
  if (saving.value) return
  saving.value = true
  notice.value = error.value = ''
  try {
    await catalog.saveMethod(data)
    if (editor.value?.open) editor.value.close()
    notice.value = message
  } catch (err) {
    error.value = (err as { statusCode?: number }).statusCode === 409
      ? 'Nama atau kode sudah digunakan. Pilih yang lain.'
      : 'Belum bisa memastikan perubahan tersimpan. Muat ulang untuk mengecek.'
  } finally {
    saving.value = false
  }
}

function submit() {
  const rates = { price: draft.price, hpp: draft.hpp }
  const result = editingId.value
    ? updateMethodSchema.safeParse({ id: editingId.value, ...rates })
    : addMethodSchema.safeParse(draft)
  if (!result.success) {
    error.value = 'Cek nama, kode, harga jual, dan HPP. Gunakan angka bulat dalam rupiah.'
    return
  }
  return save(result.data, editingId.value
    ? `Harga dan HPP ${draft.name} diperbarui untuk semua produk satuan.`
    : `${draft.name} ditambahkan dan aktif untuk pesanan baru.`)
}

function toggle(m: CookingMethod) {
  return save({ id: m.id, active: !m.active }, m.active
    ? `${m.name} disembunyikan dari pesanan baru. Pesanan lama tetap tersimpan.`
    : `${m.name} aktif untuk pesanan baru.`)
}

function hasSpecialRates(method: CookingMethod) {
  return catalog.variants.some(v => v.name.toLowerCase() === method.id &&
    (v.price !== method.price || v.hpp !== method.hpp))
}
</script>

<template>
  <div class="slide-up space-y-3">
    <NuxtLink to="/master-data" class="inline-flex py-2 text-sm font-bold text-blue-700">← Master Data</NuxtLink>
    <div class="rounded-2xl bg-blue-700 p-4 text-white">
      <div class="flex items-center justify-between gap-2">
        <h1 class="font-display text-xl">Kelola Cara Masak</h1>
        <span v-if="catalog.loaded" class="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">
          {{ catalog.activeMethods.length }} aktif
        </span>
      </div>
      <p class="mt-1 text-xs leading-5">Harga per porsi isi 4 pcs. Menu nonaktif tetap tercatat di pesanan lama.</p>
    </div>
    <p v-if="loading" role="status" class="py-4 text-center text-sm text-ink-500">Memuat cara masak…</p>
    <p v-if="notice" role="status" class="rounded-xl bg-green-100 p-3 text-xs text-green-700">{{ notice }}</p>
    <div v-if="error && !editor?.open" role="alert" class="rounded-xl bg-red-50 p-3 text-sm text-red-800">
      {{ error }}
      <button class="ml-1 font-bold underline" @click="load">Coba lagi</button>
    </div>
    <template v-if="catalog.loaded && !loading">
      <article v-for="m in catalog.cookingMethods" :key="m.id" class="rounded-2xl border border-blue-100 bg-white p-4">
        <div class="flex items-center gap-3">
          <span class="grid size-10 shrink-0 place-items-center rounded-xl text-xl" :style="{ background: m.bg }">{{ m.emoji }}</span>
          <h2 class="min-w-0 flex-1 break-words font-display text-base text-ink-900">
            {{ m.name }}
            <span class="ml-1 inline-block rounded px-1.5 py-0.5 text-xs" :style="{ background: m.bg, color: m.fg }">{{ m.short }}</span>
          </h2>
          <button role="switch" :aria-checked="m.active" :aria-label="`Aktifkan ${m.name}`"
            :disabled="saving" class="flex min-h-11 shrink-0 items-center gap-2 text-xs font-bold disabled:opacity-60"
            :class="m.active ? 'text-green-700' : 'text-ink-500'" @click="toggle(m)">
            {{ m.active ? 'Aktif' : 'Nonaktif' }}
            <span class="flex h-6 w-11 items-center rounded-full p-1" :class="m.active ? 'bg-green-700' : 'bg-ink-300'">
              <span class="size-4 rounded-full bg-white transition-transform" :class="{ 'translate-x-5': m.active }" />
            </span>
          </button>
        </div>
        <dl class="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div class="rounded-xl bg-blue-50 px-3 py-2">
            <dt class="text-ink-500">Harga jual</dt>
            <dd class="mt-1 text-sm font-bold text-blue-700">{{ rp(m.price) }}</dd>
          </div>
          <div class="rounded-xl bg-slate-50 px-3 py-2">
            <dt class="text-ink-500">HPP</dt>
            <dd class="mt-1 text-sm font-bold text-ink-900">{{ rp(m.hpp) }}</dd>
          </div>
        </dl>
        <p v-if="hasSpecialRates(m)" class="mt-2 text-xs text-amber-800">Ada produk dengan harga atau HPP khusus.</p>
        <div class="mt-2 flex items-center justify-between gap-2 text-xs">
          <span :class="m.price >= m.hpp ? 'text-green-700' : 'text-red-700'">Laba kotor <b>{{ rp(m.price - m.hpp) }}</b></span>
          <button class="rounded-xl px-2 py-2.5 font-bold text-blue-700 active:bg-blue-50"
            :aria-label="`Ubah harga dan HPP ${m.name}`" :disabled="saving" @click="openEditor(m)">Ubah harga &amp; HPP</button>
        </div>
      </article>
      <button class="w-full rounded-2xl bg-blue-700 py-3.5 text-sm font-bold text-white active:scale-[0.98]"
        :disabled="saving" @click="openEditor()">＋ Tambah Cara Masak</button>
    </template>

    <dialog ref="editor" class="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-2xl bg-white p-5 text-ink-900 backdrop:bg-slate-900/40"
      aria-labelledby="method-title" @cancel="saving && $event.preventDefault()" @close="error = ''">
      <form class="space-y-4" @submit.prevent="submit">
        <h2 id="method-title" class="font-display text-lg">{{ editingId ? 'Ubah harga ' + draft.name : 'Tambah Cara Masak' }}</h2>
        <div v-if="!editingId" class="grid grid-cols-[1fr_5rem] gap-2">
          <label class="min-w-0 text-xs font-bold">Nama
            <input v-model.trim="draft.name" required maxlength="32" placeholder="Mis. Panggang"
              class="mt-1 w-full rounded-xl border border-blue-200 p-2.5 text-base" />
          </label>
          <label class="text-xs font-bold">Kode
            <input v-model.trim="draft.short" required maxlength="4" pattern="[A-Za-z0-9]{1,4}" placeholder="PG"
              class="mt-1 w-full rounded-xl border border-blue-200 p-2.5 text-base uppercase" />
          </label>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <label class="min-w-0 text-xs font-bold">Harga jual (Rp)
            <input v-model.number="draft.price" type="number" inputmode="numeric" required min="1" max="1000000000"
              class="mt-1 w-full rounded-xl border border-blue-200 p-2.5 text-base" />
          </label>
          <label class="min-w-0 text-xs font-bold">HPP (Rp)
            <input v-model.number="draft.hpp" type="number" inputmode="numeric" required min="0" max="1000000000"
              class="mt-1 w-full rounded-xl border border-blue-200 p-2.5 text-base" />
          </label>
        </div>
        <p class="rounded-xl bg-cream-50 p-3 text-xs leading-5">
          {{ editingId ? 'Harga dan HPP ini akan menggantikan harga khusus di semua produk satuan. Pesanan lama tetap memakai nilai sebelumnya.' : 'Langsung aktif di semua produk satuan. Nama dan kode tidak dapat diubah setelah disimpan.' }}
        </p>
        <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
        <div class="flex gap-2 text-sm font-bold">
          <button type="button" class="flex-1 rounded-xl bg-blue-50 py-3 text-blue-700" :disabled="saving" @click="editor?.close()">Batal</button>
          <button type="submit" class="flex-1 rounded-xl bg-blue-700 py-3 text-white disabled:opacity-50" :disabled="saving">
            {{ saving ? 'Menyimpan…' : 'Simpan' }}
          </button>
        </div>
      </form>
    </dialog>
  </div>
</template>
