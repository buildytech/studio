import { ErrorBoundary, For, Show, createSignal, type JSX } from "solid-js"
import type { GitAccount, GitAccountsInfo } from "../../host/types"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset } from "../../i18n/settings"
import { Box, Button, Input, Label, Link, Select, SelectOption, Text } from "../../primitives"
import { EgressOffer } from "../EgressOffer"
import { GIT_LOAD_TIMEOUT_MS, egressNeedOf, normalizeGitAccounts, withTimeout, type EgressNeed } from "../git-accounts"

/** The provider's display name. */
export function providerLabel(info: GitAccountsInfo | null, id: string): string {
  return info?.providers.find((p) => p.id === id)?.label ?? id
}

/** Who an account is, for lists: the login, else the provider's note (GitVerse may hide the owner from a token). */
export function accountTitle(info: GitAccountsInfo | null, a: GitAccount): string {
  const who = a.login || tset("git.ownerHidden")
  return `${providerLabel(info, a.provider)}: ${who}${a.baseUrl ? ` (${a.baseUrl})` : ""}`
}

/**
 * Settings > Git accounts (server, the host's ADR 0021): personal access tokens of GitHub, GitVerse or GitLab. The
 * host checks a token with the provider before saving it and keeps it sealed; the Studio never sees it again (a
 * masked hint only). Projects bind a repository with one of these accounts in Project settings > Git.
 */
export default function Git(): JSX.Element {
  return (
    <ErrorBoundary
      fallback={(e: unknown, reset: () => void) => (
        <Box class="settings-cards">
          <Text class="form-error settings-banner" role="alert" data-git-error>
            {tset("git.loadFailed", { error: e instanceof Error ? e.message : String(e) })}
          </Text>
          <Box class="settings-actions">
            <Button class="btn ghost" type="button" data-git-retry onClick={reset}>{t("common.retry")}</Button>
          </Box>
        </Box>
      )}
    >
      <GitAccounts />
    </ErrorBoundary>
  )
}

