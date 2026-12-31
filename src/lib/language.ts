export const LANGUAGE_CODES = ['en', 'ha', 'ar', 'fr'] as const
export type LanguageCode = (typeof LANGUAGE_CODES)[number]

export const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ha', label: 'Hausa' },
  { code: 'ar', label: 'العربية' },
  { code: 'fr', label: 'Français' },
]

export function languageFromPreferences(preferences: readonly (string | null | undefined)[]): LanguageCode | null {
  for (const preference of preferences) {
    const code = preference?.toLowerCase().split(/[-_]/, 1)[0]
    if (code && LANGUAGE_CODES.includes(code as LanguageCode)) return code as LanguageCode
  }
  return null
}

export function languageDirection(language: LanguageCode): 'rtl' | 'ltr' {
  return language === 'ar' ? 'rtl' : 'ltr'
}

export function readStoredLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en'
  const value = window.localStorage.getItem('gig_language')
  if (LANGUAGE_CODES.includes(value as LanguageCode)) return value as LanguageCode
  return languageFromPreferences(window.navigator.languages?.length
    ? window.navigator.languages
    : [window.navigator.language]) ?? 'en'
}
