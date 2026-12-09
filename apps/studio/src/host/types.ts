/**
 * Data shapes the host seam returns (docs/adr/0002). Contract types (events, capabilities, models) come from
 * @buildy/agent-contract; these are the JSON bodies of the seam routes.
 */
import type {
  PromptOutcome as ContractPromptOutcome,
  QueuedFollowUp,
} from "@buildy/agent-contract"

export type User = { id: string; email: string; displayName: string }

export type UserCredential = {
  runtime: string
  providerId: string
  hint: string
  masked: string
  createdAt: string
  updatedAt: string
}
export type CursorAccount = {
  firstName: string | null
  lastName: string | null
  displayName: string | null
  email: string | null
  apiKeyName: string | null
}

export type Template = {
  id: string
  name: string
  stack: string
  description: string
  enabled: boolean
}
export type Project = {
  id: string
  name: string
  status: string
  preview_url: string | null
  template_id: string
  /** The app keeps its own frame and cookie policy (a Cargo app): its preview opens in a window of its own. Absent on older hosts. */
  public_origin?: boolean
  created_at: string
  updated_at: string
}

/** Nested workspace tree node from GET /projects/:id/files. */
export type WorkspaceTreeNode = {
  name: string
  path: string
  type: "file" | "dir"
  children?: WorkspaceTreeNode[]
}
/** Answer of the editor file operations (POST /projects/:id/fs/*). */
export type WorkspaceFileOpResult = {
  ok: boolean
  path: string
  type: "file" | "dir"
  /** rename and copy: the source path. */
  from?: string
}
export type AgentSession = {
  id: string
  projectId: string
  userId: string
  runtime: string
  status: "queued" | "running" | "idle" | "error"
  title?: string | null
  lastMessageAt?: string | null
  createdAt: string
  updatedAt: string
}

/** Gateway prompt response: contract outcome + runId (+ optional running). */
export type PromptOutcome = Omit<ContractPromptOutcome, "status"> & {
  status: "idle" | "error" | "running"
  /** agent_runs row id for this prompt (feedback target). */
  runId?: string
}

/** `GET .../queue`: the follow-ups waiting in a chat; `held` = they will not be sent by themselves. */
export type FollowUpQueue = { items: QueuedFollowUp[]; held: boolean }

export type RunFeedbackInput = {
  rating: "up" | "down"
  tags?: string[]
  comment?: string
}

/** One server-transcript row (source of truth for chat history, E1). */
export type AgentTranscriptMessage = {
  id: string
  sessionId: string
  runId: string | null
  role: "user" | "assistant"
  content: string
  /** Monotonic per-session sequence (chat history P1). */
  seq?: number
  createdAt: string
  /** Set when this user already rated the run — latch UI after reload. */
  feedback?: "up" | "down"
  /** The message waited in the follow-up queue while the agent worked (vibechat-desktop ADR 0010). */
  followUp?: boolean
}

/** The build the host tracks per project (GET /projects/:id/status `build`; vibechat-desktop ADR 0009). Every field after `log` is absent on a host before 0.2.22. */
export type PreviewBuild = {
  state: "building" | "ready" | "failed" | string
  step?: string
  /** Crates compiled so far while it builds. */
  compiled?: number
  /** The end of the build log after a failure (secrets masked by the host). */
  log?: string
  /** The last build: idle (nothing built yet), building, ready or failed. */
  phase?: "idle" | "building" | "ready" | "failed" | string
  buildId?: number
  /** The git commit (12 hex) the last build started from. */
  sourceRevision?: string
  /** False while a change on disk is not in the last build yet. */
  upToDate?: boolean
  /** RFC 3339, UTC. */
  buildStartedAt?: string
  buildFinishedAt?: string
  /** The trimmed compiler error of a failed build (secrets masked). */
  error?: string
  /** The build the running site came from (a failed rebuild leaves it running). */
  lastGood?: { buildId: number; finishedAt?: string }
}

/** What a ZIP import is doing while its request is open (GET /projects/:id/status `setup`). */
export type SetupProgress = {
  phase: "toolchain" | "fetch" | "build" | string
  line?: string
  compiled?: number
  elapsedSeconds?: number
}

/** GET /projects/:id/status. The last three fields are absent on a host before 0.2.20. */
export type PreviewStatusInfo = {
  status: string
  previewUrl: string | null
  ready?: boolean
  error?: string
  publicOrigin?: boolean
  build?: PreviewBuild
  setup?: SetupProgress
  /** Present when the project's preview has a database the host can reset (vibechat-desktop ADR 0010); absent before 0.2.22. */
  data?: PreviewDataSummary
}

