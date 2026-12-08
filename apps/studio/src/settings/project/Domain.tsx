import { For, Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { DomainRecord, DomainsInfo } from "../../host/types"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset, type SettingsKey } from "../../i18n/settings"
import { Box, Button, Input, Label, Link, Text } from "../../primitives"

/** A domain the host may accept (the host checks again): letters, digits, hyphens and dots, at least two labels. */
export function plausibleDomain(v: string): boolean {
  const s = v.trim().toLowerCase().replace(/\.$/, "")
  if (s.length < 3 || s.length > 253 || !s.includes(".")) return false
  return s.split(".").every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l) || /^xn--[a-z0-9-]+$/.test(l))
}

/** A pasted URL ("https://example.com/") is reduced to its host. */
export function domainInput(v: string): string {
  let s = v.trim().toLowerCase()
  s = s.replace(/^[a-z]+:\/\//, "")
  s = s.split(/[/?#]/)[0] ?? ""
  return s.replace(/:\d+$/, "").replace(/\.$/, "")
}

const SITE_BUSY = new Set(["building", "starting"])

/**
 * Project settings, Domain (the host's ADR 0020, server only): the project's own domain, the DNS records to add at the
 * domain's DNS provider (a CNAME or A records to the server, a TXT token that proves ownership), the host's DNS check,
 * and Publish: the production build of the managed site on that domain. The preview never serves the domain.
 */
export default function Domain(props: { projectId: string }): JSX.Element {
  const [info, setInfo] = createSignal<DomainsInfo | null>(null)
  const [host, setHost] = createSignal("")
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [copied, setCopied] = createSignal("")
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  onCleanup(() => {
    disposed = true
    if (timer) clearTimeout(timer)
  })

  const schedule = (d: DomainsInfo) => {
    if (timer) clearTimeout(timer)
    if (disposed) return
    if (SITE_BUSY.has(d.site.state)) timer = setTimeout(() => void load(), 2000)
    else if (d.domain && d.domain.status !== "verified") timer = setTimeout(() => void load(), 15000)
  }
  const show = (d: DomainsInfo) => {
    setInfo(d)
    schedule(d)
  }
  const load = async () => {
    try {
      const d = await api.domains(props.projectId)
      if (!disposed) show(d)
    } catch (e) {
      if (!disposed) setError(e instanceof Error ? e.message : String(e))
    }
  }
  void load()

  const run = async (what: () => Promise<DomainsInfo>, done?: SettingsKey): Promise<boolean> => {
    if (busy()) return false
    setBusy(true)
    setError("")
    setNotice("")
    try {
      show(await what())
      if (done) setNotice(tset(done))
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = () => {
    const h = domainInput(host())
    if (!plausibleDomain(h)) return
    void run(() => api.setDomain(props.projectId, h), "domain.added").then((ok) => {
      if (ok) setHost("")
    })
  }

  const copy = async (key: string, text: string) => {
    await navigator.clipboard?.writeText(text).catch(() => undefined)
    setCopied(key)
    setTimeout(() => setCopied((c) => (c === key ? "" : c)), 1500)
  }

  const purposeKey = (r: DomainRecord) => `domain.record.${r.purpose}` as SettingsKey

  return (
    <Box class="settings-cards">
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert">{error()}</Text>
      </Show>
      <Show when={notice()}>
        <Text class="settings-notice" role="status">{notice()}</Text>
      </Show>
      <Show when={info()} fallback={<Show when={!error()}><Text class="muted">{t("common.loading")}</Text></Show>}>
        {(d) => (
          <>
            <Show when={!d().available}>
              <Box tag="section" class="settings-card">
                <Text class="settings-card-sub" data-domain-unavailable>{d().reason || tset("domain.unavailable")}</Text>
              </Box>
            </Show>
            <Show when={d().available}>
              <Box tag="section" class="settings-card" aria-labelledby="domain-title" data-domain-status={d().domain?.status ?? "none"}>
                <Text tag="h2" id="domain-title" class="settings-card-title">{tset("domain.title")}</Text>
                <Show
                  when={d().domain}
                  fallback={
                    <>
                      <Text class="settings-card-sub">{tset("domain.addLead", { target: d().target })}</Text>
                      <Label class="settings-field">
                        <Text tag="span" class="settings-card-title">{tset("domain.host")}</Text>
                        <Input
                          class="input mono"
                          value={host()}
                          spellcheck={false}
                          autocomplete="off"
                          placeholder={tset("domain.hostPlaceholder")}
                          disabled={busy()}
                          data-domain-host
                          onInput={(e) => setHost(e.currentTarget.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") add()
                          }}
                        />
                      </Label>
                      <Show when={host().trim() !== "" && !plausibleDomain(domainInput(host()))}>
                        <Text class="form-error" role="alert" data-domain-problem>{tset("domain.hostBad")}</Text>
                      </Show>
                      <Box class="settings-actions">
                        <Button class="btn" type="button" data-domain-add disabled={busy() || !plausibleDomain(domainInput(host()))} onClick={add}>
                          {tset("domain.add")}
                        </Button>
                      </Box>
                    </>
                  }
                >
                  {(dom) => (
                    <>
                      <Text class="settings-card-sub mono" data-domain-name>{dom().host}</Text>
                      <Text class="settings-card-sub" data-domain-state={dom().status}>
                        {tset(`domain.status.${dom().status}` as SettingsKey)}
                      </Text>
                      <Show when={dom().error}>
                        <Text class="form-error" role="alert" data-domain-error>{dom().error}</Text>
                      </Show>
                      <Show when={dom().sameSiteWithStudio}>
                        <Text class="settings-card-sub" data-domain-same-site>{tset("domain.sameSite")}</Text>
                      </Show>
                      <Box class="settings-actions">
                        <Button class="btn" type="button" data-domain-verify disabled={busy()} onClick={() => void run(() => api.verifyDomain(props.projectId))}>
                          {tset("domain.verify")}
                        </Button>
                        <Button class="btn ghost" type="button" data-domain-remove disabled={busy()} onClick={() => void run(() => api.removeDomain(props.projectId), "domain.removed")}>
                          {tset("domain.remove")}
                        </Button>
                      </Box>
                    </>
                  )}
                </Show>
              </Box>

              <Show when={d().domain}>
                {(dom) => (
                  <Box tag="section" class="settings-card" aria-labelledby="domain-records-title">
                    <Text tag="h2" id="domain-records-title" class="settings-card-title">{tset("domain.recordsTitle")}</Text>
                    <Text class="settings-card-sub">{tset(dom().apex ? "domain.recordsLeadApex" : "domain.recordsLead", { target: d().target })}</Text>
                    <For each={dom().records}>
                      {(r, i) => (
                        <Box class="settings-option" data-domain-record={r.type}>
                          <Text class="settings-card-sub">{tset(purposeKey(r))}</Text>
                          <Text class="settings-card-sub mono">{`${r.type}  ${r.name}  ->  ${r.value}`}</Text>
                          <Box class="settings-actions">
                            <Button class="btn ghost" type="button" data-domain-copy-name onClick={() => void copy(`n${i()}`, r.name)}>
                              {copied() === `n${i()}` ? tset("domain.copied") : tset("domain.copyName")}
                            </Button>
                            <Button class="btn ghost" type="button" data-domain-copy-value onClick={() => void copy(`v${i()}`, r.value)}>
                              {copied() === `v${i()}` ? tset("domain.copied") : tset("domain.copyValue")}
                            </Button>
                          </Box>
                        </Box>
                      )}
                    </For>
                    <Text class="settings-card-sub">{tset("domain.recordsHint")}</Text>
                  </Box>
                )}
              </Show>

              <Box tag="section" class="settings-card" aria-labelledby="domain-publish-title" data-site-state={d().site.state}>
                <Text tag="h2" id="domain-publish-title" class="settings-card-title">{tset("domain.publishTitle")}</Text>
                <Text class="settings-card-sub">{tset(`domain.site.${d().site.state}` as SettingsKey)}</Text>
                <Show when={d().site.step && SITE_BUSY.has(d().site.state)}>
                  <Text class="settings-card-sub" data-site-step>{d().site.step}</Text>
                </Show>
                <Show when={d().site.url && d().site.state === "live"}>
                  <Link class="link" href={d().site.url!} target="_blank" rel="noopener noreferrer" data-site-url>{d().site.url}</Link>
                </Show>
                <Show when={d().site.error}>
                  <Text class="form-error" role="alert" data-site-error>{d().site.error}</Text>
                </Show>
                <Show when={d().publishBlocked}>
                  <Text class="settings-card-sub" data-publish-blocked>{d().publishBlocked}</Text>
                </Show>
                <Text class="settings-card-sub">{tset("domain.publishLead")}</Text>
                <Box class="settings-actions">
                  <Button
                    class="btn"
                    type="button"
                    data-site-publish
                    disabled={busy() || !d().canPublish || SITE_BUSY.has(d().site.state)}
                    onClick={() => void run(() => api.publish(props.projectId))}
                  >
                    {d().site.state === "live" ? tset("domain.republish") : tset("domain.publish")}
                  </Button>
                  <Show when={d().site.state !== "off"}>
                    <Button class="btn ghost" type="button" data-site-unpublish disabled={busy()} onClick={() => void run(() => api.unpublish(props.projectId), "domain.unpublished")}>
                      {tset("domain.unpublish")}
                    </Button>
                  </Show>
                </Box>
              </Box>
            </Show>
          </>
        )}
      </Show>
    </Box>
  )
}
