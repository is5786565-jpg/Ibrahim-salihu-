import { useCallback, useEffect, useState } from 'react'
import { useLanguage, translateText } from './i18n'

const DAY = 86400000

/** Plain dates such as deadlines are read as local days, so they never shift by a time zone. */
export const formatDate = (value: string) => new Intl.DateTimeFormat(
  document.documentElement.lang === 'ha' ? 'ha-NG' : document.documentElement.lang === 'en' ? 'en-GB' : document.documentElement.lang || 'en-GB',
  { day: 'numeric', month: 'short', year: 'numeric' },
).format(new Date(value.length === 10 ? `${value}T00:00:00` : value))

const localDay = (value: string | Date) => {
  const d = typeof value === 'string' ? new Date(value.length === 10 ? `${value}T00:00:00` : value) : value
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
}
export const daysFromNow = (value: string) => Math.round((localDay(value) - localDay(new Date())) / DAY)

export function ago(value: string) {
  const days = -daysFromNow(value)
  return days <= 0 ? translateText('today') : days === 1 ? translateText('yesterday') : days < 31
    ? `${days} ${translateText(days === 1 ? 'day' : 'days')} ${translateText('ago')}`
    : formatDate(value)
}
/** A listing nobody has re-checked for a month is flagged to readers and admins. */
export const isStale = (value: string) => -daysFromNow(value) > 30

export function deadlineText(value: string | null) {
  if (!value) return translateText('No deadline stated')
  const days = daysFromNow(value)
  if (days < 0) return `${translateText('Closed')} ${formatDate(value)}`
  if (days === 0) return translateText('Closes today')
  if (days <= 14) return `${translateText('Closes in')} ${days} ${translateText(days === 1 ? 'day' : 'days')}`
  return `${translateText('Closes')} ${formatDate(value)}`
}

export const safeUrl = (url: string | null | undefined) => (url && /^https?:\/\//i.test(url) ? url : undefined)
export function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(document.documentElement.lang === 'ha' ? 'ha-NG' : document.documentElement.lang || 'en', {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)

export const today = () => new Date().toLocaleDateString('en-CA')
export const errorText = (e: unknown) => translateText((e instanceof Error ? e.message : (e as { message?: string })?.message) || 'Something went wrong. Try again.')

export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, error: undefined, loading: true }))
    load().then(
      (data) => live && setState({ data, loading: false }),
      (e) => live && setState({ error: errorText(e), loading: false }),
    )
    return () => { live = false }
    // The caller lists what `load` depends on.
  }, [...deps, version])
  return { ...state, reload: useCallback(() => setVersion((v) => v + 1), []) }
}

export function usePageTitle(title: string) {
  const { language, translate } = useLanguage()
  useEffect(() => {
    const localized = translate(title)
    document.title = localized === 'GIG WORLD' ? 'GIG WORLD: verified opportunities worldwide' : `${localized} | GIG WORLD`
  }, [title, language, translate])
}

const CODES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PR PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'
export const COUNTRY_CODES = CODES.split(' ')
export const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' })
export const COUNTRIES = COUNTRY_CODES.map((code) => COUNTRY_NAMES.of(code) ?? code).sort((a, b) => a.localeCompare(b))
export const COUNTRY_CODE_BY_NAME = new Map(COUNTRY_CODES.map((code) => [COUNTRY_NAMES.of(code) ?? code, code]))
