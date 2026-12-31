export const LANGUAGE_CODES = ['en', 'ha', 'ar', 'fr'] as const
export type LanguageCode = (typeof LANGUAGE_CODES)[number]

export const languageName: Record<LanguageCode, string> = {
  en: 'English',
  ha: 'Hausa',
  ar: 'Arabic',
  fr: 'French',
}

export function readLanguage(value: unknown): LanguageCode {
  return typeof value === 'string' && LANGUAGE_CODES.includes(value as LanguageCode)
    ? value as LanguageCode
    : 'en'
}

export function languageInstruction(language: LanguageCode) {
  return `Respond only in ${languageName[language]} (${language}). Keep the answer natural and easy to understand.`
}
