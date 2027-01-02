import type { CookingMethod } from '../types'

// Identitas varian tersimpan sebagai nama huruf kecil, termasuk pada PO terdahulu.
export const DEFAULT_METHODS: readonly CookingMethod[] = [
  { id: 'kukus', name: 'Kukus', short: 'K', price: 16000, hpp: 11000, active: true },
  { id: 'bakar', name: 'Bakar', short: 'B', price: 18000, hpp: 12000, active: true },
  { id: 'goreng', name: 'Goreng', short: 'G', price: 17000, hpp: 12000, active: true },
  { id: 'kuah keju', name: 'Kuah Keju', short: 'KJ', price: 18000, hpp: 14000, active: true },
]

const styles = new Map([
  ['kukus', { emoji: '💨', bg: '#E0F2FE', fg: '#075985', border: '#BAE6FD', solid: '#0369A1' }],
  ['bakar', { emoji: '🔥', bg: '#FFEDD5', fg: '#9A3412', border: '#FED7AA', solid: '#B45309' }],
  ['goreng', { emoji: '🍳', bg: '#DCFCE7', fg: '#166534', border: '#BBF7D0', solid: '#15803D' }],
  ['kuah keju', { emoji: '🧀', bg: '#FEF9C3', fg: '#854D0E', border: '#FDE68A', solid: '#A16207' }],
])
const customStyle = { emoji: '🍽️', bg: '#EDE9FE', fg: '#5B21B6', border: '#DDD6FE', solid: '#6D28D9' }

export function styleMethod(method: CookingMethod) {
  return { ...method, ...(styles.get(method.id) ?? customStyle) }
}

export function caraMasakOf(variant?: string | null, methods: readonly CookingMethod[] = DEFAULT_METHODS) {
  const id = variant?.trim().toLowerCase()
  const method = methods.find(m => m.id === id)
  return method && styleMethod(method)
}

// Status aktif hanya membatasi pesanan baru. PO lama tetap dihitung per porsi.
export function isCaraMasak(variant?: string | null, methods: readonly CookingMethod[] = DEFAULT_METHODS) {
  return methods.some(method => method.id === variant?.trim().toLowerCase())
}
