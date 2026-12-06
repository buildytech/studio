import en from "./graph.en.json"
import ru from "./graph.ru.json"
import { fill, locale } from "./index"

/**
 * Words of the site graph (ADR 0012): its own DictionaryV04 file per language (`graph.en.json`,
 * `graph.ru.json`), loaded with the lazy Graph route only (SLO 1, docs/slo.md).
 */
export type GraphKey = keyof typeof en.messages

const catalog = locale === "ru" ? ru : en

export function tg(key: GraphKey, vars?: Record<string, string | number>): string {
  return fill(catalog.messages[key] ?? en.messages[key], vars)
}