/** The last reset or restore of the preview data. */
export type PreviewDataLast = { action: "reset" | "restore" | string; at: string; backupId?: string; restoredFrom?: string }

/** The `data` object of GET /projects/:id/status. */
export type PreviewDataSummary = {
  supported: boolean
  /** pocketbase (Go starter) | sqlite (Rust starter). */
  kind?: "pocketbase" | "sqlite" | string
  backups?: number
  last?: PreviewDataLast
}

export type PreviewDataBackup = { id: string; createdAt: string; reason: "reset" | "before-restore" | string; files: number; bytes: number }

/** GET /projects/:id/preview-data. */
export type PreviewDataInfo = {
  supported: boolean
  kind?: string
  seed?: string
  hasData?: boolean
  bytes?: number
  /** The data is over the backup limit: a reset is refused (413), nothing changes. */
  tooLarge?: boolean
  keep?: number
  /** Newest first. */
  backups?: PreviewDataBackup[]
  last?: PreviewDataLast
}

/** POST /projects/:id/preview-data/reset and /restore. */
export type PreviewDataResult = {
  ok: boolean
  action: "reset" | "restore" | string
  /** The backup made first (null when there was no data). */
  backup: PreviewDataBackup | null
  removed: number
  restoredFrom?: string
  restarted: boolean
  restartError?: string
  status?: string
  previewUrl?: string
  build?: PreviewBuild
}

/** Network & tools of a project (GET/PUT /projects/:id/network, the host's ADR 0015). */
export type NetworkMode = "closed" | "allowlist" | "open"

export type NetworkTools = {
  /** `ui8kit add <items>` from the project's registry. */
  ui8kit: boolean
  /** `bun add` of the packages on `packages`. */
  bunAdd: boolean
  /** `@fontsource` families on `fonts`. */
  fonts: boolean
}

export type NetworkPolicy = {
  mode: NetworkMode
  /** Hosts the agent's shell may reach in `allowlist` mode (`registry.npmjs.org`, `*.example.com`). */
  hosts: string[]
  /** Packages `bun add` may install: exact names, `@scope/*` or `*`. */
  packages: string[]
  /** @fontsource families (`ibm-plex-sans`), `*` = any. */
  fonts: string[]
  tools: NetworkTools
}

export type NetworkRuntime = {
  runtime: string
  label: string
  /** false: this runtime cannot filter by host, `allowlist` stays closed for it. */
  perHostFilter: boolean
}

export type NetworkSettings = {
  policy: NetworkPolicy
  defaults: NetworkPolicy
  runtimes: NetworkRuntime[]
  /** The ui8kit CLI the host runs (`ui8kit@3.7.3`). */
  ui8kitCli: string
  limits: { hosts: number; packages: number; fonts: number }
}

/** Managed mode of a project (GET /projects/:id/managed, the host's ADR 0017; server only). */
export type ManagedState = "off" | "switching" | "on" | "failed"

export type ManagedCheck = {
  /** `cluster`, `starter`, `data` or `idle`. */
  id: string
  ok: boolean
  message?: string
}

/** Site mode and admin panel of a project (the host's ADR 0024). */
export type AdminPanelInfo = {
  /** From `mode` in the template's buildy.template.json at import; a headless site ships without its `/admin`. */
  mode: "full" | "headless"
  /** The preset a headless site builds (corporate, blog or shop). */
  preset?: string
  /** The panel answers `/admin` (false for a headless site or a full one with the panel off). */
  adminEnabled: boolean
  /** A full build on a Laravel starter: the panel can be turned off and on at run time (no rebuild). */
  canToggle: boolean
  note?: string
  /** After a change: which running processes restarted with the new setting. */
  restarted?: { preview?: boolean; live?: boolean; previewError?: string; liveError?: string }
}

export type ManagedStatus = {
  /** false: this host has no PostgreSQL cluster (the desktop app): the feature is hidden. */
  available: boolean
  state: ManagedState
  checks?: ManagedCheck[]
  canSwitch?: boolean
  canRollback?: boolean
  /** BCP 47 locale of the contract API (`en` by default). */
  locale?: string
  /** The running or last step: backup, provision, migrate, copy, verify, cutover, smoke, done, rollback. */
  step?: string
  error?: string
  /** The project's own database and role (`p_<id>`); its URL never leaves the host. */
  database?: string
  backupId?: string
  tables?: { name: string; rows: number }[]
  rows?: number
  startedAt?: string
  switchedAt?: string
  /** The preview origin serving `apiPath` while managed. */
  origin?: string
  apiPath: string
  cluster?: { version: string }
  /** The site mode (ADR 0024 of the host): full or headless (no embedded /admin). */
  mode?: "full" | "headless"
  preset?: string
  adminEnabled?: boolean
}

