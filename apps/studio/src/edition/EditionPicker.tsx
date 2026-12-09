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
}

/** Every key name has a value (the app refuses an edition without them). */
export function editionReady(c: EditionChoice | null): boolean {
  return !c || c.info.keyNames.every((n) => (c.keys[n] ?? "").trim() !== "")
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
}): JSX.Element {
  const [error, setError] = createSignal("")
  const pick = async (file: File | undefined) => {
    setError("")
    if (!file) {
      props.onChange(null)
      return
    }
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
      <Label class="bsw-field">
        <Text tag="span" class="bsw-field-label">{props.words.file}</Text>
        <Input class="bsw-input" type="file" accept=".json,application/json" disabled={props.disabled} data-edition-file
          onChange={(e) => void pick(e.currentTarget.files?.[0])} />
      </Label>
      <Text class="bsw-hint">{props.words.hint}</Text>
      <Show when={error()}>
        <Text class="form-error" role="alert">{error()}</Text>
      </Show>
      <Show when={props.value}>
        {(c) => (
          <>
            <Text class="bsw-hint" data-edition-summary>{props.words.summary(c().info)}</Text>
            <Show when={c().info.keyNames.length > 0}>
              <Text tag="span" class="bsw-field-label">{props.words.keysTitle}</Text>
              <For each={c().info.keyNames}>
                {(name) => (
                  <Label class="bsw-field">
                    <Text tag="span" class="bsw-field-label"><Text tag="code">{name}</Text></Text>
                    <Input class="bsw-input" type="password" autocomplete="off" spellcheck={false} disabled={props.disabled}
                      data-edition-key={name} value={c().keys[name] ?? ""} onInput={(e) => setKey(name, e.currentTarget.value)} />
                  </Label>
                )}
              </For>
              <Text class="bsw-hint">{props.words.keyHint}</Text>
            </Show>
          </>
        )}
      </Show>
    </Box>
  )
}
