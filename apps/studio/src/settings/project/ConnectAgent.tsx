import { For, Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { ManagedConnect, ManagedIssuedToken, ManagedPreset, ManagedToken } from "../../host/types"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset, type SettingsKey } from "../../i18n/settings"
import { Box, Button, Checkbox, Input, Label, Link, Radio, Text, Textarea } from "../../primitives"

/**
 * The presets of the shared MCP contract (github.com/buildytech/mcp, contract/tools.json). The host sends them with
 * the token list; these copies are for an older host that does not.
 */
export const RECOMMENDED_SCOPES = ["entries:write", "media:write", "terms:read", "comments:read", "menus:read", "settings:read", "revisions:read", "graph:read"]
export const READ_SCOPES = ["entries:read", "terms:read", "comments:read", "menus:read", "settings:read", "graph:read", "revisions:read"]
export const EDITOR_SCOPES = [
  "entries:write",
  "terms:write",
  "comments:write",
  "menus:write",
  "settings:write",
  "media:write",
  "graph:read",
  "revisions:read",
]

export type ScopePreset = "recommended" | "read" | "editor" | "custom"

/** The scopes of a preset: the host's (from the contract) when it sent them, else the built-in copy. */
export function scopesFor(preset: ScopePreset, custom: string[], fromHost: readonly ManagedPreset[] = []): string[] {
  if (preset === "custom") return custom
  const hosted = fromHost.find((p) => p.id === preset)
  if (hosted?.scopes.length) return hosted.scopes
  if (preset === "read") return READ_SCOPES
  if (preset === "editor") return EDITOR_SCOPES
  return RECOMMENDED_SCOPES
}

/** active, revoked or expired, from the record and the clock. */
export function tokenState(tok: ManagedToken, now = Date.now()): "active" | "revoked" | "expired" {
  if (tok.revoked_at) return "revoked"
  const exp = Date.parse(tok.expires_at)
  return Number.isFinite(exp) && exp <= now ? "expired" : "active"
}

/** The MCP client config and a short prompt for an outside agent (shown once, with the secret). */
export function connectSnippet(name: string, c: ManagedConnect, token: string): string {
  const server = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site"
  const config = { mcpServers: { [server]: { url: c.mcp ?? c.mcpPath, headers: { Authorization: `Bearer ${token}` } } } }
  return [
    JSON.stringify(config, null, 2),
    "",
    `This site's content is available through the MCP server above (or REST ${c.api ?? c.apiPath}, OpenAPI ${c.openapi ?? c.openapiPath}).`,
    "Read with list_entries / get_entry before you change anything (the author may be editing in BuildY Studio or the",
    "site admin): the last save wins and every save is kept as a revision (list_revisions). Upload images with",
    "upload_media (list_media shows the existing ones) and put the returned URL in the Markdown body or metadata.cover_image.",
  ].join("\n")
}

function day(v?: string): string {
  if (!v) return "—"
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString()
}

/**
 * Connect agent (managed mode, phase 2): the endpoints an outside agent uses and the site's API tokens. A token is
 * stored in the site's database as a hash; its secret is shown here once, with a ready MCP config.
 */
