import { For, Show, createSignal, type JSX } from "solid-js"
import type { DesktopEditionInfo } from "@buildy/agent-contract"
import { Box, Input, Label, Text } from "../primitives"

/** What the picker hands back: the edition.json text, its key names, and the typed values (never stored by the page). */
export type EditionChoice = { edition: string; info: DesktopEditionInfo; keys: Record<string, string> }

export type EditionWords = {
  file: string
  hint: string
  keysTitle: string
  summary: (info: DesktopEditionInfo) => string
  keyHint: string
  /** The file button, the "no file yet" text, the "optional" mark of a key and the note on keys left empty. */
  choose: string
  none: string
  optional: string
  skipNote: string
  /** "{n} of {total} keys entered". */
  count: (n: number, total: number) => string
}

/** The classes of the page the picker sits in (Settings or the setup wizard), so it looks like its neighbours. */
export type EditionClasses = { field: string; label: string; input: string; hint: string; pick: string }

export const SETTINGS_EDITION_CLASSES: EditionClasses = {
  field: "settings-field",
  label: "settings-card-title",
  input: "input mono",
  hint: "settings-card-sub",
  pick: "btn ghost edition-file-pick",
}
export const WIZARD_EDITION_CLASSES: EditionClasses = {
  field: "bsw-field",
  label: "bsw-field-label",
  input: "bsw-input",
  hint: "bsw-hint",
  pick: "bsw-btn bsw-btn-outline edition-file-pick",
}

/**
 * A key may be left empty: it is skipped, the provider stays without a key (Pi lists only keyed providers) and the
 * owner adds it later in Settings, Agents, Pi, Providers. So an edition can always be applied once it is parsed.
 */
export function editionReady(_c: EditionChoice | null): boolean {
  return true
}

/** How many of the edition's key names have a value. */
export function keysEntered(c: EditionChoice): number {
  return c.info.keyNames.filter((n) => (c.keys[n] ?? "").trim() !== "").length
}

/**
 * An edition.json of the configurator (BUI-59 in vibechat-desktop): the file is read here, the desktop app parses it
 * (POST /desktop/edition/parse) and the page shows one masked field per key name. The values go to the app once, on
 * Start or Apply; nothing is kept in the page after that.
 */
export function EditionPicker(props: {
  words: EditionWords
  disabled: boolean
  value: EditionChoice | null
  onChange: (c: EditionChoice | null) => void
  /** POST /desktop/edition/parse of the desktop app. */
  parse: (edition: string) => Promise<DesktopEditionInfo>
  classes: EditionClasses
}): JSX.Element {
  const [error, setError] = createSignal("")
  const [fileName, setFileName] = createSignal("")
  const cl = props.classes
  const pick = async (file: File | undefined) => {
    setError("")
    if (!file) {
      props.onChange(null)
      setFileName("")
      return
    }
    setFileName(file.name)
    try {
      const edition = await file.text()
      const info = await props.parse(edition)
      props.onChange({ edition, info, keys: {} })
    } catch (e) {
      props.onChange(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const setKey = (name: string, v: string) => {
    const c = props.value
    if (c) props.onChange({ ...c, keys: { ...c.keys, [name]: v } })
  }
  return (
    <Box class="edition-picker" data-edition-picker>
      <Box class={cl.field}>
        <Text tag="span" class={cl.label}>{props.words.file}</Text>
        <Box class="edition-file-row">
          <Label class={cl.pick}>
            <Text tag="span">{props.words.choose}</Text>
            <Input class="edition-file" type="file" accept=".json,application/json" disabled={props.disabled} data-edition-file
              onChange={(e) => void pick(e.currentTarget.files?.[0])} />
          </Label>
          <Text tag="span" class={cl.hint} data-edition-file-name>{fileName() || props.words.none}</Text>
        </Box>
      </Box>
      <Text class={cl.hint}>{props.words.hint}</Text>
      <Show when={error()}>
        <Text class="form-error" role="alert">{error()}</Text>
      </Show>
      <Show when={props.value}>
        {(c) => (
          <>
            <Text class={cl.hint} data-edition-summary>{props.words.summary(c().info)}</Text>
            <Show when={c().info.keyNames.length > 0}>
              <Text tag="span" class={cl.label}>{props.words.keysTitle}</Text>
              <Text class={cl.hint} data-edition-key-count>{props.words.count(keysEntered(c()), c().info.keyNames.length)}</Text>
              <For each={c().info.keyNames}>
                {(name) => (
                  <Label class={cl.field}>
                    <Text tag="span" class={cl.label}><Text tag="code">{name}</Text>{" "}<Text tag="span" class={cl.hint}>{props.words.optional}</Text></Text>
                    <Input class={cl.input} type="password" autocomplete="off" spellcheck={false} disabled={props.disabled}
                      data-edition-key={name} value={c().keys[name] ?? ""} onInput={(e) => setKey(name, e.currentTarget.value)} />
                  </Label>
                )}
              </For>
              <Text class={cl.hint}>{props.words.skipNote}</Text>
              <Text class={cl.hint}>{props.words.keyHint}</Text>
            </Show>
          </>
        )}
      </Show>
    </Box>
  )
}
