import {
  type AgentCapabilities,
  type AgentSettings,
  type AgentSettingsPatch,
  type DesktopConnectInput,
  type DesktopArchive,
  type DesktopArchiveInput,
  type DesktopAdminKey,
  type DesktopAdminKeyExport,
  type DesktopUpdate,
  type DesktopCapabilities,
  type DesktopConnection,
  type DesktopServers,
  type DesktopProvision,
  type DesktopProvisionInput,
  type DesktopDomainApply,
  type DesktopDomainInput,
  type DesktopEditionApply,
  type DesktopEditionInfo,
  type DesktopEgressInput,
  type PiProviderSave,
  type PiProvidersState,
  type PiProviderTestInput,
  type PiProviderTestResult,
  type DesktopEgressResult,
  type DesktopEditionInput,
  type HostCapabilities,
  type HostDiagnostics,
  type QueuedFollowUp,
  type ProjectArchiveCheck,
} from "@buildy/agent-contract"
import { ApiError } from "../chat/banner"
import type { ExportableChatBundle } from "../chat/export-trace"
import type {
  AgentSession,
  ContentDraft,
  ContentEntry,
  ContentEntryPatch,
  ContentList,
  ContentGraph,
  ContentManifest,
  ContentMedia,
  ContentRevision,
  AgentTranscriptMessage,
  CursorAccount,
  FollowUpQueue,
  ManagedBackup,
  ManagedDataResult,
  ManagedIssuedToken,
  ManagedRollback,
  ManagedStatus,
  DomainsInfo,
  GitAccountsInfo,
  GitRepo,
  ProjectGitInfo,
  SiteVariableInput,
  SiteVariablesInfo,
  ManagedTokens,
  AdminPanelInfo,
  NetworkPolicy,
  NetworkSettings,
  PreviewDataInfo,
  PreviewDataResult,
  PreviewStatusInfo,
  Project,
  PromptOutcome,
  RunFeedbackInput,
  Template,
  UserCredential,
  WorkspaceFileOpResult,
  WorkspaceTreeNode,
} from "./types"

/**
 * How a HostClient reaches its host. The desktop build uses the same origin (`/runtime/v1`); a cloud build passes
 * its base URL and an auth hook. Tests pass a fake `fetch`.
 */
export type HostTransportConfig = {
  /** Seam root, e.g. `/runtime/v1` or `https://cloud.example/runtime/v1`. No trailing slash. */
  baseUrl: string
  fetch?: typeof fetch
  credentials?: RequestCredentials
  /** Extra headers per request (cloud auth). Never logged. */
  headers?: () => Record<string, string>
}

function queryString(q: Record<string, string>): string {
  const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== ""))
  const s = p.toString()
  return s ? `?${s}` : ""
}

/** The Studio's only door to its host: one method per seam route (docs/adr/0002). */
export class HttpHostClient {
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly credentials: RequestCredentials
  private readonly extraHeaders: () => Record<string, string>

