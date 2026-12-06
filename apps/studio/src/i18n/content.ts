import en from "./content.en.json"
import ru from "./content.ru.json"
import { fill, locale } from "./index"

/**
 * Words of the content editor (ADR 0011): its own DictionaryV04 file per language (`content.en.json`,
 * `content.ru.json`), loaded with the lazy Content route only (SLO 1, docs/slo.md).
 */
export type ContentKey = keyof typeof en.messages

const catalog = locale === "ru" ? ru : en

export function tc(key: ContentKey, vars?: Record<string, string | number>): string {
  return fill(catalog.messages[key] ?? en.messages[key], vars)
}
