// Both values are public by design: row-level security in Supabase decides what each visitor can read.
export const SUPABASE_URL = 'https://rovkxfuqztvouztevpvd.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_C_FDgCYljf595WRKMeujOA_dKKN6K54'

export const CURRENCIES = ['NGN', 'USD', 'EUR', 'GBP'] as const
export type Currency = (typeof CURRENCIES)[number]

/** The one place a USD plan price becomes a charge, used by both the plans page and checkout. */
export function convertPrice(usd: number, currency: Currency, rate: number) {
  if (currency === 'USD') return usd
  const raw = usd * rate
  return currency === 'NGN' ? Math.ceil(raw) : Math.ceil(raw * 100) / 100
}