  constructor(config: HostTransportConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "")
    const f = config.fetch ?? globalThis.fetch
    this.fetchImpl = ((input: RequestInfo | URL, init?: RequestInit) => f(input, init)) as typeof fetch
    this.credentials = config.credentials ?? "include"
    this.extraHeaders = config.headers ?? (() => ({}))
  }

  private headersFor(init?: HeadersInit): Headers {
    const headers = new Headers(init)
    for (const [k, v] of Object.entries(this.extraHeaders())) headers.set(k, v)
    return headers
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = this.headersFor(init.headers)
    if (!headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json")
    }
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers,
      credentials: this.credentials,
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      const msg =
        typeof (body as { error?: unknown }).error === "string"
          ? (body as { error: string }).error
          : `HTTP ${res.status}`
      throw new ApiError(res.status, msg, body)
    }
    if (res.status === 204) return undefined as T
    return res.json() as Promise<T>
  }


  /**
   * The desktop app's connection to a VibeChat server (HOST_DESKTOP_ROUTES): answered by the desktop app in both
   * modes; a server or a browser tab gets 404 (the Studio then hides the server settings).
   */
  readonly desktopConnection = () => this.request<DesktopConnection>("/desktop/connection")
  readonly desktopConnect = (input: DesktopConnectInput) =>
    this.request<DesktopConnection>("/desktop/connection", { method: "PUT", body: JSON.stringify(input) })
  readonly desktopDisconnect = (forget = false) =>
    this.request<DesktopConnection>(`/desktop/connection${forget ? "?forget=1" : ""}`, { method: "DELETE" })
  /**
   * Saved servers (desktop app, ADR 0023 in vibechat-desktop). Capabilities in both modes; the list, forgetting another
   * server and the multi-server toggle only on the app's start screen (a server's Studio gets 403).
   */
  readonly desktopCapabilities = () => this.request<DesktopCapabilities>("/desktop/capabilities")
  readonly desktopServers = () => this.request<DesktopServers>("/desktop/servers")
  readonly desktopServerMode = (multiServer: boolean) =>
    this.request<DesktopServers>("/desktop/servers/mode", { method: "PUT", body: JSON.stringify({ multiServer }) })
  readonly desktopForgetServer = (id: string) =>
    this.request<DesktopConnection>(`/desktop/connection?forget=1&id=${encodeURIComponent(id)}`, { method: "DELETE" })
  /** The setup wizard of a new server (local mode only): its progress, and a new run. */
  readonly desktopProvision = () => this.request<DesktopProvision>("/desktop/provision")
  readonly desktopProvisionStart = (input: DesktopProvisionInput) =>
    this.request<DesktopProvision>("/desktop/provision", { method: "POST", body: JSON.stringify(input) })
  /** Apply edition (BUI-59 in vibechat-desktop): an edition.json's key names, Apply on the saved server, its progress. */
  readonly desktopEditionParse = (edition: string) =>
    this.request<DesktopEditionInfo>("/desktop/edition/parse", { method: "POST", body: JSON.stringify({ edition }) })
  readonly desktopEdition = () => this.request<DesktopEditionApply>("/desktop/edition")
  readonly desktopEditionStart = (input: DesktopEditionInput) =>
    this.request<DesktopEditionApply>("/desktop/edition", { method: "POST", body: JSON.stringify(input) })
  /** Domain and HTTPS (ADR 0028 in vibechat-desktop): put the owner's names on the saved server, and its progress. */
  readonly desktopDomain = () => this.request<DesktopDomainApply>("/desktop/domain")
  readonly desktopDomainStart = (input: DesktopDomainInput) =>
    this.request<DesktopDomainApply>("/desktop/domain", { method: "POST", body: JSON.stringify(input) })
  /**
   * Egress allow (desktop app only, ADR 0026 in vibechat-desktop): whether the app can add hosts to the container's
   * egress allowlist on the host, and adding them (the app asks the OS to confirm first). 404 outside the app.
   */
  readonly desktopEgress = () => this.request<DesktopEgressResult>("/desktop/egress")
  readonly desktopEgressAllow = (input: DesktopEgressInput) =>
    this.request<DesktopEgressResult>("/desktop/egress", { method: "POST", body: JSON.stringify(input) })
  /** The server's Studio in the desktop app: the app's Save dialog, then the project's ZIP written there (404 elsewhere). */
  readonly desktopSaveArchive = (input: DesktopArchiveInput) =>
    this.request<DesktopArchive>("/desktop/archive", { method: "POST", body: JSON.stringify(input) })

  /**
   * The server's admin key (desktop app only, ADR 0006 in vibechat-desktop): its state for the saved server, a new
   * one for a server set up before 0.2.18 (connected), a root sign-in check, and the export (the app asks the OS,
   * then its Save dialog; the private key never reaches the webview).
   */
  readonly desktopAdminKey = () => this.request<DesktopAdminKey>("/desktop/admin-key")
  readonly desktopAdminKeyCreate = () => this.request<DesktopAdminKey>("/desktop/admin-key", { method: "POST", body: "{}" })
  readonly desktopAdminKeyCheck = () => this.request<DesktopAdminKey>("/desktop/admin-key/check", { method: "POST", body: "{}" })
  readonly desktopAdminKeyExport = () =>
    this.request<DesktopAdminKeyExport>("/desktop/admin-key/export", { method: "POST", body: "{}" })
  /** The server's diagnostics report saved by the desktop app (its Save dialog); 404 elsewhere (the browser downloads it). */
  readonly desktopSaveReport = () => this.request<DesktopArchive>("/desktop/report", { method: "POST", body: "{}" })
  /** On-demand official server update (desktop app; 404 elsewhere). POST starts it; GET is the status. */
  readonly desktopUpdateStatus = () => this.request<DesktopUpdate>("/desktop/update")
  readonly desktopUpdateNow = () => this.request<DesktopUpdate>("/desktop/update", { method: "POST", body: "{}" })

  /** Server diagnostics without SSH: the log tail, the doctor, and the report bundle (a download, not JSON). */
  readonly hostDiagnosticsLogs = (lines = 300) => this.request<HostDiagnostics>(`/host/diagnostics/logs?lines=${lines}`)
  readonly hostDiagnosticsDoctor = () => this.request<HostDiagnostics>("/host/diagnostics/doctor")
  readonly hostDiagnosticsReportUrl = () => `${this.baseUrl}/host/diagnostics/report`

  /** The project's ZIP (a download, not JSON): for the browser; `projectArchiveCheck` asks first. */
  readonly projectArchiveUrl = (id: string) => `${this.baseUrl}/projects/${encodeURIComponent(id)}/archive.zip`
  readonly projectArchiveCheck = (id: string) =>
    this.request<ProjectArchiveCheck>(`/projects/${encodeURIComponent(id)}/archive.zip?check=1`)

  /** Import a Svelte or React ZIP into an empty project (multipart field `zip`). */
  readonly importProjectZip = async (projectId: string, file: File) => {
    const body = new FormData()
    body.append("zip", file)
    const res = await this.fetchImpl(
      `${this.baseUrl}/projects/${encodeURIComponent(projectId)}/import.zip`,
      { method: "POST", body, headers: this.headersFor(), credentials: this.credentials },
    )
    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      const msg =
        typeof (json as { error?: unknown }).error === "string"
          ? (json as { error: string }).error
          : `HTTP ${res.status}`
      throw new ApiError(res.status, msg)
    }
    return res.json() as Promise<{
      ok: boolean
      framework: "svelte" | "react"
      files: number
      project: { id: string; name: string; template_id: string }
      verify: { ok: boolean; log?: string; error?: string }
    }>
  }

  /** Desktop host capabilities (docs/adr/0002); UI branches on these, never on host name. */
  readonly hostCapabilities = () => this.request<HostCapabilities>("/host/capabilities")
  readonly cursorAccount = () =>
    this.request<{ account: CursorAccount }>("/me/cursor")
  readonly listMyCredentials = () =>
    this.request<{ credentials: UserCredential[] }>("/me/credentials")
  readonly putMyCredential = (runtime: string, providerId: string, key: string) =>
    this.request<{ credential: UserCredential }>(
      `/me/credentials/${encodeURIComponent(runtime)}/${encodeURIComponent(providerId)}`,
      { method: "PUT", body: JSON.stringify({ key }) },
    )
  readonly deleteMyCredential = (runtime: string, providerId: string) =>
    this.request<void>(
      `/me/credentials/${encodeURIComponent(runtime)}/${encodeURIComponent(providerId)}`,
      { method: "DELETE" },
    )
  readonly agentSettings = () => this.request<AgentSettings>("/me/agents")
  readonly putAgentSettings = (patch: AgentSettingsPatch) =>
    this.request<AgentSettings>("/me/agents", { method: "PUT", body: JSON.stringify(patch) })
  /** Settings > Agents > Pi > Providers (vibechat-desktop ADR 0027). A key is sent once and never answered. */
  readonly piProviders = () => this.request<PiProvidersState>("/me/agents/pi/providers")
  readonly testPiProvider = (input: PiProviderTestInput) =>
    this.request<PiProviderTestResult>("/me/agents/pi/providers/test", { method: "POST", body: JSON.stringify(input) })
  readonly savePiProvider = (id: string, input: PiProviderSave) =>
    this.request<PiProvidersState>(`/me/agents/pi/providers/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    })
  readonly removePiProvider = (id: string) =>
    this.request<PiProvidersState>(`/me/agents/pi/providers/${encodeURIComponent(id)}`, { method: "DELETE" })
  readonly setPiDefault = (provider: string, model: string) =>
    this.request<PiProvidersState>("/me/agents/pi/default", { method: "PUT", body: JSON.stringify({ provider, model }) })
  readonly applyPiProviders = () => this.request<{ restarting: boolean }>("/me/agents/pi/apply", { method: "POST" })
  readonly listTemplates = () => this.request<{ templates: Template[] }>("/templates")
  readonly listProjects = () => this.request<{ projects: Project[] }>("/projects")
  readonly createProject = (
    name: string,
    templateId?: string,
    agentRuntime?: "cursor-sdk",
  ) =>
    this.request<{ project: Project }>("/projects", {
      method: "POST",
      body: JSON.stringify({
        name,
        templateId,
        ...(agentRuntime ? { agentRuntime } : {}),
      }),
    })
  readonly cloneProject = (id: string, name?: string) =>
    this.request<{ project: Project }>(`/projects/${id}/clone`, {
      method: "POST",
      body: JSON.stringify(name ? { name } : {}),
    })
  readonly deleteProject = (id: string, confirmName: string) =>
    this.request<{ ok: boolean }>(`/projects/${id}/delete`, {
      method: "POST",
      body: JSON.stringify({ confirmName }),
    })
  readonly ensure = (id: string) =>
    this.request<{ status: string; previewUrl: string; publicOrigin?: boolean }>(`/projects/${id}/ensure`, { method: "POST" })
  readonly stop = (id: string) =>
    this.request<{ status: string }>(`/projects/${id}/stop`, { method: "POST" })
  readonly status = (id: string) =>
    this.request<PreviewStatusInfo>(`/projects/${id}/status`)
  readonly previewGrant = (id: string) =>
    this.request<{ url: string; expiresAt: string }>(
      `/projects/${id}/preview/grant`,
      { method: "POST" },
    )
  /** The preview database of the project: its backups and what it holds (`supported: false` for a template without one). */
  readonly previewData = (id: string) =>
    this.request<PreviewDataInfo>(`/projects/${encodeURIComponent(id)}/preview-data`)
  /** Back the data up, wipe it and start the preview again so the starter seeds (destructive: the Studio confirms first). */
  readonly resetPreviewData = (id: string) =>
    this.request<PreviewDataResult>(`/projects/${encodeURIComponent(id)}/preview-data/reset`, { method: "POST", body: "{}" })
  /** Put a backup (default the latest) back; what it replaces is backed up first. */
  readonly restorePreviewData = (id: string, backupId?: string) =>
    this.request<PreviewDataResult>(`/projects/${encodeURIComponent(id)}/preview-data/restore`, {
      method: "POST",
      body: JSON.stringify(backupId ? { backupId } : {}),
    })
  /** Network & tools of the project: the agent shell's network and the host-side install tools (counts from the next run). */
  readonly network = (id: string) => this.request<NetworkSettings>(`/projects/${encodeURIComponent(id)}/network`)
  readonly putNetwork = (id: string, policy: NetworkPolicy) =>
    this.request<NetworkSettings>(`/projects/${encodeURIComponent(id)}/network`, { method: "PUT", body: JSON.stringify(policy) })
  /** Custom domain and publishing (server only, ADR 0020): the production build on the project's own domain. */
  readonly domains = (id: string) => this.request<DomainsInfo>(`/projects/${encodeURIComponent(id)}/domains`)
  readonly setDomain = (id: string, host: string) =>
    this.request<DomainsInfo>(`/projects/${encodeURIComponent(id)}/domains`, { method: "POST", body: JSON.stringify({ host }) })
  readonly verifyDomain = (id: string) =>
    this.request<DomainsInfo>(`/projects/${encodeURIComponent(id)}/domains/verify`, { method: "POST", body: "{}" })
  readonly removeDomain = (id: string) =>
    this.request<DomainsInfo>(`/projects/${encodeURIComponent(id)}/domains/remove`, { method: "POST", body: "{}" })
  readonly publish = (id: string) => this.request<DomainsInfo>(`/projects/${encodeURIComponent(id)}/publish`, { method: "POST", body: "{}" })
  readonly unpublish = (id: string) =>
    this.request<DomainsInfo>(`/projects/${encodeURIComponent(id)}/unpublish`, { method: "POST", body: "{}" })
  /** Git accounts (server only, ADR 0021): personal access tokens checked by the provider; never sent back. */
  readonly gitAccounts = () => this.request<GitAccountsInfo>("/git/accounts")
  readonly addGitAccount = (provider: string, token: string, baseUrl?: string) =>
    this.request<GitAccountsInfo>("/git/accounts", { method: "POST", body: JSON.stringify(baseUrl ? { provider, token, baseUrl } : { provider, token }) })
  readonly checkGitAccount = (account: string) =>
    this.request<GitAccountsInfo>(`/git/accounts/${encodeURIComponent(account)}/check`, { method: "POST", body: "{}" })
  readonly deleteGitAccount = (account: string) =>
    this.request<GitAccountsInfo>(`/git/accounts/${encodeURIComponent(account)}`, { method: "DELETE" })
  readonly gitRepos = (account: string) => this.request<{ repos: GitRepo[] }>(`/git/accounts/${encodeURIComponent(account)}/repos`)
  readonly createGitRepo = (account: string, name: string, priv = true) =>
    this.request<{ repo: GitRepo }>(`/git/accounts/${encodeURIComponent(account)}/repos`, { method: "POST", body: JSON.stringify({ name, private: priv }) })
  /** The project's repository: bind, Push, Pull (fast-forward only) and Deploy from branch (pull, then Publish). */
  readonly projectGit = (id: string) => this.request<ProjectGitInfo>(`/projects/${encodeURIComponent(id)}/git`)
  readonly bindGit = (id: string, b: { account: string; repo: string; branch: string; authorName?: string; authorEmail?: string }) =>
    this.request<ProjectGitInfo>(`/projects/${encodeURIComponent(id)}/git`, { method: "POST", body: JSON.stringify(b) })
  readonly unbindGit = (id: string) => this.request<ProjectGitInfo>(`/projects/${encodeURIComponent(id)}/git`, { method: "DELETE" })
  readonly gitPush = (id: string, message: string) =>
    this.request<ProjectGitInfo>(`/projects/${encodeURIComponent(id)}/git/push`, { method: "POST", body: JSON.stringify({ message }) })
  readonly gitPull = (id: string) => this.request<ProjectGitInfo>(`/projects/${encodeURIComponent(id)}/git/pull`, { method: "POST", body: "{}" })
  readonly gitDeploy = (id: string) => this.request<ProjectGitInfo>(`/projects/${encodeURIComponent(id)}/git/deploy`, { method: "POST", body: "{}" })
  /** Site variables: [[NAME]] macros of the project's files and records, values in macros.json (ADR 0022 of the host). */
  readonly siteVariables = (id: string) => this.request<SiteVariablesInfo>(`/projects/${encodeURIComponent(id)}/variables`)
  readonly saveSiteVariables = (id: string, values: Record<string, SiteVariableInput>) =>
    this.request<SiteVariablesInfo>(`/projects/${encodeURIComponent(id)}/variables`, { method: "PUT", body: JSON.stringify({ values }) })
  readonly applySiteVariables = (id: string, names?: string[]) =>
    this.request<SiteVariablesInfo>(`/projects/${encodeURIComponent(id)}/variables/apply`, { method: "POST", body: JSON.stringify(names ? { names } : {}) })
  /** Site mode and the admin panel switch of a full build (ADR 0024 of the host). */
  readonly adminPanel = (id: string) => this.request<AdminPanelInfo>(`/projects/${encodeURIComponent(id)}/admin-panel`)
  readonly setAdminPanel = (id: string, enabled: boolean) =>
    this.request<AdminPanelInfo>(`/projects/${encodeURIComponent(id)}/admin-panel`, { method: "PUT", body: JSON.stringify({ enabled }) })
  /** Managed mode: the project's own PostgreSQL database and read-only contract API (server only, ADR 0017). */
  readonly managed = (id: string) => this.request<ManagedStatus>(`/projects/${encodeURIComponent(id)}/managed`)
  readonly switchManaged = (id: string, locale?: string) =>
    this.request<{ state: string; locale: string }>(`/projects/${encodeURIComponent(id)}/managed/switch`, {
      method: "POST",
      body: JSON.stringify(locale ? { locale } : {}),
    })
  readonly managedBackups = (id: string) =>
    this.request<{ keep: number; backups: ManagedBackup[] }>(`/projects/${encodeURIComponent(id)}/managed/backups`)
  readonly createManagedBackup = (id: string) =>
    this.request<ManagedBackup>(`/projects/${encodeURIComponent(id)}/managed/backups`, { method: "POST", body: "{}" })
  readonly importManagedBackup = (id: string, file: Blob) =>
    this.request<ManagedBackup>(`/projects/${encodeURIComponent(id)}/managed/backups/import`, {
      method: "POST",
      body: file,
      headers: { "Content-Type": "application/gzip" },
    })
  readonly managedBackupUrl = (id: string, backup: string) =>
    `${this.baseUrl}/projects/${encodeURIComponent(id)}/managed/backups/${encodeURIComponent(backup)}/file`
  readonly restoreManagedBackup = (id: string, backup: string) =>
    this.request<ManagedDataResult>(`/projects/${encodeURIComponent(id)}/managed/backups/${encodeURIComponent(backup)}/restore`, {
      method: "POST",
      body: "{}",
    })
  readonly resetManagedData = (id: string) =>
    this.request<ManagedDataResult>(`/projects/${encodeURIComponent(id)}/managed/reset`, { method: "POST", body: "{}" })
  readonly rollbackManaged = (id: string) =>
    this.request<ManagedRollback>(`/projects/${encodeURIComponent(id)}/managed/rollback`, { method: "POST", body: "{}" })
  /** The site's API tokens (managed projects): list, issue (the secret is answered once), revoke. */
  readonly managedTokens = (id: string) => this.request<ManagedTokens>(`/projects/${encodeURIComponent(id)}/managed/tokens`)
  readonly createManagedToken = (id: string, body: { name: string; scopes: string[]; days: number }) =>
    this.request<ManagedIssuedToken>(`/projects/${encodeURIComponent(id)}/managed/tokens`, { method: "POST", body: JSON.stringify(body) })
  readonly revokeManagedToken = (id: string, tokenId: string) =>
    this.request<void>(`/projects/${encodeURIComponent(id)}/managed/tokens/${encodeURIComponent(tokenId)}`, { method: "DELETE" })
  /**
   * The content editor (managed projects, ADR 0011): the site's own API through the host (the Studio holds no site
   * token). `source: "agent"` marks a save that applies the built-in agent's suggestion.
   */
  readonly contentEntries = (id: string, query: Record<string, string> = {}) =>
    this.request<ContentList<ContentEntry>>(`/projects/${encodeURIComponent(id)}/managed/entries${queryString(query)}`)
  readonly contentEntry = (id: string, entryId: string) =>
    this.request<ContentEntry>(`/projects/${encodeURIComponent(id)}/managed/entries/${encodeURIComponent(entryId)}`)
  readonly createContentEntry = (id: string, entry: ContentEntryPatch) =>
    this.request<ContentEntry>(`/projects/${encodeURIComponent(id)}/managed/entries`, { method: "POST", body: JSON.stringify(entry) })
  readonly saveContentEntry = (id: string, entryId: string, patch: ContentEntryPatch, source: "studio" | "agent" = "studio") =>
    this.request<ContentEntry>(
      `/projects/${encodeURIComponent(id)}/managed/entries/${encodeURIComponent(entryId)}${source === "agent" ? "?source=agent" : ""}`,
      { method: "PUT", body: JSON.stringify(patch) },
    )
  readonly deleteContentEntry = (id: string, entryId: string) =>
    this.request<void>(`/projects/${encodeURIComponent(id)}/managed/entries/${encodeURIComponent(entryId)}`, { method: "DELETE" })
  readonly contentRevisions = (id: string, entryId: string) =>
    this.request<ContentList<ContentRevision>>(
      `/projects/${encodeURIComponent(id)}/managed/entries/${encodeURIComponent(entryId)}/revisions${queryString({ per_page: "100" })}`,
    )
  readonly contentTerms = (id: string, taxonomy = "") =>
    this.request<ContentList<{ id: string; taxonomy: string; name: string; slug: string }>>(
      `/projects/${encodeURIComponent(id)}/managed/terms${queryString(taxonomy ? { taxonomy, per_page: "100" } : { per_page: "100" })}`,
    )
  readonly contentManifest = (id: string) => this.request<ContentManifest>(`/projects/${encodeURIComponent(id)}/managed/manifest`)
  readonly contentGraph = (id: string) => this.request<ContentGraph>(`/projects/${encodeURIComponent(id)}/managed/graph`)
  readonly contentMedia = (id: string, q = "") =>
    this.request<ContentList<ContentMedia>>(`/projects/${encodeURIComponent(id)}/managed/media${queryString(q ? { q, per_page: "100" } : { per_page: "100" })}`)
  readonly uploadContentMedia = (id: string, body: { filename: string; data: string; alt?: string }) =>
    this.request<ContentMedia>(`/projects/${encodeURIComponent(id)}/managed/media`, { method: "POST", body: JSON.stringify(body) })
  /** Where the Studio shows a site image (`/media/<file>` on the site). */
  readonly contentMediaBase = (id: string) => `${this.baseUrl}/projects/${encodeURIComponent(id)}/managed/media/`
  readonly putContentDraft = (id: string, sessionId: string, entryId: string, draft: ContentDraft & { media: { url: string; alt: string }[] }) =>
    this.request<{ path: string }>(
      `/projects/${encodeURIComponent(id)}/managed/drafts/${encodeURIComponent(sessionId)}/${encodeURIComponent(entryId)}`,
      { method: "PUT", body: JSON.stringify(draft) },
    )
  readonly contentDraft = (id: string, sessionId: string, entryId: string) =>
    this.request<ContentDraft>(`/projects/${encodeURIComponent(id)}/managed/drafts/${encodeURIComponent(sessionId)}/${encodeURIComponent(entryId)}`)
  /** Nested workspace tree for Studio Editor. */
  readonly listProjectFiles = (projectId: string) =>
    this.request<{ tree: WorkspaceTreeNode[] }>(
      `/projects/${encodeURIComponent(projectId)}/files`,
    )
  readonly readProjectFile = (projectId: string, filePath: string) =>
    this.request<{
      path: string
      content: string
      bytes: number
      encoding: "utf8"
    }>(
      `/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`,
    )
  readonly writeProjectFile = (projectId: string, filePath: string, content: string) =>
    this.request<{ ok: boolean; path: string; bytes: number }>(
      `/projects/${encodeURIComponent(projectId)}/file`,
      {
        method: "PUT",
        body: JSON.stringify({ path: filePath, content }),
      },
    )
  /** Editor file operations; paths are workspace-relative. The host refuses an existing target (409). */
  readonly createProjectEntry = (projectId: string, entryPath: string, type: "file" | "dir") =>
    this.fsOp("create", projectId, { path: entryPath, type })
  readonly renameProjectEntry = (projectId: string, from: string, to: string) =>
    this.fsOp("rename", projectId, { from, to })
  readonly copyProjectEntry = (projectId: string, from: string, to: string) =>
    this.fsOp("copy", projectId, { from, to })
  readonly deleteProjectEntry = (projectId: string, entryPath: string, recursive = false) =>
    this.fsOp("delete", projectId, { path: entryPath, recursive })
  private fsOp(op: "create" | "rename" | "copy" | "delete", projectId: string, body: Record<string, unknown>) {
    return this.request<WorkspaceFileOpResult>(`/projects/${encodeURIComponent(projectId)}/fs/${op}`, {
      method: "POST",
      body: JSON.stringify(body),
    })
  }

  readonly agentCapabilities = (projectId: string) =>
    this.request<AgentCapabilities>(`/projects/${projectId}/agent/capabilities`)
  readonly agentSessions = (projectId: string) =>
    this.request<{ sessions: AgentSession[] }>(`/projects/${projectId}/agent/sessions`)
  readonly createAgentSession = (projectId: string) =>
    this.request<{ session: AgentSession }>(`/projects/${projectId}/agent/sessions`, {
      method: "POST",
    })
  readonly deleteAgentSession = (projectId: string, sessionId: string) =>
    this.request<void>(`/projects/${projectId}/agent/sessions/${sessionId}`, {
      method: "DELETE",
    })
  /**
   * Send a prompt. cursor-sdk waits for the run and returns PromptOutcome (200);
   * async adapters may return 202 with `{ runId }` and stream text via SSE.
   */
  readonly promptAgent = async (
    projectId: string,
    sessionId: string,
    text: string,
    modelId: string,
    modelParams?: Array<{ id: string; value: string }>,
    clientMsgId?: string,
    images?: Array<{ mediaType: string; data: string }>,
  ): Promise<PromptOutcome | void> => {
    const headers = this.headersFor({ "Content-Type": "application/json" })
    const res = await this.fetchImpl(
      `${this.baseUrl}/projects/${projectId}/agent/sessions/${sessionId}/messages`,
      {
        method: "POST",
        headers,
        credentials: this.credentials,
        body: JSON.stringify({
          text,
          modelId,
          ...(modelParams?.length ? { modelParams } : {}),
          ...(clientMsgId ? { clientMsgId } : {}),
          ...(images?.length ? { images } : {}),
        }),
      },
    )
    const body = await res.json().catch(() => ({}))
    if (res.status === 202 || res.status === 204) {
      const runId =
        typeof (body as { runId?: unknown }).runId === "string"
          ? (body as { runId: string }).runId
          : undefined
      const evidence = (body as { evidence?: PromptOutcome["evidence"] }).evidence
      if (runId) {
        return {
          status: "running",
          text: "",
          runId,
          ...(evidence ? { evidence } : {}),
        }
      }
      return
    }
    if (!res.ok) {
      throw new ApiError(
        res.status,
        typeof (body as { error?: unknown }).error === "string"
          ? (body as { error: string }).error
          : `HTTP ${res.status}`,
      )
    }
    return body as PromptOutcome
  }
  /** Server transcript for a session (wins over the localStorage cache). */
  readonly agentTranscript = (projectId: string, sessionId: string, afterSeq?: number) => {
    const q =
      afterSeq !== undefined && afterSeq > 0
        ? `?after=${encodeURIComponent(String(afterSeq))}`
        : ""
    return this.request<{ messages: AgentTranscriptMessage[] }>(
      `/projects/${projectId}/agent/sessions/${sessionId}/messages${q}`,
    )
  }
  /** Portable chat bundle (buildy.chat.v1). Optional `trace` is client-attached. */
  readonly exportAgentSession = (projectId: string, sessionId: string) =>
    this.request<ExportableChatBundle>(
      `/projects/${projectId}/agent/sessions/${sessionId}/export`,
    )
  readonly exportProjectBrief = (projectId: string) =>
    this.request<Record<string, unknown>>(`/projects/${projectId}/brief`)
  readonly importProjectBrief = (projectId: string, brief: unknown) =>
    this.request<{
      ok: boolean
      path: string
      identity: { id: string; name: string; docs?: string; tagline?: string }
      brief: Record<string, unknown>
    }>(`/projects/${projectId}/brief`, {
      method: "PUT",
      body: JSON.stringify(brief),
    })
  /** Vision: screenshot → filled buildy.brief.v1 written to workspace. */
  readonly briefFromImage = async (
    projectId: string,
    file: File,
    opts?: { modelId?: string },
  ) => {
    const body = new FormData()
    body.append("image", file)
    if (opts?.modelId?.trim()) body.append("model", opts.modelId.trim())
    const res = await this.fetchImpl(
      `${this.baseUrl}/projects/${encodeURIComponent(projectId)}/brief/from-image`,
      { method: "POST", body, headers: this.headersFor(), credentials: this.credentials },
    )
    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      const msg =
        typeof (json as { error?: unknown }).error === "string"
          ? (json as { error: string }).error
          : `HTTP ${res.status}`
      throw new ApiError(res.status, msg)
    }
    return res.json() as Promise<{
      ok: boolean
      path: string
      provider: string
      model?: string
      identity: { id: string; name: string; docs?: string; tagline?: string }
      brief: Record<string, unknown>
    }>
  }
  /** Import bundle into a new session (rehydrate; no runtime resume). */
  readonly importAgentSession = (projectId: string, bundle: unknown) =>
    this.request<{
      session: AgentSession
      imported: boolean
      messageCount: number
    }>(`/projects/${projectId}/agent/import`, {
      method: "POST",
      body: JSON.stringify(bundle),
    })
  readonly runFeedback = (
    projectId: string,
    runId: string,
    input: RunFeedbackInput,
  ) =>
    this.request<{ ok: boolean }>(
      `/projects/${projectId}/agent/runs/${runId}/feedback`,
      { method: "POST", body: JSON.stringify(input) },
    )
  /**
   * Follow-ups: messages written while the agent works, sent as the next turn when the run ends cleanly
   * (vibechat-desktop ADR 0010). Only when `agentCapabilities().followUps` is true.
   */
  readonly agentQueue = (projectId: string, sessionId: string) =>
    this.request<FollowUpQueue>(this.queuePath(projectId, sessionId))
  readonly queueFollowUp = (
    projectId: string,
    sessionId: string,
    input: {
      text: string
      modelId: string
      modelParams?: Array<{ id: string; value: string }>
      clientMsgId?: string
    },
  ) =>
    this.request<{ item: QueuedFollowUp }>(this.queuePath(projectId, sessionId), {
      method: "POST",
      body: JSON.stringify(input),
    })
  readonly editFollowUp = (
    projectId: string,
    sessionId: string,
    id: string,
    text: string,
  ) =>
    this.request<{ item: QueuedFollowUp }>(
      `${this.queuePath(projectId, sessionId)}/${encodeURIComponent(id)}`,
      { method: "PUT", body: JSON.stringify({ text }) },
    )
  readonly removeFollowUp = (projectId: string, sessionId: string, id: string) =>
    this.request<void>(
      `${this.queuePath(projectId, sessionId)}/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    )
  /** Send a queued message now: starts the run in an idle chat, or stops the current run and sends it right after. */
  readonly sendFollowUpNow = (projectId: string, sessionId: string, id: string) =>
    this.request<{ ok: boolean }>(
      `${this.queuePath(projectId, sessionId)}/${encodeURIComponent(id)}/send`,
      { method: "POST" },
    )
  private queuePath(projectId: string, sessionId: string) {
    return `/projects/${encodeURIComponent(projectId)}/agent/sessions/${encodeURIComponent(sessionId)}/queue`
  }
  readonly abortAgent = (projectId: string, sessionId: string) =>
    this.request<void>(`/projects/${projectId}/agent/sessions/${sessionId}/abort`, {
      method: "POST",
    })
  /**
   * Open a gateway SSE stream via fetch so credentials (HttpOnly cookie) and
   * AbortSignal work cross-origin (EventSource cannot).
   */
  readonly openAgentEvents = async (
    projectId: string,
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<ReadableStream<Uint8Array>> => {
    const res = await this.fetchImpl(
      `${this.baseUrl}/projects/${projectId}/agent/sessions/${sessionId}/events`,
      { headers: this.headersFor(), credentials: this.credentials, signal },
    )
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => ({}))
      throw new ApiError(
        res.status,
        typeof (body as { error?: unknown }).error === "string"
          ? (body as { error: string }).error
          : `HTTP ${res.status}`,
      )
    }
    return res.body
  }
}

/** The interface screens and stores depend on; `HttpHostClient` is its implementation. */
export type HostClient = Pick<HttpHostClient, keyof HttpHostClient>
