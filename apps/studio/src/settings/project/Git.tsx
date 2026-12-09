import { ErrorBoundary, For, Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { GitAccountsInfo, GitRepo, ProjectGitInfo, SiteState } from "../../host/types"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset } from "../../i18n/settings"
import { Box, Button, Input, Label, Link, Select, SelectOption, Text } from "../../primitives"
import { accountTitle } from "../sections/Git"
import { EgressOffer } from "../EgressOffer"
import { GIT_LOAD_TIMEOUT_MS, egressNeedOf, normalizeGitAccounts, withTimeout, type EgressNeed } from "../git-accounts"

/** "owner/name" or an https URL: what the host accepts as a repository (it checks again, per provider). */
export function plausibleRepo(v: string): boolean {
  const s = v.trim()
  if (/^https:\/\//.test(s)) return /^https:\/\/[^/\s@]+\/[^/\s]+\/[^\s]+$/.test(s)
  return /^[A-Za-z0-9_.][A-Za-z0-9_.-]*\/[A-Za-z0-9_.][A-Za-z0-9_./-]*$/.test(s)
}

const SITE_BUSY = new Set<SiteState>(["building", "starting"])

/**
 * Project settings > Git (the host's ADR 0021, server only): bind a repository of a saved git account (Settings >
 * Git accounts) and a branch, then Push (one commit of the project's files without local-only files such as env
 * files, databases and uploads), Pull (fast-forward only: when both sides changed it stops and says so) and Deploy
 * from branch (pull, then the production Publish of ADR 0020).
 */
export default function GitProject(props: { projectId: string }): JSX.Element {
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
      <GitProjectBody projectId={props.projectId} />
    </ErrorBoundary>
  )
}

