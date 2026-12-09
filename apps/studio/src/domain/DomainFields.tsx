import { For, Show, type JSX } from "solid-js"
import type { DesktopDomainInput } from "@buildy/agent-contract"
import { Box, Input, Label, Text } from "../primitives"

/** The owner's names for Domain and HTTPS (ADR 0028 in vibechat-desktop), as typed. */
export type DomainNames = { previewSuffix: string; sitesTarget: string; studioHost: string }

export const emptyDomainNames = (): DomainNames => ({ previewSuffix: "", sitesTarget: "", studioHost: "" })

const clean = (s: string) =>
  s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^\*\./, "").replace(/\/+$/, "").replace(/\.$/, "")

/** The input for the app, or undefined when nothing is typed (the step is optional). */
export function domainInput(n: DomainNames): DesktopDomainInput | undefined {
  const previewSuffix = clean(n.previewSuffix)
  const sitesTarget = clean(n.sitesTarget)
  const studioHost = clean(n.studioHost)
  if (!previewSuffix && !sitesTarget && !studioHost) return undefined
  return { previewSuffix, sitesTarget, ...(studioHost ? { studioHost } : {}) }
}

/** Nothing typed, or both required names typed (the app checks the rest). */
export function domainReady(n: DomainNames): boolean {
  const d = domainInput(n)
  return !d || (d.previewSuffix !== "" && d.sitesTarget !== "")
}

/** The DNS records the names need (A records to the server's address). */
export function domainRecords(n: DomainNames, address: string): string[] {
  const d = domainInput(n)
  if (!d || !d.previewSuffix || !d.sitesTarget) return []
  const ip = address.replace(/:\d+$/, "").replace(/^\[|\]$/g, "") || "<server IPv4>"
  return [`${d.sitesTarget} A ${ip}`, `*.${d.previewSuffix} A ${ip}`, ...(d.studioHost ? [`${d.studioHost} A ${ip}`] : [])]
}

export type DomainWords = {
  previewSuffix: string
  sitesTarget: string
  studioHost: string
  previewHint?: string
  sitesHint?: string
  studioHint?: string
  records: string
}

/** Three name fields and the DNS records they need. */
export function DomainFields(props: {
  words: DomainWords
  value: DomainNames
  onChange: (n: DomainNames) => void
  disabled: boolean
  address: string
  fieldClass: string
  labelClass: string
  inputClass: string
  hintClass: string
}): JSX.Element {
  const field = (key: keyof DomainNames, label: string, hint: string | undefined, placeholder: string) => (
    <Label class={props.fieldClass}>
      <Text tag="span" class={props.labelClass}>{label}</Text>
      <Input class={props.inputClass} type="text" autocomplete="off" spellcheck={false} disabled={props.disabled}
        placeholder={placeholder} data-domain-field={key}
        value={props.value[key]} onInput={(e) => props.onChange({ ...props.value, [key]: e.currentTarget.value })} />
      <Show when={hint}><Text tag="span" class={props.hintClass}>{hint}</Text></Show>
    </Label>
  )
  const records = () => domainRecords(props.value, props.address)
  return (
    <>
      {field("previewSuffix", props.words.previewSuffix, props.words.previewHint, "preview.example.net")}
      {field("sitesTarget", props.words.sitesTarget, props.words.sitesHint, "sites.example.net")}
      {field("studioHost", props.words.studioHost, props.words.studioHint, "app.example.net")}
      <Show when={records().length > 0}>
        <Text class={props.hintClass}>{props.words.records}</Text>
        <Box tag="ul" class="settings-steps" data-domain-records>
          <For each={records()}>{(r) => <Box tag="li"><Text tag="code">{r}</Text></Box>}</For>
        </Box>
      </Show>
    </>
  )
}