function GitAccounts(): JSX.Element {
  const [info, setInfo] = createSignal<GitAccountsInfo | null>(null)
  const [provider, setProvider] = createSignal("github")
  const [baseUrl, setBaseUrl] = createSignal("")
  const [token, setToken] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [problem, setProblem] = createSignal("")
  const [egress, setEgress] = createSignal<EgressNeed | null>(null)
  const [loading, setLoading] = createSignal(true)

  // Every answer is normalized: an odd shape is shown as a problem, never left as a silent "Loading…".
  const take = (raw: unknown) => {
    const n = normalizeGitAccounts(raw)
    setInfo(n.info)
    setProblem(n.problem ? tset("git.badAnswer") : "")
    const eg = egressNeedOf(raw)
    if (eg) setEgress(eg)
  }
  const fail = (e: unknown) => {
    setError(e instanceof Error ? e.message : String(e))
    setEgress(egressNeedOf(e))
  }
  let generation = 0
  const load = async () => {
    const g = ++generation
    setLoading(true)
    setError("")
    try {
      const raw = await withTimeout(api.gitAccounts(), GIT_LOAD_TIMEOUT_MS, tset("git.timeout"))
      if (g === generation) take(raw)
    } catch (e) {
      if (g === generation) fail(e)
    } finally {
      if (g === generation) setLoading(false)
    }
  }
  void load()

  const run = async (what: () => Promise<GitAccountsInfo>, done?: string) => {
    if (busy()) return false
    setBusy(true)
    setError("")
    setNotice("")
    setEgress(null)
    try {
      take(await what())
      if (done) setNotice(done)
      return true
    } catch (e) {
      fail(e)
      return false
    } finally {
      setBusy(false)
    }
  }

  const current = () => info()?.providers.find((p) => p.id === provider())
  const add = () => {
    const tok = token().trim()
    if (!tok) return
    void run(() => api.addGitAccount(provider(), tok, current()?.baseUrl ? baseUrl().trim() || undefined : undefined), tset("git.added")).then((ok) => {
      // the token leaves the form either way: a rejected one is typed again, never kept in the page
      setToken("")
      if (ok) setBaseUrl("")
    })
  }

  return (
    <Box class="settings-cards">
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert" data-git-error>{error()}</Text>
      </Show>
      <Show when={notice()}>
        <Text class="settings-notice" role="status">{notice()}</Text>
      </Show>
      <Show when={problem()}>
        <Text class="form-error settings-banner" role="alert" data-git-problem>{problem()}</Text>
      </Show>
      <Show when={egress()}>{(n) => <EgressOffer need={n()} onAllowed={() => setNotice(tset("egress.retryAction"))} />}</Show>
      <Show when={!info() && (error() || !loading())}>
        <Box class="settings-actions">
          <Button class="btn ghost" type="button" data-git-retry onClick={() => void load()}>{t("common.retry")}</Button>
        </Box>
      </Show>
      <Show when={info()} fallback={<Show when={!error() && loading()}><Text class="muted" data-git-loading>{t("common.loading")}</Text></Show>}>
        {(d) => (
          <>
            <Show when={!d().available}>
              <Box tag="section" class="settings-card">
                <Text class="settings-card-sub" data-git-unavailable>{d().reason || tset("git.unavailable")}</Text>
              </Box>
            </Show>
            <Show when={d().available}>
              <Box tag="section" class="settings-card" aria-labelledby="git-accounts-title">
                <Text tag="h2" id="git-accounts-title" class="settings-card-title">{tset("git.accounts")}</Text>
                <Show when={d().accounts.length > 0} fallback={<Text class="settings-card-sub" data-git-none>{tset("git.none")}</Text>}>
                  <For each={d().accounts}>
                    {(a) => (
                      <Box class="settings-option" data-git-account={a.provider}>
                        <Text class="settings-card-title">{accountTitle(d(), a)}</Text>
                        <Show when={a.name}>
                          <Text class="settings-card-sub">{a.name}</Text>
                        </Show>
                        <Text class="settings-card-sub mono" data-git-token>{tset("git.token", { hint: a.token })}</Text>
                        <Show when={a.scopes.length > 0}>
                          <Text class="settings-card-sub">{tset("git.scopes", { scopes: a.scopes.join(", ") })}</Text>
                        </Show>
                        <Show when={a.expiresAt}>
                          <Text class="settings-card-sub">{tset("git.expires", { date: a.expiresAt! })}</Text>
                        </Show>
                        <Show when={a.note}>
                          <Text class="settings-card-sub">{a.note}</Text>
                        </Show>
                        <Show when={a.checkError}>
                          <Text class="form-error" role="alert">{a.checkError}</Text>
                        </Show>
                        <Box class="settings-actions">
                          <Button class="btn ghost" type="button" disabled={busy()} data-git-check onClick={() => void run(() => api.checkGitAccount(a.id), tset("git.checked"))}>
                            {tset("git.check")}
                          </Button>
                          <Button class="btn ghost" type="button" disabled={busy()} data-git-remove onClick={() => void run(() => api.deleteGitAccount(a.id), tset("git.removed"))}>
                            {tset("git.remove")}
                          </Button>
                        </Box>
                      </Box>
                    )}
                  </For>
                </Show>
              </Box>
              <Box tag="section" class="settings-card" aria-labelledby="git-add-title">
                <Text tag="h2" id="git-add-title" class="settings-card-title">{tset("git.addTitle")}</Text>
                <Label class="settings-field">
                  <Text tag="span" class="settings-card-title">{tset("git.provider")}</Text>
                  <Select class="input" value={provider()} disabled={busy()} data-git-provider onChange={(e) => setProvider(e.currentTarget.value)}>
                    <For each={d().providers}>{(p) => <SelectOption value={p.id}>{p.label}</SelectOption>}</For>
                  </Select>
                </Label>
                <Show when={current()?.baseUrl}>
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("git.baseUrl")}</Text>
                    <Input class="input mono" value={baseUrl()} placeholder={tset("git.baseUrlPlaceholder")} spellcheck={false} autocomplete="off" disabled={busy()} data-git-base onInput={(e) => setBaseUrl(e.currentTarget.value)} />
                  </Label>
                </Show>
                <Label class="settings-field">
                  <Text tag="span" class="settings-card-title">{tset("git.tokenLabel")}</Text>
                  <Input
                    class="input mono"
                    type="password"
                    value={token()}
                    spellcheck={false}
                    autocomplete="off"
                    disabled={busy()}
                    data-git-token-input
                    onInput={(e) => setToken(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") add()
                    }}
                  />
                </Label>
                <Show when={current()}>
                  {(p) => (
                    <>
                      <Text class="settings-card-sub">{p().tokenHelp}</Text>
                      <Link class="link" href={p().tokenUrl} target="_blank" rel="noopener noreferrer">{tset("git.createToken", { provider: p().label })}</Link>
                    </>
                  )}
                </Show>
                <Text class="settings-card-sub">{tset("git.storage")}</Text>
                <Box class="settings-actions">
                  <Button class="btn" type="button" disabled={busy() || token().trim() === ""} data-git-add onClick={add}>
                    {busy() ? tset("git.checking") : tset("git.add")}
                  </Button>
                </Box>
              </Box>
            </Show>
          </>
        )}
      </Show>
    </Box>
  )
}