/** A DNS record the owner adds at their DNS provider for a custom domain (`name` is the full name). */
export type DomainRecord = { type: "A" | "CNAME" | "TXT"; name: string; value: string; purpose: "route" | "verify" | "www" }

export type DomainStatus = "pending" | "verified" | "error"

/** The project's custom domain (the host's ADR 0020). */
export type ProjectDomain = {
  host: string
  /** An apex (example.com): routed by A records; `www` redirects to it. */
  apex: boolean
  www?: string
  status: DomainStatus
  error?: string
  /** The domain shares its registrable domain with the Studio (allowed, but weaker isolation). */
  sameSiteWithStudio?: boolean
  checkedAt?: string
  verifiedAt?: string
  records: DomainRecord[]
}

export type SiteState = "off" | "building" | "starting" | "live" | "failed"

/** `GET /projects/:id/domains`: the custom domain and the published (production) site. */
export type DomainsInfo = {
  /** false: this host serves no custom domains (the desktop app): the section is hidden. */
  available: boolean
  reason?: string
  /** The CNAME target (e.g. sites.buildy.tw) and its IPv4 addresses (the apex A records). */
  target: string
  addresses: string[]
  tier: string
  domain: ProjectDomain | null
  site: { state: SiteState; step?: string; error?: string; url?: string; publishedAt?: string }
  canPublish: boolean
  publishBlocked?: string
}

/** A site API token as the host lists it (no secret, no hash; managed mode phase 2). */
export type ManagedToken = {
  id: string
  name: string
  /** `bty_<10 chars>`: enough to recognise a secret, never enough to use it. */
  prefix: string
  scopes: string[]
  expires_at: string
  revoked_at?: string
  last_used_at?: string
  created_at: string
}

/** Where an outside agent connects (the preview origin while the project is managed). */
export type ManagedConnect = {
  origin?: string
  /** The origin is the public preview name (https://<id>.<suffix>), reachable from anywhere while the site runs. */
  public?: boolean
  /** The tunnel origin, when the public one is shown. */
  tunnelOrigin?: string
  /** The site (the preview) runs now: the endpoints answer only then. */
  running?: boolean
  api?: string
  openapi?: string
  mcp?: string
  /** This machine only: http://127.0.0.1:<port>/p/<id>/mcp, for MCP clients where *.localhost does not resolve (Windows). */
  mcpLoopback?: string
  apiLoopback?: string
  apiPath: string
  openapiPath: string
  mcpPath: string
}

/** A token preset of the shared MCP contract (buildytech/mcp): its scopes and the tools they grant. */
export type ManagedPreset = { id: string; title: string; description: string; scopes: string[]; default?: boolean; tools: string[] }

export type ManagedTokens = { data: ManagedToken[]; scopes: string[]; presets?: ManagedPreset[]; connect: ManagedConnect }

/** A new token: the secret is in this answer only. */
export type ManagedIssuedToken = { token: string; record: ManagedToken; connect: ManagedConnect }

export type ManagedRollback = {
  state: ManagedState
  restoredFrom: string
  status?: string
  previewUrl?: string
  restartError?: string
}

/** A field of a kind in the site's manifest; namespace "metadata" is a metadata key ({key: {value}}). */
export type ContentKindField = { id: string; label?: string; type: string; required?: boolean; namespace?: string }

/** The site's manifest (GET managed/manifest): the kinds it has and their fields. */
export type ContentManifest = {
  name?: string
  resources: { record: { id: string; label?: string; fields?: ContentKindField[] }; taxonomies?: string[] }[]
}

/** A Codex list (`/api/v1`): one page. */
export type ContentList<T> = { data: T[]; page: number; per_page: number; total: number }

/** A Codex entry (schema.buildy.tw/entry.schema.json), the fields the editor uses. */
export type ContentEntry = {
  id: string
  kind: string
  title: string
  slug: string
  status: "draft" | "published" | "archived" | "scheduled" | "trashed"
  locale?: string
  content?: string
  format?: string
  excerpt?: string
  metadata?: Record<string, { value?: unknown } | undefined>
  version: number
  created_at?: string
  updated_at?: string
  published_at?: string | null
}

/** Fields a save may send (the others stay). */
export type ContentEntryPatch = {
  kind?: string
  title?: string
  slug?: string
  status?: string
  content?: string
  excerpt?: string
  metadata?: Record<string, { value: unknown }>
  version?: number
}

/** One revision: a snapshot per save, from any source (reason "updated via mcp", "created via studio", ...). */
export type ContentRevision = {
  id: string
  entry_id: string
  version: number
  author_id?: string
  reason?: string
  created_at: string
  snapshot: ContentEntry
}

