export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montreal',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export const APP_START_YEAR = 2027

export function getCurrentMontrealYearMonth(): { year: number; month: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montreal',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())

  const yearPart = Number(parts.find((p) => p.type === 'year')?.value ?? APP_START_YEAR)
  const monthPart = parts.find((p) => p.type === 'month')?.value ?? '01'
  return {
    year: Math.max(APP_START_YEAR, yearPart),
    month: monthPart,
  }
}

export function getAvailableYears(): number[] {
  const { year: currentYear } = getCurrentMontrealYearMonth()
  const years: number[] = []
  for (let y = currentYear; y >= APP_START_YEAR; y -= 1) {
    years.push(y)
  }
  return years
}

export const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
] as const

export const COFFEE_CATEGORIES = [
  'COFFEE',
  'MATCHALOVERS',
  'CHOCO-BLISS',
  'OTHERS',
] as const

export type CoffeeCategory = (typeof COFFEE_CATEGORIES)[number]

const KNOWN_CATEGORY_MAP = new Map<string, CoffeeCategory>(
  COFFEE_CATEGORIES.map((cat) => [cat.toUpperCase(), cat])
)

export function normalizeMenuCategory(category?: string | null): CoffeeCategory {
  const trimmed = (category ?? '').trim().toUpperCase()
  if (!trimmed) return 'OTHERS'
  return KNOWN_CATEGORY_MAP.get(trimmed) ?? 'OTHERS'
}

export function sortMenuCategories(categories: string[]): string[] {
  const order = new Map<string, number>(
    COFFEE_CATEGORIES.map((cat, idx) => [cat, idx])
  )
  return [...categories].sort((a, b) => {
    const aIdx = order.get(a) ?? COFFEE_CATEGORIES.length - 1
    const bIdx = order.get(b) ?? COFFEE_CATEGORIES.length - 1
    if (aIdx !== bIdx) return aIdx - bIdx
    return a.localeCompare(b)
  })
}

export const MILK_CHOICES = [
  'Whole Milk',
  'Oat Milk',
  'Half n Half',
] as const

export const ICE_LEVELS = [
  'Regular Ice',
  'Less Ice',
] as const

const BLACK_COFFEE_NAMES = new Set(['espresso', 'americano', 'cold brew'])

export function allowsNoMilk(name: string): boolean {
  return BLACK_COFFEE_NAMES.has(name.trim().toLowerCase())
}

export function defaultMilkForDrink(name: string): string | null {
  return allowsNoMilk(name) ? null : MILK_CHOICES[0]
}

export function isIcedDrink(name: string, category?: string | null): boolean {
  const normalizedName = name.trim().toLowerCase()
  const normalizedCategory = (category ?? '').trim().toLowerCase()
  return (
    normalizedCategory.includes('iced') ||
    /\biced\b/.test(normalizedName) ||
    normalizedName.includes('cold brew')
  )
}

export function formatItemModifiers(
  milkChoice?: string | null,
  iceLevel?: string | null
): string {
  const parts: string[] = []
  if (milkChoice) parts.push(milkChoice)
  if (iceLevel) parts.push(iceLevel)
  return parts.length > 0 ? ` (${parts.join(', ')})` : ''
}
