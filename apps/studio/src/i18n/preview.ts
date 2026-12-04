import en from "./preview.en.json"
import ru from "./preview.ru.json"
import { fill, locale } from "./index"

/**
 * Words of the preview card and of the import progress (a Cargo app shown outside the frame): their own DictionaryV04
 * file per language (`preview.en.json`, `preview.ru.json`), loaded with the lazy Preview and Editor chunks only
 * (SLO 1, docs/slo.md).
 */
export type PreviewKey = keyof typeof en.messages

const catalog = locale === "ru" ? ru : en

export function tprev(key: PreviewKey, vars?: Record<string, string | number>): string {
  return fill(catalog.messages[key] ?? en.messages[key], vars)
}