export type ContentMedia = { id: string; url: string; mime: string; size: number; alt?: string; markdown: string }

/** An article as the built-in agent edits it (a file in its chat's work folder). */
export type ContentDraft = { title: string; excerpt: string; cover: string; content: string }

/** The site graph (GET managed/graph, managed mode phase 5). */
export type ContentGraphNode = {
  id: string
  type: "route" | "type" | "entry" | "term"
  label: string
  kind?: string
  url?: string
  status?: string
  title?: string
  excerpt?: string
  cover?: string
  updated_at?: string
  entry_id?: string
}
export type ContentGraphEdge = { source: string; target: string; kind: "parent" | "type" | "menu" | "category" | "tag" | "link" | string }
export type ContentGraph = { nodes: ContentGraphNode[]; edges: ContentGraphEdge[]; stats?: Record<string, number> }

/** A dump of a managed project's database (phase 7). */
export type ManagedBackup = {
  id: string
  reason: string
  createdAt: string
  bytes: number
  rows: number
  tables: number
  media: number
  migrations: number
  lastMigration?: string
}
export type ManagedDataResult = {
  ok: boolean
  action: "restore" | "reset"
  backup: ManagedBackup
  restoredFrom?: string
  rows?: number
  removed?: number
  restarted?: boolean
  restartError?: string
}

/** A git provider the host knows (ADR 0021 of the host). */
export type GitProvider = { id: "github" | "gitverse" | "gitlab"; label: string; baseUrl?: boolean; tokenUrl: string; tokenHelp: string }

/** A saved git account: the token is never sent back (`token` is a masked hint such as "....abcd"). */
export type GitAccount = {
  id: string
  provider: GitProvider["id"]
  baseUrl?: string
  login: string
  name: string
  scopes: string[]
  expiresAt?: string
  note?: string
  token: string
  createdAt: string
  checkedAt: string
  checkError?: string
}

export type GitAccountsInfo = {
  available: boolean
  reason?: string
  providers: GitProvider[]
  accounts: GitAccount[]
  account?: GitAccount
}

export type GitRepo = {
  fullName: string
  cloneUrl: string
  webUrl?: string
  defaultBranch?: string
  private: boolean
  owner?: string
  canPush?: boolean
}

export type GitBinding = {
  account: string
  accountLogin?: string
  provider: GitProvider["id"]
  repo: string
  url: string
  webUrl?: string
  branch: string
  authorName: string
  authorEmail: string
  boundAt: string
  lastAction?: "push" | "pull" | "deploy"
  lastAt?: string
  lastError?: string
}

export type GitCommit = { sha: string; subject: string; author: string; date: string }

export type ProjectGitInfo = {
  available: boolean
  reason?: string
  busy?: "push" | "pull" | "deploy"
  binding: GitBinding | null
  status?: {
    synced: string
    lastCommit?: GitCommit
    localChanged?: boolean
    remoteTip?: string
    remoteExists?: boolean
    remoteChanged?: boolean
    foreign?: boolean
    error?: string
  }
  push?: { sha: string; noChange: boolean; excluded: string[] | null }
  pull?: { sha: string; upToDate: boolean; files: number; skipped: string[] | null }
  site?: DomainsInfo["site"]
}

/** Site variables (the host's ADR 0022): a [[NAME]] macro of the project with its uses and its value. */
export type SiteVariableType = "text" | "multiline" | "email" | "phone" | "url" | "date"
export type SiteVariableGroup = "contacts" | "legal" | "requisites" | "seo" | "other"
export type SiteVariable = {
  name: string
  type: SiteVariableType
  group: SiteVariableGroup
  status: "empty" | "filled" | "applied" | "unused"
  value: string
  source?: string
  needs?: string
  count: number
  /** `path:line` or `db:<entry id>/<field>:line`. */
  places: string[]
  appliedCount?: number
  appliedPlaces?: string[]
  default?: string
}
export type SiteVariablesApply = {
  commit?: string
  files: string[]
  records: string[]
  filled: number
  reapplied: number
  conflicts: { name: string; place: string; reason: string }[]
  error?: string
}
export type SiteVariablesInfo = {
  file: string
  exists: boolean
  managed: boolean
  siteRunning: boolean
  dbError?: string
  types: SiteVariableType[]
  groups: SiteVariableGroup[]
  remaining: number
  variables: SiteVariable[]
  entries: Record<string, { kind: string; slug: string; title: string }>
  apply?: SiteVariablesApply
}
export type SiteVariableInput = { value?: string; source?: string; type?: SiteVariableType | ""; group?: SiteVariableGroup | "" }