function GitProjectBody(props: { projectId: string }): JSX.Element {
  const [info, setInfo] = createSignal<ProjectGitInfo | null>(null)
  const [accounts, setAccounts] = createSignal<GitAccountsInfo | null>(null)
  const [account, setAccount] = createSignal("")
  const [repos, setRepos] = createSignal<GitRepo[] | null>(null)
  const [repo, setRepo] = createSignal("")
  const [branch, setBranch] = createSignal("main")
  const [newName, setNewName] = createSignal("")
  const [authorName, setAuthorName] = createSignal("")
  const [authorEmail, setAuthorEmail] = createSignal("")
  const [message, setMessage] = createSignal("")
  const [site, setSite] = createSignal<SiteState | "">("")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  onCleanup(() => {
    disposed = true
    if (timer) clearTimeout(timer)
  })

  const [egress, setEgress] = createSignal<EgressNeed | null>(null)
  const fail = (e: unknown) => {
    setError(e instanceof Error ? e.message : String(e))
    const eg = egressNeedOf(e)
    if (eg) setEgress(eg)
  }
  const pollSite = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(async () => {
      if (disposed) return
      try {
        const d = await api.domains(props.projectId)
        setSite(d.site.state)
        if (SITE_BUSY.has(d.site.state)) pollSite()
        else if (d.site.state === "live") setNotice(tset("git.deployed", { url: d.site.url ?? "" }))
        else if (d.site.error) setError(d.site.error)
      } catch (e) {
        fail(e)
      }
    }, 2000)
  }
  const load = async () => {
    try {
      const [g, raw] = await withTimeout(
        Promise.all([api.projectGit(props.projectId), api.gitAccounts()]),
        GIT_LOAD_TIMEOUT_MS,
        tset("git.timeout"),
      )
      if (disposed) return
      const a = normalizeGitAccounts(raw).info
      setInfo(g)
      setAccounts(a)
      if (!account() && a.accounts[0]) setAccount(a.accounts[0].id)
    } catch (e) {
      if (!disposed) fail(e)
    }
  }
  void load()

  const run = async (what: () => Promise<ProjectGitInfo>, done?: (g: ProjectGitInfo) => string) => {
    if (busy()) return false
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const g = await what()
      setInfo(g)
      if (done) setNotice(done(g))
      return true
    } catch (e) {
      fail(e)
      void api.projectGit(props.projectId).then(setInfo).catch(() => undefined)
      return false
    } finally {
      setBusy(false)
    }
  }

  const loadRepos = async () => {
    if (!account()) return
    setBusy(true)
    setError("")
    try {
      const r = await api.gitRepos(account())
      setRepos(r.repos)
      if (!repo() && r.repos[0]) chooseRepo(r.repos[0].fullName, r.repos)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  const chooseRepo = (name: string, list = repos()) => {
    setRepo(name)
    const r = list?.find((x) => x.fullName === name)
    if (r?.defaultBranch) setBranch(r.defaultBranch)
  }
  const createRepo = async () => {
    const name = newName().trim()
    if (!name || !account()) return
    setBusy(true)
    setError("")
    try {
      const r = await api.createGitRepo(account(), name, true)
      setRepos([r.repo, ...(repos() ?? [])])
      setRepo(r.repo.fullName)
      setBranch("main")
      setNewName("")
      setNotice(tset("git.created", { repo: r.repo.fullName }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  const bind = () =>
    void run(
      () =>
        api.bindGit(props.projectId, {
          account: account(),
          repo: repo().trim(),
          branch: branch().trim() || "main",
          authorName: authorName().trim() || undefined,
          authorEmail: authorEmail().trim() || undefined,
        }),
      () => tset("git.bound"),
    )
  const shortSha = (s?: string) => (s ? s.slice(0, 10) : "")

  return (
    <Box class="settings-cards">
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert" data-git-error>{error()}</Text>
      </Show>
      <Show when={notice()}>
        <Text class="settings-notice" role="status" data-git-notice>{notice()}</Text>
      </Show>
      <Show when={egress()}>{(n) => <EgressOffer need={n()} />}</Show>
      <Show when={!info() && error()}>
        <Box class="settings-actions">
          <Button class="btn ghost" type="button" data-git-retry onClick={() => void load()}>{t("common.retry")}</Button>
        </Box>
      </Show>
      <Show when={info()} fallback={<Show when={!error()}><Text class="muted">{t("common.loading")}</Text></Show>}>
        {(g) => (
          <>
            <Show when={!g().available}>
              <Box tag="section" class="settings-card">
                <Text class="settings-card-sub" data-git-unavailable>{g().reason || tset("git.unavailable")}</Text>
              </Box>
            </Show>
            <Show when={g().available && !g().binding}>
              <Box tag="section" class="settings-card" aria-labelledby="git-bind-title" data-git-bind>
                <Text tag="h2" id="git-bind-title" class="settings-card-title">{tset("git.bindTitle")}</Text>
                <Show when={(accounts()?.accounts.length ?? 0) > 0} fallback={<Text class="settings-card-sub" data-git-no-accounts>{tset("git.noAccounts")}</Text>}>
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("git.account")}</Text>
                    <Select class="input" value={account()} disabled={busy()} data-git-account-select onChange={(e) => { setAccount(e.currentTarget.value); setRepos(null) }}>
                      <For each={accounts()!.accounts}>{(a) => <SelectOption value={a.id}>{accountTitle(accounts(), a)}</SelectOption>}</For>
                    </Select>
                  </Label>
                  <Box class="settings-actions">
                    <Button class="btn ghost" type="button" disabled={busy() || !account()} data-git-load-repos onClick={() => void loadRepos()}>
                      {tset("git.loadRepos")}
                    </Button>
                  </Box>
                  <Show when={repos()}>
                    {(list) => (
                      <Label class="settings-field">
                        <Text tag="span" class="settings-card-title">{tset("git.repoPick")}</Text>
                        <Select class="input" value={repo()} disabled={busy()} data-git-repo-select onChange={(e) => chooseRepo(e.currentTarget.value)}>
                          <For each={list()}>{(r) => <SelectOption value={r.fullName}>{r.private ? r.fullName : tset("git.publicRepo", { repo: r.fullName })}</SelectOption>}</For>
                        </Select>
                      </Label>
                    )}
                  </Show>
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("git.repo")}</Text>
                    <Input class="input mono" value={repo()} placeholder={tset("git.repoPlaceholder")} spellcheck={false} autocomplete="off" disabled={busy()} data-git-repo onInput={(e) => setRepo(e.currentTarget.value)} />
                  </Label>
                  <Box class="settings-option">
                    <Text class="settings-card-sub">{tset("git.createLead")}</Text>
                    <Input class="input mono" value={newName()} placeholder={tset("git.newNamePlaceholder")} spellcheck={false} autocomplete="off" disabled={busy()} data-git-new-name onInput={(e) => setNewName(e.currentTarget.value)} />
                    <Box class="settings-actions">
                      <Button class="btn ghost" type="button" disabled={busy() || !newName().trim()} data-git-create onClick={() => void createRepo()}>
                        {tset("git.create")}
                      </Button>
                    </Box>
                  </Box>
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("git.branch")}</Text>
                    <Input class="input mono" value={branch()} spellcheck={false} autocomplete="off" disabled={busy()} data-git-branch onInput={(e) => setBranch(e.currentTarget.value)} />
                  </Label>
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("git.authorName")}</Text>
                    <Input class="input" value={authorName()} placeholder={tset("git.authorDefault")} autocomplete="off" disabled={busy()} onInput={(e) => setAuthorName(e.currentTarget.value)} />
                  </Label>
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("git.authorEmail")}</Text>
                    <Input class="input mono" value={authorEmail()} placeholder={tset("git.authorDefault")} autocomplete="off" disabled={busy()} onInput={(e) => setAuthorEmail(e.currentTarget.value)} />
                  </Label>
                  <Text class="settings-card-sub">{tset("git.bindLead")}</Text>
                  <Box class="settings-actions">
                    <Button class="btn" type="button" disabled={busy() || !account() || !plausibleRepo(repo())} data-git-bind-button onClick={bind}>
                      {tset("git.bind")}
                    </Button>
                  </Box>
                </Show>
              </Box>
            </Show>
            <Show when={g().available && g().binding}>
              {(b) => (
                <Box tag="section" class="settings-card" aria-labelledby="git-repo-title" data-git-bound={b().provider}>
                  <Text tag="h2" id="git-repo-title" class="settings-card-title">{tset("git.repoTitle")}</Text>
                  <Show when={b().webUrl} fallback={<Text class="settings-card-sub mono">{b().repo}</Text>}>
                    <Link class="link mono" href={b().webUrl!} target="_blank" rel="noopener noreferrer" data-git-repo-link>{b().repo}</Link>
                  </Show>
                  <Text class="settings-card-sub">{tset("git.boundTo", { branch: b().branch, account: b().accountLogin || b().account })}</Text>
                  <Show when={g().status?.lastCommit}>
                    {(c) => <Text class="settings-card-sub mono" data-git-last-commit>{`${shortSha(c().sha)}  ${c().subject}  (${c().author}, ${c().date})`}</Text>}
                  </Show>
                  <Show when={g().busy}>
                    <Text class="settings-card-sub" data-git-busy>{tset("git.busy", { action: g().busy! })}</Text>
                  </Show>
                  <Show when={g().status?.foreign}>
                    <Text class="form-error" role="alert" data-git-foreign>{tset("git.foreign")}</Text>
                  </Show>
                  <Show when={!g().status?.foreign && g().status?.remoteChanged}>
                    <Text class="settings-card-sub" data-git-remote-changed>{tset("git.remoteChanged")}</Text>
                  </Show>
                  <Show when={g().status?.localChanged}>
                    <Text class="settings-card-sub" data-git-local-changed>{tset("git.localChanged")}</Text>
                  </Show>
                  <Show when={g().status && !g().status!.localChanged && !g().status!.remoteChanged && !g().status!.error}>
                    <Text class="settings-card-sub" data-git-in-sync>{tset("git.inSync")}</Text>
                  </Show>
                  <Show when={g().status?.error}>
                    <Text class="form-error" role="alert">{g().status!.error}</Text>
                  </Show>
                  <Show when={b().lastError}>
                    <Text class="form-error" role="alert" data-git-last-error>{tset("git.lastError", { action: b().lastAction ?? "", error: b().lastError! })}</Text>
                  </Show>
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("git.message")}</Text>
                    <Input class="input" value={message()} placeholder={tset("git.messagePlaceholder")} autocomplete="off" disabled={busy()} data-git-message onInput={(e) => setMessage(e.currentTarget.value)} />
                  </Label>
                  <Box class="settings-actions">
                    <Button
                      class="btn"
                      type="button"
                      disabled={busy() || !!g().busy}
                      data-git-push
                      onClick={() =>
                        void run(
                          () => api.gitPush(props.projectId, message().trim()),
                          (r) => (r.push?.noChange ? tset("git.nothingToPush") : tset("git.pushed", { sha: shortSha(r.push?.sha), n: String(r.push?.excluded?.length ?? 0) })),
                        ).then((ok) => ok && setMessage(""))
                      }
                    >
                      {tset("git.push")}
                    </Button>
                    <Button
                      class="btn ghost"
                      type="button"
                      disabled={busy() || !!g().busy}
                      data-git-pull
                      onClick={() => void run(() => api.gitPull(props.projectId), (r) => (r.pull?.upToDate ? tset("git.upToDate") : tset("git.pulled", { n: String(r.pull?.files ?? 0) })))}
                    >
                      {tset("git.pull")}
                    </Button>
                    <Button
                      class="btn ghost"
                      type="button"
                      disabled={busy() || !!g().busy || SITE_BUSY.has(site() as SiteState)}
                      data-git-deploy
                      onClick={() =>
                        void run(() => api.gitDeploy(props.projectId), () => tset("git.deploying")).then((ok) => {
                          if (ok) {
                            setSite("building")
                            pollSite()
                          }
                        })
                      }
                    >
                      {tset("git.deploy")}
                    </Button>
                    <Button class="btn ghost" type="button" disabled={busy() || !!g().busy} data-git-unbind onClick={() => void run(() => api.unbindGit(props.projectId), () => tset("git.unbound"))}>
                      {tset("git.unbind")}
                    </Button>
                  </Box>
                  <Text class="settings-card-sub">{tset("git.syncLead")}</Text>
                </Box>
              )}
            </Show>
          </>
        )}
      </Show>
    </Box>
  )
}