export default function ConnectAgent(props: { projectId: string }): JSX.Element {
  const [tokens, setTokens] = createSignal<ManagedToken[] | null>(null)
  const [connect, setConnect] = createSignal<ManagedConnect | null>(null)
  const [known, setKnown] = createSignal<string[]>([])
  const [presets, setPresets] = createSignal<ManagedPreset[]>([])
  const [error, setError] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [name, setName] = createSignal("")
  const [preset, setPreset] = createSignal<ScopePreset>("recommended")
  const [custom, setCustom] = createSignal<string[]>([])
  const [days, setDays] = createSignal("90")
  const [issued, setIssued] = createSignal<ManagedIssuedToken | null>(null)
  const [confirmRevoke, setConfirmRevoke] = createSignal("")
  const [copied, setCopied] = createSignal("")
  let disposed = false
  onCleanup(() => {
    disposed = true
  })

  const load = async () => {
    try {
      const r = await api.managedTokens(props.projectId)
      if (disposed) return
      setTokens(r.data)
      setConnect(r.connect)
      setKnown(r.scopes)
      setPresets(r.presets ?? [])
      setError("")
    } catch (e) {
      if (!disposed) setError(e instanceof Error ? e.message : String(e))
    }
  }
  void load()

  const daysValue = () => Number.parseInt(days(), 10)
  const validDays = () => Number.isInteger(daysValue()) && daysValue() >= 1 && daysValue() <= 365
  const scopes = () => scopesFor(preset(), custom(), presets())
  const canCreate = () => !busy() && name().trim() !== "" && scopes().length > 0 && validDays()

  const create = async () => {
    if (!canCreate()) return
    setBusy(true)
    setError("")
    try {
      const r = await api.createManagedToken(props.projectId, { name: name().trim(), scopes: scopes(), days: daysValue() })
      setIssued(r)
      setName("")
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : tset("connect.createFailed"))
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    if (confirmRevoke() !== id) {
      setConfirmRevoke(id)
      return
    }
    setBusy(true)
    setError("")
    try {
      await api.revokeManagedToken(props.projectId, id)
      setConfirmRevoke("")
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : tset("connect.revokeFailed"))
    } finally {
      setBusy(false)
    }
  }

  const copy = async (what: string, text: string) => {
    await navigator.clipboard?.writeText(text).catch(() => undefined)
    setCopied(what)
  }

  const toggleScope = (s: string, on: boolean) => setCustom((cur) => (on ? [...cur.filter((x) => x !== s), s] : cur.filter((x) => x !== s)))

  const endpoints = (): { key: SettingsKey; url: string }[] => {
    const c = connect()
    if (!c) return []
    return [
      { key: "connect.mcp", url: c.mcp ?? c.mcpPath },
      ...(c.mcpLoopback ? [{ key: "connect.mcpLoopback" as SettingsKey, url: c.mcpLoopback }] : []),
      { key: "connect.rest", url: c.api ?? c.apiPath },
      { key: "connect.openapi", url: c.openapi ?? c.openapiPath },
    ]
  }

  return (
    <Box tag="section" class="settings-card" aria-labelledby="connect-agent-title" data-connect-agent>
      <Text tag="h2" id="connect-agent-title" class="settings-card-title">{tset("connect.title")}</Text>
      <Text class="settings-card-sub">{tset("connect.lead")}</Text>
      <Show when={error()}>
        <Text class="form-error" role="alert" data-connect-error>{error()}</Text>
      </Show>

      <Show when={connect() && connect()!.running === false}>
        <Text class="settings-card-sub" role="status" data-connect-stopped>{tset("connect.stopped")}</Text>
      </Show>
      <Show when={connect()?.public}>
        <Text class="settings-card-sub" data-connect-public>{tset("connect.public")}</Text>
      </Show>
      <Box tag="ul" class="settings-defs" data-connect-endpoints>
        <For each={endpoints()}>
          {(e) => (
            <Box tag="li">
              <Text tag="span" class="settings-card-sub">{tset(e.key)}</Text>
              <Show when={/^https?:/.test(e.url)} fallback={<Text tag="code">{e.url}</Text>}>
                <Show when={e.key === "connect.mcp" || e.key === "connect.mcpLoopback"} fallback={<Link href={e.url} target="_blank" rel="noopener noreferrer">{e.url}</Link>}>
                  <Text tag="code" data-connect-mcp-url>{e.url}</Text>
                </Show>
              </Show>
              <Button class="btn ghost" type="button" data-connect-copy-url={e.key} aria-label={tset("connect.copyUrl")} onClick={() => void copy(e.key, e.url)}>
                {copied() === e.key ? tset("connect.copied") : tset("connect.copyUrl")}
              </Button>
            </Box>
          )}
        </For>
      </Box>

      <Show when={issued()}>
        {(n) => (
          <Box class="settings-card settings-secret" role="status" data-connect-issued>
            <Text class="settings-card-title">{tset("connect.issuedTitle", { name: n().record.name })}</Text>
            <Text class="settings-card-sub">{tset("connect.issuedLead")}</Text>
            <Input class="input mono" readOnly value={n().token} data-connect-secret onFocus={(e) => e.currentTarget.select()} />
            <Box class="settings-actions">
              <Button class="btn" type="button" data-connect-copy-token onClick={() => void copy("token", n().token)}>
                {copied() === "token" ? tset("connect.copied") : tset("connect.copyToken")}
              </Button>
              <Button class="btn ghost" type="button" data-connect-copy-snippet onClick={() => void copy("snippet", connectSnippet(n().record.name, n().connect, n().token))}>
                {copied() === "snippet" ? tset("connect.copied") : tset("connect.copySnippet")}
              </Button>
              <Button class="btn ghost" type="button" data-connect-dismiss onClick={() => { setIssued(null); setCopied("") }}>
                {tset("connect.dismiss")}
              </Button>
            </Box>
            <Textarea class="input mono" readOnly rows={10} value={connectSnippet(n().record.name, n().connect, n().token)} data-connect-snippet />
          </Box>
        )}
      </Show>

      <Text tag="h3" class="settings-card-title">{tset("connect.tokens")}</Text>
      <Show when={tokens()} fallback={<Show when={!error()}><Text class="muted">{t("common.loading")}</Text></Show>}>
        {(list) => (
          <Show when={list().length > 0} fallback={<Text class="settings-card-sub" data-connect-empty>{tset("connect.none")}</Text>}>
            <Box tag="ul" class="settings-tokens" data-connect-tokens>
              <For each={list()}>
                {(tok) => (
                  <Box tag="li" class="settings-token" data-connect-token={tok.id} data-state={tokenState(tok)}>
                    <Box>
                      <Text tag="span" class="settings-card-title">{tok.name}</Text>{" "}
                      <Text tag="code" class="muted">{tok.prefix + "…"}</Text>
                      <Text class="settings-card-sub">{tok.scopes.join(", ")}</Text>
                      <Text class="settings-card-sub">
                        {tset(`connect.state.${tokenState(tok)}` as SettingsKey, { date: day(tok.revoked_at ?? tok.expires_at) })}
                        {" · "}
                        {tset("connect.lastUsed", { date: day(tok.last_used_at) })}
                      </Text>
                    </Box>
                    <Show when={tokenState(tok) === "active"}>
                      <Button class="btn ghost" type="button" disabled={busy()} data-connect-revoke={tok.id} onClick={() => void revoke(tok.id)}>
                        {confirmRevoke() === tok.id ? tset("connect.revokeConfirm") : tset("connect.revoke")}
                      </Button>
                    </Show>
                  </Box>
                )}
              </For>
            </Box>
          </Show>
        )}
      </Show>

      <Text tag="h3" class="settings-card-title">{tset("connect.newToken")}</Text>
      <Label class="settings-field">
        <Text tag="span" class="settings-card-sub">{tset("connect.name")}</Text>
        <Input class="input" value={name()} maxLength={100} placeholder={tset("connect.namePlaceholder")} disabled={busy()} data-connect-name onInput={(e) => setName(e.currentTarget.value)} />
      </Label>
      <Box role="radiogroup" aria-label={tset("connect.access")} class="settings-field" data-connect-presets>
        <For each={["recommended", "editor", "read", "custom"] as ScopePreset[]}>
          {(p) => (
            <Label class="settings-check">
              <Radio name="connect-preset" checked={preset() === p} disabled={busy()} data-connect-preset={p} onChange={() => setPreset(p)} />
              <Text tag="span">{tset(`connect.preset.${p}` as SettingsKey)}</Text>
            </Label>
          )}
        </For>
      </Box>
      <Show when={preset() === "custom"}>
        <Box class="settings-scopes" data-connect-scopes>
          <For each={known()}>
            {(s) => (
              <Label class="settings-check">
                <Checkbox checked={custom().includes(s)} disabled={busy()} data-connect-scope={s} onChange={(e) => toggleScope(s, e.currentTarget.checked)} />
                <Text tag="code">{s}</Text>
              </Label>
            )}
          </For>
        </Box>
      </Show>
      <Show when={preset() !== "custom"}>
        <Text class="settings-card-sub" data-connect-scope-list>{scopes().join(", ")}</Text>
      </Show>
      <Label class="settings-field">
        <Text tag="span" class="settings-card-sub">{tset("connect.days")}</Text>
        <Input class="input" type="number" min="1" max="365" value={days()} disabled={busy()} data-connect-days onInput={(e) => setDays(e.currentTarget.value)} />
      </Label>
      <Show when={!validDays()}>
        <Text class="form-error" role="alert">{tset("connect.daysBad")}</Text>
      </Show>
      <Box class="settings-actions">
        <Button class="btn" type="button" disabled={!canCreate()} data-connect-create onClick={() => void create()}>
          {tset("connect.create")}
        </Button>
      </Box>
    </Box>
  )
}
