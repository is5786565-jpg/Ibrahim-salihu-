export const LANGUAGE_CODES = ['en', 'ha', 'ar', 'fr'] as const
export type LanguageCode = (typeof LANGUAGE_CODES)[number]

export const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ha', label: 'Hausa' },
  { code: 'ar', label: 'العربية' },
  { code: 'fr', label: 'Français' },
]

export function readStoredLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en'
  const value = window.localStorage.getItem('gig_language')
  return LANGUAGE_CODES.includes(value as LanguageCode) ? value as LanguageCode : 'en'
}
