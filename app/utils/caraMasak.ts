import type { CaraMasakId } from '~/types'

/**
 * Single source of truth for cooked (matang) variants.
 * `name` must match product_variants.name in the DB — prices are looked up by it.
 */
export interface CaraMasakInfo {
  id: CaraMasakId
  name: string
  short: string
  emoji: string
  bg: string
  fg: string
  border: string
  solid: string
  fallbackPrice: number
}

export const CARA_MASAK: readonly CaraMasakInfo[] = [
  {
    id: 'kukus',
    name: 'Kukus',
    short: 'K',
    emoji: '💨',
    bg: 'var(--color-blue-50)',
    fg: 'var(--color-blue-600)',
    border: 'var(--color-blue-200)',
    solid: 'var(--color-blue-500)',
    fallbackPrice: 16000,
  },
  {
    id: 'bakar',
    name: 'Bakar',
    short: 'B',
    emoji: '🔥',
    bg: 'var(--color-orange-50)',
    fg: '#B45309',
    border: 'var(--color-orange-300)',
    solid: '#B45309',
    fallbackPrice: 18000,
  },
  {
    id: 'kuah keju',
    name: 'Kuah Keju',
    short: 'KJ',
    emoji: '🧀',
    bg: '#FEF9C3',
    fg: '#A16207',
    border: '#FDE68A',
    solid: '#CA8A04',
    fallbackPrice: 18000,
  },
]

export function caraMasakOf(variant?: string | null): CaraMasakInfo | undefined {
  if (!variant) return undefined
  const lower = variant.toLowerCase()
  return CARA_MASAK.find(c => c.id === lower)
}

export function isCaraMasak(variant?: string | null): boolean {
  return caraMasakOf(variant) !== undefined
}

export function caraMasakName(variant?: string | null): string {
  return caraMasakOf(variant)?.name ?? (variant ?? '')
}
