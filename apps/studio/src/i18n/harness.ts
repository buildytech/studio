import en from "./harness.en.json"
import ru from "./harness.ru.json"
import { fill, locale } from "./index"

/**
 * Words of the Harness section (vibechat-desktop ADR 0014): their own DictionaryV04 file per language
 * (`harness.en.json`, `harness.ru.json`), loaded with the lazy Harness chunk only (SLO 1, docs/slo.md).
 */
export type HarnessKey = keyof typeof en.messages

const catalog = locale === "ru" ? ru : en

export function tharn(key: HarnessKey, vars?: Record<string, string | number>): string {
  return fill((catalog.messages as Record<string, string>)[key] ?? en.messages[key], vars)
}
