/**
 * Desktop host seam (docs/adr/0002) — additive to Agent Contract v1.
 *
 * The Studio (apps/web) talks only to these routes, same-origin. The host is
 * the Go process in buildytech/vibechat-desktop: it owns the Cursor key (OS
 * keychain), project folders and git worktrees, the agent (cursor-sdk-bridge
 * with the SDK sandbox on) and the preview (dev-server child process behind a
 * loopback proxy on its own port with a one-time token).
 *
 * The UI branches only on `HostCapabilities` flags, never on a host name.
 */

import { z } from "zod"

export const HOST_SEAM_VERSION = "1" as const

/**
 * URL prefix of every seam route on the host origin. The desktop host answers
 * it in its asset-server middleware (`/runtime/v1/*`, the buildychat-desktop
 * pattern); everything else is the Studio bundle.
 */
export const HOST_SEAM_PREFIX = "/runtime/v1" as const

export const HostCapabilitiesSchema = z.object({
  /** Seam version the host implements (`HOST_SEAM_VERSION`). */
  seam: z.string().min(1),
  /** Host build version for the About/Settings line (display only). */
  version: z.string().min(1),
  /** Projects are folders on this machine opened by the user. */
  local_folder: z.boolean(),
  /** The host can put a session in its own git worktree. */
  worktrees: z.boolean(),
  /** The host runs a dev server and mints preview grant URLs. */
  preview_local: z.boolean(),
  /**
   * The agent runs inside the Cursor SDK sandbox (writes limited to the
   * project, no network). A host that cannot start the sandbox must report
   * false and refuse agent prompts (fail closed).
   */
  agent_sandbox: z.boolean(),
  /**
   * The agent runs, but without the Cursor SDK sandbox (the desktop host on
   * Windows: cursor-sdk-bridge has no filesystem sandbox on win32). Shell
   * commands then have the user's own access to files and network; the
   * Studio shows a warning. Optional: hosts that predate it omit it.
   */
  agent_unsandboxed: z.boolean().optional(),
  /** New projects can be scaffolded from the template registry. */
  templates: z.boolean(),
})
export type HostCapabilities = z.infer<typeof HostCapabilitiesSchema>

/**
 * Settings > Agents (`GET` and `PUT /me/agents`). The host lists only the agents its edition allows. `status` says why
 * an agent cannot run now: `no_key` (its own key is not saved), `missing_bridge` (cursor-sdk-bridge is not next to the
 * server binary), `sandbox_unavailable`, `provider_key_missing` (no provider key in the server environment) or
 * `unavailable`; `detail` is a log-safe sentence. `credential` is the agent's key slot (state only, never the key).
 * `models` are the models that can run now (the key's own list for Cursor, the keyed providers for Pi), each with
 * whether the owner hid it from the chat's menu. `PUT` takes any of `enabled`, `default`, `hiddenModels`; an omitted
 * field stays as it is.
 */
export const AgentStatusSchema = z.enum(["ready", "no_key", "missing_bridge", "sandbox_unavailable", "provider_key_missing", "unavailable"])
export type AgentStatus = z.infer<typeof AgentStatusSchema>

export const AgentEntrySchema = z.object({
  runtime: z.string().min(1),
  label: z.string().min(1),
  enabled: z.boolean(),
  status: AgentStatusSchema,
  detail: z.string(),
  modelSource: z.enum(["runtime", "own-keys"]),
  credential: z
    .object({
      providerId: z.string().min(1),
      label: z.string().min(1),
      saved: z.boolean(),
      masked: z.string().optional(),
      hint: z.string().optional(),
    })
    .optional(),
  models: z.array(z.object({ id: z.string().min(1), label: z.string(), provider: z.string(), hidden: z.boolean() })),
})
export type AgentEntry = z.infer<typeof AgentEntrySchema>

export const AgentSettingsSchema = z.object({
  default: z.string().min(1),
  agents: z.array(AgentEntrySchema),
  hiddenModels: z.array(z.string()),
})
export type AgentSettings = z.infer<typeof AgentSettingsSchema>

export const AgentSettingsPatchSchema = z.object({
  enabled: z.array(z.string()).optional(),
  default: z.string().optional(),
  hiddenModels: z.array(z.string()).optional(),
})
export type AgentSettingsPatch = z.infer<typeof AgentSettingsPatchSchema>

/**
 * Settings > Agents > Pi > Providers (vibechat-desktop ADR 0027): the Pi contour's providers after install.
 * `GET /me/agents/pi/providers` answers the providers (a key is `keySet` only, never the key), the default, the presets
 * and the contour's policy: a preset whose zone the contour does not take has `allowed: false` and a `reason`.
 * `PUT /me/agents/pi/providers/:pid` saves one (the key, when sent, goes straight to the server's secret storage),
 * `DELETE` removes one, `PUT /me/agents/pi/default` sets the default provider and model. Changes are saved at once;
 * `pending` says the running server still uses the previous set, and `POST /me/agents/pi/apply` restarts it (no
 * reinstall). `POST /me/agents/pi/providers/test` calls the provider's `GET /models` with the key (GigaChat: OAuth
 * first); `code: "egress_blocked"` with `egress` means the container's egress allowlist refused the hosts (ADR 0026).
 */
export const PiProviderPresetSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  kind: z.string(),
  baseUrl: z.string(),
  jurisdiction: z.string(),
  keyEnv: z.string(),
  allowed: z.boolean(),
  reason: z.string().optional(),
})
export type PiProviderPreset = z.infer<typeof PiProviderPresetSchema>

export const PiProviderModelSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  upstream: z.string(),
  contextWindow: z.number().int().optional(),
  maxTokens: z.number().int().optional(),
})
export type PiProviderModel = z.infer<typeof PiProviderModelSchema>

export const PiProviderSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  kind: z.string(),
  baseUrl: z.string(),
  jurisdiction: z.string().optional(),
  scope: z.string().optional(),
  keyEnv: z.string(),
  keySet: z.boolean(),
  default: z.boolean(),
  models: z.array(PiProviderModelSchema),
  hosts: z.array(z.string()),
  blocked: z.string().optional(),
})
export type PiProvider = z.infer<typeof PiProviderSchema>

export const PiProvidersStateSchema = z.object({
  editable: z.boolean(),
  reason: z.string().optional(),
  policy: z.object({ contour: z.string(), allowed: z.array(z.string()).optional(), reason: z.string().optional() }),
  pending: z.boolean(),
  providers: z.array(PiProviderSchema),
  default: z.object({ provider: z.string(), model: z.string() }),
  presets: z.array(PiProviderPresetSchema),
  scopes: z.array(z.string()),
})
export type PiProvidersState = z.infer<typeof PiProvidersStateSchema>

export const PiProviderModelPickSchema = z.object({
  upstream: z.string().min(1),
  label: z.string().optional(),
  contextWindow: z.number().int().optional(),
  maxTokens: z.number().int().optional(),
})
export type PiProviderModelPick = z.infer<typeof PiProviderModelPickSchema>

/** `PUT /me/agents/pi/providers/:pid` body; `key` omitted keeps the stored key. */
export const PiProviderSaveSchema = z.object({
  preset: z.string().min(1),
  label: z.string().optional(),
  baseUrl: z.string().optional(),
  jurisdiction: z.string().optional(),
  scope: z.string().optional(),
  key: z.string().max(8192).optional(),
  models: z.array(PiProviderModelPickSchema).min(1),
  makeDefault: z.boolean().optional(),
})
export type PiProviderSave = z.infer<typeof PiProviderSaveSchema>

/** `POST /me/agents/pi/providers/test` body; an empty key tests the stored key of `id`. */
export const PiProviderTestInputSchema = z.object({
  id: z.string().optional(),
  preset: z.string().min(1),
  baseUrl: z.string().optional(),
  scope: z.string().optional(),
  key: z.string().max(8192).optional(),
})
export type PiProviderTestInput = z.infer<typeof PiProviderTestInputSchema>

export const PiProviderTestResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  error: z.string().optional(),
  hosts: z.array(z.string()),
  models: z.array(z.object({ id: z.string().min(1), contextWindow: z.number().int().optional() })),
  egress: z.object({ hosts: z.array(z.string()), reason: z.string() }).optional(),
})
export type PiProviderTestResult = z.infer<typeof PiProviderTestResultSchema>

export type HostSeamRoute = {
  method: "GET" | "POST" | "PUT" | "DELETE"
  /** Express-style path; `:id`/`:sid`/`:rid` are path params. */
  path: string
  /** Server-sent events stream (Agent Contract v1 `AgentEvent`). */
  sse?: boolean
}

/**
 * Every route the Studio calls, relative to `HOST_SEAM_PREFIX`. Mirrored to
 * `host-seam.json` (`bun run gen:host-seam`) for the Go host's contract test.
 * The Go host must serve all of them (a route it
 * cannot honour answers 404/501 with `{ error }`, never a blank page).
 */
export const HOST_SEAM_ROUTES: readonly HostSeamRoute[] = [
  { method: "GET", path: "/host/capabilities" },
  { method: "GET", path: "/me/cursor" },
  { method: "GET", path: "/me/credentials" },
  { method: "PUT", path: "/me/credentials/:runtime/:providerId" },
  { method: "DELETE", path: "/me/credentials/:runtime/:providerId" },
  /** Settings > Agents: which agents this edition allows, which are on, the default, and the hidden models (additive). */
  { method: "GET", path: "/me/agents" },
  { method: "PUT", path: "/me/agents" },
  /** Settings > Agents > Pi > Providers (vibechat-desktop ADR 0027; additive: 404 on hosts without the editor). */
  { method: "GET", path: "/me/agents/pi/providers" },
  { method: "POST", path: "/me/agents/pi/providers/test" },
  { method: "PUT", path: "/me/agents/pi/providers/:pid" },
  { method: "DELETE", path: "/me/agents/pi/providers/:pid" },
  { method: "PUT", path: "/me/agents/pi/default" },
  { method: "POST", path: "/me/agents/pi/apply" },
  { method: "GET", path: "/templates" },
  { method: "GET", path: "/projects" },
  { method: "POST", path: "/projects" },
  { method: "POST", path: "/projects/:id/clone" },
  { method: "POST", path: "/projects/:id/delete" },
  { method: "POST", path: "/projects/:id/ensure" },
  { method: "POST", path: "/projects/:id/stop" },
  { method: "GET", path: "/projects/:id/status" },
  { method: "POST", path: "/projects/:id/preview/grant" },
  /**
   * Preview data: the database a starter keeps for its preview (PocketBase `pb_data` for the Go starter, SQLite for the
   * Rust one; gitignored, filled from the starter's seeds only while its tables are empty). A template without one
   * answers `{ supported: false }` (GET) or 409 (POST) and has no `data` object in the status.
   * - `GET preview-data` -> `{ supported, kind, seed, hasData, bytes, keep, backups: [{ id, createdAt, reason, files, bytes }], last? }`
   *   (backups newest first; the host keeps the newest `keep`, 5).
   * - `POST preview-data/reset` `{}`: stop the preview, back the data up (`.vibechat/backups/<id>/`), wipe it, start the
   *   preview again so the starter migrates and seeds; answers `{ ok, action, backup, removed, restarted, restartError?,
   *   status, previewUrl, build? }`. The build state (`GET status` `build`) shows the new start.
   * - `POST preview-data/restore` `{ backupId? }`: the same with a backup (default the latest) copied back instead of a
   *   fresh seed; what it replaces is backed up first (`reason: "before-restore"`).
   * Errors: 404 no such backup, 409 not a project with a preview database / the agent is working / an import is open /
   * another change is running, 413 the data is too large to back up (nothing is changed).
   */
  { method: "GET", path: "/projects/:id/preview-data" },
  { method: "POST", path: "/projects/:id/preview-data/reset" },
  { method: "POST", path: "/projects/:id/preview-data/restore" },
  /**
   * Network & tools of the project (the host's ADR 0015), applied at the start of every agent run (a change made while
   * the agent works counts from its next run):
   * - `mode`: `closed` (default; the agent's shell has no network), `allowlist` (only `hosts`, e.g. `registry.npmjs.org`
   *   or `*.example.com`; a runtime with `perHostFilter: true` — Cursor SDK and Pi — enforces the list; a runtime
   *   without a per-host filter stays closed) or `open`.
   * - Host-side install tools, run by the host outside the sandbox with network, writing into the work folder; the agent
   *   calls them with `sh .vibechat/install.sh ...` in any mode: `tools.ui8kit` (`ui8kit add <items>` from the project's
   *   registry), `tools.bunAdd` (`bun add` of `packages`: exact names, `@scope/*` or `*`), `tools.fonts`
   *   (`@fontsource` families in `fonts`, `*` = any).
   * - `GET network` -> `{ policy, defaults, runtimes: [{ runtime, label, perHostFilter }], ui8kitCli, limits: { hosts,
   *   packages, fonts } }`.
   * - `PUT network` `{ mode, hosts, packages, fonts, tools: { ui8kit, bunAdd, fonts } }` -> the same, with the saved
   *   (normalized: trimmed, lower case, sorted, deduplicated) policy. Errors: 400 invalid value / allowlist without a
   *   host / over a limit, 404 no such project.
   */
  { method: "GET", path: "/projects/:id/network" },
  { method: "PUT", path: "/projects/:id/network" },
  /**
   * Managed mode (the host's ADR 0017, server only): the project moves from its SQLite file to its own PostgreSQL
   * database on the server's cluster (role and database `p_<id>`) and serves the read-only codex API under `apiPath`
   * (`/api/v1`, schema.buildy.tw v0.4.0). The project's database URL stays on the server: never in an answer, the
   * project tree, git or a log.
   * - `GET managed` -> `{ available, state: "off" | "switching" | "on" | "failed", checks: [{ id, ok, message? }],
   *   canSwitch, canRollback, locale, step?, error?, database?, backupId?, tables?, rows?, switchedAt?, apiPath }`.
   *   `available: false` = this host has no cluster (the desktop app, or a server without one): hide the feature.
   * - `POST managed/switch` `{ locale? }` (BCP 47, default `en`) -> 202 and the same; the switch runs on the host (backup
   *   of the SQLite file, provision, migrate, copy, verify row counts, cutover, preview restart) and any failure leaves
   *   the project on SQLite. Poll `GET managed` for `step`.
   * - `POST managed/rollback` `{}` -> the same: the SQLite backup is put back and `p_<id>` is dropped.
   * Errors: 400 invalid locale, 404 no such project, 409 not available / checks fail / a switch is running / the agent is
   * working.
   */
  { method: "GET", path: "/projects/:id/managed" },
  { method: "POST", path: "/projects/:id/managed/switch" },
  { method: "POST", path: "/projects/:id/managed/rollback" },
  /**
   * Managed mode, phase 2: the site's API tokens (hashes in the site's own database; the host stores no secret).
   * - `GET managed/tokens` -> `{ data: [{ id, name, prefix, scopes, expires_at, revoked_at?, last_used_at?, created_at }],
   *   scopes: string[], connect: { origin?, api?, openapi?, mcp?, mcpLoopback?, apiLoopback?, apiPath, openapiPath, mcpPath } }`
   *   (`mcpLoopback`: http://127.0.0.1:<port>/p/<id>/mcp on the machine itself, where *.localhost does not resolve).
   * - `POST managed/tokens` `{ name, scopes, days }` -> 201 `{ token, record, connect }`: the secret is in this answer
   *   only (`Cache-Control: no-store`). Scopes: entries|terms|comments|menus|settings :read|:write, media:write,
   *   graph:read, revisions:read, tokens:write; days 1..365 (default 90).
   * - `DELETE managed/tokens/:token` -> 204, revoked at once.
   * Errors: 400 invalid name, scope or expiry; 409 the project is not managed; 404 no such active token.
   */
  { method: "GET", path: "/projects/:id/managed/tokens" },
  { method: "POST", path: "/projects/:id/managed/tokens" },
  { method: "DELETE", path: "/projects/:id/managed/tokens/:token" },
  /**
   * Managed mode, phase 7: the database's data. Dumps (a gzip tar: manifest, one CSV per table, the site's images; no
   * sessions) kept in the project's `.vibechat/pg-backups`, the newest 5. 409 when the project is not managed; restore
   * and reset also 409 while the agent works. Both dump what they replace first (`backup` in the answer) and restart
   * the preview.
   * - `GET managed/backups` -> `{ keep, backups: [{ id, reason, createdAt, bytes, rows, tables, media, migrations }] }`.
   * - `POST managed/backups` -> 201 one of them (a dump now). `POST managed/backups/import` (body: a dump file,
   *   `application/gzip`, at most 1 GB) -> 201 one of them (kept, not restored; 422 when it is not a dump).
   * - `GET managed/backups/:backup/file` -> the dump file (attachment).
   * - `POST managed/backups/:backup/restore` -> `{ ok, action, backup, restoredFrom, rows, restarted }`.
   * - `POST managed/reset` -> `{ ok, action, backup, removed, restarted }`: the content emptied (the schema version,
   *   the site's API tokens and admin accounts stay) and the starter's demo data seeded again.
   */
  { method: "GET", path: "/projects/:id/managed/backups" },
  { method: "POST", path: "/projects/:id/managed/backups" },
  { method: "POST", path: "/projects/:id/managed/backups/import" },
  { method: "GET", path: "/projects/:id/managed/backups/:backup/file" },
  { method: "POST", path: "/projects/:id/managed/backups/:backup/restore" },
  { method: "POST", path: "/projects/:id/managed/reset" },
  /**
   * Managed mode, phase 6: the content editor. The host calls the site's own `/api/v1` with a token of its own (the
   * Studio never holds one) and answers the site's JSON as is (errors also get `error`). Saves are revisions with
   * source `studio`, or `agent` with `?source=agent` (an accepted suggestion of the built-in agent). Last write wins
   * on the Regular license. 409 when the project is not managed or the site (the preview) is not running.
   * - `GET managed/entries?kind&status&q&page&per_page` -> Codex entry list; `POST managed/entries` -> 201 entry.
   * - `GET|PUT|DELETE managed/entries/:entry` -> entry (with `version`) / 204.
   * - `GET managed/entries/:entry/revisions` -> revision list, newest first.
   * - `GET managed/terms?taxonomy` -> term list.
   * - `GET managed/manifest` -> the site's manifest: its kinds (post, page, service, case, ...) and their fields
   *   (`namespace: "metadata"` marks a metadata key), for the editor's kind picker.
   * - `GET managed/graph` -> `{ nodes, edges, stats }`: the site graph (phase 5, `graph:read`; a Studio token from
   *   before is reissued once on 403).
   * - `GET managed/media?q` -> `{ data: [{ id, url, mime, size, alt, markdown }] }`; `POST managed/media`
   *   `{ filename, data (base64), alt }` -> 201 one of them (PNG, JPEG, WebP; at most 5 MB).
   * - `GET managed/media/:file` -> the image bytes (`url` is `/media/<file>` on the site).
   * - `PUT managed/drafts/:sid/:entry` `{ title, excerpt, cover, content, media: [{ url, alt }] }` -> `{ path }`: the
   *   article as a file in the chat's work folder (`.vibechat/content/<entry>.md`, never merged) for the built-in
   *   agent; `GET` the same -> `{ title, excerpt, cover, content }` as the agent left it.
   */
  { method: "GET", path: "/projects/:id/managed/entries" },
  { method: "POST", path: "/projects/:id/managed/entries" },
  { method: "GET", path: "/projects/:id/managed/entries/:entry" },
  { method: "PUT", path: "/projects/:id/managed/entries/:entry" },
  { method: "DELETE", path: "/projects/:id/managed/entries/:entry" },
  { method: "GET", path: "/projects/:id/managed/entries/:entry/revisions" },
  { method: "GET", path: "/projects/:id/managed/terms" },
  { method: "GET", path: "/projects/:id/managed/graph" },
  { method: "GET", path: "/projects/:id/managed/manifest" },
  { method: "GET", path: "/projects/:id/managed/media" },
  { method: "POST", path: "/projects/:id/managed/media" },
  { method: "GET", path: "/projects/:id/managed/media/:file" },
  { method: "GET", path: "/projects/:id/managed/drafts/:sid/:entry" },
  { method: "PUT", path: "/projects/:id/managed/drafts/:sid/:entry" },
  /**
   * Custom domain and publishing (the host's ADR 0020, server only): the project's own domain (one per project on the
   * Regular license, plus `www` of an apex) serves the PRODUCTION build of a managed site, never the preview.
   * - `GET domains` -> `{ available, reason?, target, addresses, tier, domain: null | { host, apex, www?, status:
   *   "pending" | "verified" | "error", error?, sameSiteWithStudio?, checkedAt?, verifiedAt?, records: [{ type, name,
   *   value, purpose: "route" | "verify" | "www" }] }, site: { state: "off" | "building" | "starting" | "live" |
   *   "failed", step?, error?, url?, publishedAt? }, canPublish, publishBlocked? }`. `available: false` = this host
   *   serves no custom domains (the desktop app, or a server without a sites target): hide the feature.
   * - `POST domains` `{ host }` -> the same: sets the project's domain (a new verification token; the DNS records to
   *   add are in `domain.records`). `POST domains/verify` -> the same, after a DNS check now (the host also rechecks
   *   by itself). `POST domains/remove` -> the same: the domain is removed and the site unpublished.
   * - `POST publish` -> 202 and the same: builds the production binary and starts it (`APP_ENV=production`,
   *   `APP_URL=https://<host>`); poll `GET domains` for `site.state`. `POST unpublish` -> the same: the domain stops
   *   serving at once.
   * Errors: 400 invalid domain, 404 no such project, 409 not available / domain taken by a verified project / not
   * verified / not a managed site / a publish is running.
   */
  { method: "GET", path: "/projects/:id/domains" },
  { method: "POST", path: "/projects/:id/domains" },
  { method: "POST", path: "/projects/:id/domains/verify" },
  { method: "POST", path: "/projects/:id/domains/remove" },
  { method: "POST", path: "/projects/:id/publish" },
  { method: "POST", path: "/projects/:id/unpublish" },
  /**
   * Git accounts and repository binding (the host's ADR 0021, server only). Accounts are personal access tokens of
   * GitHub, GitVerse or GitLab (gitlab.com or a self-hosted base URL), checked against the provider and kept sealed on
   * the host; a token is never answered back (`token` is a masked hint).
   * - `GET /git/accounts` -> `{ available, reason?, providers: [{ id, label, baseUrl?, tokenUrl, tokenHelp }], accounts:
   *   [{ id, provider, baseUrl?, login, name, scopes, expiresAt?, note?, token, createdAt, checkedAt, checkError? }] }`.
   * - `POST /git/accounts` `{ provider, token, baseUrl? }` -> the same plus `account` (400 when the provider rejects the
   *   token: nothing is saved). `POST /git/accounts/:account/check` -> the same, after a new check.
   *   `DELETE /git/accounts/:account` -> the same (409 while a project is bound to it).
   * - `GET /git/accounts/:account/repos` -> `{ repos: [{ fullName, cloneUrl, webUrl?, defaultBranch?, private, owner?,
   *   canPush? }] }` (personal and organisation repositories). `POST /git/accounts/:account/repos` `{ name, private? }`
   *   -> `{ repo }`: a new empty repository of the token's owner.
   * - `GET /projects/:id/git` -> `{ available, busy?: "push" | "pull" | "deploy", binding: null | { account,
   *   accountLogin?, provider, repo, url, webUrl?, branch, authorName, authorEmail, boundAt, lastAction?, lastAt?,
   *   lastError? }, status?: { synced, lastCommit?: { sha, subject, author, date }, localChanged?, remoteTip?,
   *   remoteExists?, remoteChanged?, foreign?, error? } }`.
   * - `POST /projects/:id/git` `{ account, repo, branch, authorName?, authorEmail? }` binds (repo = `owner/name` or an
   *   https URL of the provider); `DELETE /projects/:id/git` unbinds. Both answer the same as GET.
   * - `POST .../git/push` `{ message? }` -> the same plus `push: { sha, noChange, excluded }`: one commit of the
   *   project's files without local-only files (env files, databases, uploads, keys) on top of the last synced commit;
   *   never forced. `POST .../git/pull` -> plus `pull: { sha, upToDate, files, skipped }`: fast-forward only.
   *   `POST .../git/deploy` -> 202, plus `pull` and `site`: pull, then the production Publish (poll `GET domains`).
   * Errors: 400 bad input or token, 404 no such project or account, 409 not bound / both sides changed / the branch is
   * ahead / foreign or rewritten history / busy / publish blocked, 502 the provider or git failed.
   */
  { method: "GET", path: "/git/accounts" },
  { method: "POST", path: "/git/accounts" },
  { method: "POST", path: "/git/accounts/:account/check" },
  { method: "DELETE", path: "/git/accounts/:account" },
  { method: "GET", path: "/git/accounts/:account/repos" },
  { method: "POST", path: "/git/accounts/:account/repos" },
  { method: "GET", path: "/projects/:id/git" },
  { method: "POST", path: "/projects/:id/git" },
  { method: "DELETE", path: "/projects/:id/git" },
  { method: "POST", path: "/projects/:id/git/push" },
  { method: "POST", path: "/projects/:id/git/pull" },
  { method: "POST", path: "/projects/:id/git/deploy" },
  /**
   * Site variables (the host's ADR 0022): `[[NAME]]` macros in the project's files (content, templates, lang json,
   * code constants, tests) and, for a managed site, in its records; values in `macros.json` at the project root
   * (`{ macros: { NAME: { value?, source?, type?, group?, needs? } }, applied? }`, plain data the starter never reads).
   * - `GET /projects/:id/variables` -> `{ file, exists, managed, siteRunning, dbError?, types, groups, remaining,
   *   variables: [{ name, type, group, status: "empty" | "filled" | "applied" | "unused", value, source?, needs?,
   *   count, places, appliedCount?, appliedPlaces?, default? }], entries: { [id]: { kind, slug, title } } }`.
   *   A place is `path:line` or `db:<entry id>/<field>:line`.
   * - `PUT /projects/:id/variables` `{ values: { NAME: { value, source?, type?, group? } } }` -> the same: writes
   *   `macros.json` (each value checked against its type; an empty value clears it) and commits it.
   * - `POST /projects/:id/variables/apply` `{ names?: string[] }` -> the same plus `apply: { commit?, files, records,
   *   filled, reapplied, conflicts: [{ name, place, reason }] }`: replaces the macros that have a value (escaped for
   *   the file type), writes a changed value again where it was applied, saves records through the site's API and
   *   commits files and `macros.json` in one commit (revert it with git).
   * Errors: 400 a value does not fit its type, 404 no such project, 409 the agent is working / an import runs / the site
   * of a managed project is not running, 502 the site failed.
   * Production Publish refuses while any `[[NAME]]` remains (409, the names in the message); previews are unaffected.
   */
  /**
   * Site mode and admin panel (the host's ADR 0024). A Laravel starter's `buildy.template.json` says `"mode": "full"`
   * or `"headless"` (missing: full); the host reads it at import and keeps it per project. A headless site ships
   * without its embedded `/admin` (administration is a remote admin app over `/api/v1` with token scopes); the Studio
   * editor works as before.
   * - `GET /projects/:id/admin-panel` -> `{ mode: "full" | "headless", preset?, adminEnabled, canToggle, note? }`.
   * - `PUT /projects/:id/admin-panel` `{ enabled }` -> the same plus `restarted: { preview?, live?, previewError?,
   *   liveError? }`: a full build's panel on or off at run time (`ADMIN_ENABLED=false` for the preview and the
   *   production site, applied by restarting the running ones; no rebuild).
   * Errors: 400 no `enabled`, 404 no such project, 409 a headless site (no panel) / not a Laravel starter / a switch or
   * publish is running.
   */
  { method: "GET", path: "/projects/:id/admin-panel" },
  { method: "PUT", path: "/projects/:id/admin-panel" },
  { method: "GET", path: "/projects/:id/variables" },
  { method: "PUT", path: "/projects/:id/variables" },
  { method: "POST", path: "/projects/:id/variables/apply" },
  { method: "GET", path: "/projects/:id/files" },
  { method: "GET", path: "/projects/:id/file" },
  { method: "PUT", path: "/projects/:id/file" },
  /**
   * Editor file operations on the project folder (all `{ path }` values are workspace-relative, slash form; no `..`,
   * no absolute path, nothing under `.git` or `.vibechat`, no symlink out of the project). Each answers
   * `{ ok: true, path, type }` (`rename` and `copy` also `from`) and the host records it as a "Studio edits" commit.
   * Errors: 400 invalid path, 404 missing source, 409 target exists / folder not empty without `recursive` / the
   * agent is working in this project, 413 too large.
   * - `fs/create` `{ path, type: "file" | "dir", content? }`: a new empty (or `content`, up to 1 MiB) file, or a folder.
   * - `fs/rename` `{ from, to }`: rename or move a file or folder; missing parent folders of `to` are made.
   * - `fs/copy` `{ from, to }`: copy a file or folder (never over an existing target).
   * - `fs/delete` `{ path, recursive? }`: delete a file, an empty folder, or with `recursive: true` a folder and all in it.
   */
  { method: "POST", path: "/projects/:id/fs/create" },
  { method: "POST", path: "/projects/:id/fs/rename" },
  { method: "POST", path: "/projects/:id/fs/copy" },
  { method: "POST", path: "/projects/:id/fs/delete" },
  { method: "GET", path: "/projects/:id/brief" },
  { method: "PUT", path: "/projects/:id/brief" },
  /**
   * The project's source as a ZIP (`application/zip`, `Content-Disposition: attachment; filename="<slug>.zip"`),
   * streamed: no `.git`, `node_modules`, build output or caches, local `.env*` files (`.env.example` stays), logs or
   * the agent's tool config; symlinks are never followed. `?check=1` answers `ProjectArchiveCheck` (JSON) instead;
   * too large: 413 `{ error }`.
   */
  { method: "GET", path: "/projects/:id/archive.zip" },
  /**
   * Import a Svelte or React project ZIP into an empty workspace (`multipart/form-data` field `zip`, or a raw
   * `application/zip` body). Only when the project has no files except `.git`; otherwise 409 `{ error }`.
   */
  { method: "POST", path: "/projects/:id/import.zip" },
  { method: "POST", path: "/projects/:id/brief/from-image" },
  { method: "GET", path: "/projects/:id/agent/capabilities" },
  { method: "GET", path: "/projects/:id/agent/sessions" },
  { method: "POST", path: "/projects/:id/agent/sessions" },
  { method: "DELETE", path: "/projects/:id/agent/sessions/:sid" },
  { method: "POST", path: "/projects/:id/agent/sessions/:sid/messages" },
  { method: "GET", path: "/projects/:id/agent/sessions/:sid/messages" },
  { method: "GET", path: "/projects/:id/agent/sessions/:sid/events", sse: true },
  { method: "GET", path: "/projects/:id/agent/sessions/:sid/export" },
  { method: "POST", path: "/projects/:id/agent/sessions/:sid/abort" },
  { method: "POST", path: "/projects/:id/agent/import" },
  { method: "POST", path: "/projects/:id/agent/runs/:rid/feedback" },
  /**
   * Follow-up messages (vibechat-desktop ADR 0010; announced by `followUps: true` in `GET .../agent/capabilities`). A message written
   * while the chat's agent is working is queued on the host and sent as the next turn of the same chat the moment the
   * run ends cleanly, so nothing has to be cancelled. Text only; at most 10 wait per chat.
   * - `GET .../queue` → `{ items: QueuedFollowUp[], held }` (oldest first).
   * - `POST .../queue` `{ text, modelId, modelParams?, clientMsgId? }` → 201 `{ item }`; 409 when the agent is not
   *   working (send a normal prompt) or the queue is full; same limits and model check as a prompt.
   * - `PUT .../queue/:qid` `{ text }` → `{ item }`; `DELETE .../queue/:qid` → 204. Both 409 once the message was
   *   delivered or removed.
   * - `POST .../queue/:qid/send` → 202 `{ ok }`: send this message now. In an idle chat (the run was stopped or failed,
   *   the queue is `held`) it starts the run; during a run it stops that run and sends this message right after.
   * A run that was stopped or failed does not send the queue by itself: the messages stay (`held`) until sent or removed.
   * Events: `queue.changed` (the queue; `delivered` = the message that just became a turn) and `run.outcome` (the
   * PromptOutcome of a delivered turn, which has no HTTP answer). The prompt answer carries `continues: true` when a
   * queued message follows in the same chat.
   */
  { method: "GET", path: "/projects/:id/agent/sessions/:sid/queue" },
  { method: "POST", path: "/projects/:id/agent/sessions/:sid/queue" },
  { method: "PUT", path: "/projects/:id/agent/sessions/:sid/queue/:qid" },
  { method: "DELETE", path: "/projects/:id/agent/sessions/:sid/queue/:qid" },
  { method: "POST", path: "/projects/:id/agent/sessions/:sid/queue/:qid/send" },
  /**
   * Server diagnostics without SSH (Settings > Server): the tail of the server's log (`HostDiagnostics`, `?lines=`
   * up to 2000), the `vibechat-server doctor` output (`HostDiagnostics`), and a report bundle (`application/zip`,
   * attachment: version, system, doctor, log tail; secrets redacted). A host without them answers 501 `{ error }`.
   */
  { method: "GET", path: "/host/diagnostics/logs" },
  { method: "GET", path: "/host/diagnostics/doctor" },
  { method: "GET", path: "/host/diagnostics/report" },
]


/** `GET /host/diagnostics/logs` and `/host/diagnostics/doctor`. Secrets are redacted by the host. */
export const HostDiagnosticsSchema = z.object({
  kind: z.enum(["logs", "doctor"]),
  /** The text, oldest line first. */
  text: z.string(),
  /** logs: `journal` (journalctl of the service) or `memory` (this run of the server only, no journal access). */
  source: z.string().optional(),
  /** doctor: no FAIL line. */
  ok: z.boolean().optional(),
  /** RFC 3339, when the host made the answer. */
  at: z.string().min(1),
})
export type HostDiagnostics = z.infer<typeof HostDiagnosticsSchema>

/** `PUT /host/admin-key`: one OpenSSH public key line (ssh-ed25519). */
export const HostAdminKeyInputSchema = z.object({
  publicKey: z.string().min(1).max(1024),
})
export type HostAdminKeyInput = z.infer<typeof HostAdminKeyInputSchema>

export const HostAdminKeyHandoffSchema = z.object({
  /** Where the line is, as the server's own path (inside its container). */
  path: z.string().min(1),
  /** sha256 (hex) of the file as written: the console command checks it before root's authorized_keys takes it. */
  sha256: z.string().length(64),
})
export type HostAdminKeyHandoff = z.infer<typeof HostAdminKeyHandoffSchema>

/**
 * `POST /host/update` and `GET /host/update/status` (Bearer only). `state` is `requested` (the request file is
 * written, the root updater has not started), `idle` (no request yet), `running`, `up_to_date` (already the latest official release),
 * `installed` (a newer official release is now installed) or `failed`. No client arguments: the updater picks the
 * latest official tag itself.
 */
export const HostUpdateStatusSchema = z.object({
  state: z.enum(["idle", "requested", "running", "up_to_date", "installed", "failed"]),
  current: z.string().optional(),
  latest: z.string().optional(),
  installed: z.string().optional(),
  error: z.string().optional(),
  requestedAt: z.number().int().optional(),
  startedAt: z.number().int().optional(),
  finishedAt: z.number().int().optional(),
  at: z.string().min(1),
})
export type HostUpdateStatus = z.infer<typeof HostUpdateStatusSchema>

/**
 * `GET` and `POST /desktop/update`. `supported` is false on a server too old for the route (run `command` as root).
 * `serverVersion` is the live server after a reconnect.
 */
export const DesktopUpdateSchema = z.object({
  supported: z.boolean(),
  command: z.string().min(1),
  state: HostUpdateStatusSchema.shape.state.optional(),
  current: z.string().optional(),
  latest: z.string().optional(),
  installed: z.string().optional(),
  error: z.string().optional(),
  requestedAt: z.number().int().optional(),
  startedAt: z.number().int().optional(),
  finishedAt: z.number().int().optional(),
  at: z.string().optional(),
  serverVersion: z.string().optional(),
})
export type DesktopUpdate = z.infer<typeof DesktopUpdateSchema>

/**
 * Remote host (vibechat-server on the user's server, docs/adr/0002 addendum):
 * the desktop app checks the protocol in `GET /host/hello` before it opens the
 * window, and authenticates with the host token (32 random bytes; the server
 * keeps only its sha256). The token never reaches the WebView: the app's Go
 * side trades it (`Authorization: Bearer`) for a one-time ticket, the window
 * opens `HOST_SESSION_PATH?ticket=…` and gets an HttpOnly SameSite=Strict
 * session cookie. The in-process desktop host (Wails) has no auth and answers
 * the ticket route with 404.
 */
export const HOST_PROTOCOL = 1 as const
/** Oldest desktop app protocol this host still serves. */
export const HOST_MIN_CLIENT_PROTOCOL = 1 as const
/** Outside `HOST_SEAM_PREFIX`: trades `?ticket=` for the session cookie, then redirects to `/`. */
export const HOST_SESSION_PATH = "/auth/session" as const
export const HOST_SESSION_COOKIE = "vibechat_session" as const
export const HOST_TICKET_PARAM = "ticket" as const
/** One-time ticket lifetime (seconds). */
export const HOST_TICKET_TTL_SECONDS = 60 as const

export const HostHelloSchema = z.object({
  /** Seam version (`HOST_SEAM_VERSION`). */
  seam: z.string().min(1),
  /** Server build version (the app warns when it is older than the app). */
  serverVersion: z.string().min(1),
  /** Stable random id of this server install (the app pins it next to the host key). */
  instanceId: z.string().min(16),
  protocol: z.number().int().positive(),
  minClientProtocol: z.number().int().positive(),
  /** Port of the preview gateway (`http://<projectId>.preview.localhost:<port>/`); the tunnel forwards the same port. */
  previewPort: z.number().int().positive().optional(),
  capabilities: HostCapabilitiesSchema,
})
export type HostHello = z.infer<typeof HostHelloSchema>

export const HostTicketSchema = z.object({
  ticket: z.string().min(32),
  /** RFC 3339. */
  expiresAt: z.string().min(1),
})
export type HostTicket = z.infer<typeof HostTicketSchema>

/**
 * Routes of the remote host that the desktop app (Go) calls, not the Studio;
 * relative to `HOST_SEAM_PREFIX`. `GET /host/hello` needs no auth; `POST
 * /auth/ticket`, `PUT /host/admin-key` and the update routes need the Bearer host token (a session
 * cookie is not enough).
 */
export const HOST_REMOTE_ROUTES: readonly HostSeamRoute[] = [
  { method: "GET", path: "/host/hello" },
  { method: "POST", path: "/auth/ticket" },
  /**
   * The admin key handoff of a server set up before the wizard made admin keys (ADR 0006 in vibechat-desktop), Bearer
   * host token only (like the ticket): the desktop app stores the public line of its new admin key on the server
   * (`HostAdminKeyInput`), and the owner copies it to root's authorized_keys once from the provider's console with the
   * checked command the app shows (`HostAdminKeyHandoff`). The server never gets the private key and cannot touch the
   * host's sshd.
   */
  { method: "PUT", path: "/host/admin-key" },
  /**
   * On-demand official update (ADR 0007 in vibechat-desktop), Bearer host token only, no arguments: the service user
   * writes a request file; a systemd path unit starts the existing root `vibechat-update.service` (`vibechat-server
   * update`, the same checked official .deb as the daily timer). `GET /host/update/status` is the progress. The service
   * user and the agents never gain root or sudo.
   */
  { method: "POST", path: "/host/update" },
  { method: "GET", path: "/host/update/status" },
]

/**
 * The desktop app's own routes (vibechat-desktop): the window's connection to a VibeChat server over SSH. Relative
 * to `HOST_SEAM_PREFIX`. The desktop app answers them in both modes, so the Studio reaches them same-origin: its
 * in-process host while the window shows the local Studio, its proxy in front of the SSH tunnel while the window
 * shows the server's Studio. A server never answers them (404: the Studio hides the server settings).
 *
 * `PUT` connects (the host token goes to the OS keychain, never to disk; the first connect pins the server's SSH host
 * key, later connects require the same key), then the app moves the window to the server's Studio. `DELETE` goes back
 * to the local Studio; `?forget=1` also drops the pinned host key and the token.
 */
export const HOST_DESKTOP_ROUTES: readonly HostSeamRoute[] = [
  { method: "GET", path: "/desktop/connection" },
  { method: "PUT", path: "/desktop/connection" },
  { method: "DELETE", path: "/desktop/connection" },
  { method: "GET", path: "/desktop/provision" },
  { method: "POST", path: "/desktop/provision" },
  { method: "POST", path: "/desktop/archive" },
  { method: "GET", path: "/desktop/admin-key" },
  { method: "POST", path: "/desktop/admin-key" },
  { method: "POST", path: "/desktop/admin-key/check" },
  { method: "POST", path: "/desktop/admin-key/export" },
  { method: "POST", path: "/desktop/report" },
  /** On-demand official server update (ADR 0007 in vibechat-desktop): start it, and its status (the app calls the Bearer host routes). */
  { method: "GET", path: "/desktop/update" },
  { method: "POST", path: "/desktop/update" },
  /**
   * Saved servers (ADR 0023 in vibechat-desktop): what the app can do, the list, and the multi-server toggle. The list
   * and the toggle are answered only in the app's own origin (the start screen), never through the proxy, so a
   * server's Studio cannot add, switch or forget servers; `GET /desktop/capabilities` is answered in both.
   */
  { method: "GET", path: "/desktop/capabilities" },
  { method: "GET", path: "/desktop/servers" },
  { method: "PUT", path: "/desktop/servers/mode" },
  /**
   * Egress allow (ADR 0026 in vibechat-desktop): add hosts (name or name:port) to the container's egress allowlist on
   * the host, as root with the app's admin key, after a native confirmation. GET says whether the app can do it.
   */
  { method: "GET", path: "/desktop/egress" },
  { method: "POST", path: "/desktop/egress" },
  /** Apply edition (BUI-59 in vibechat-desktop): read an edition.json's key names, apply it, and its progress. */
  { method: "POST", path: "/desktop/edition/parse" },
  { method: "GET", path: "/desktop/edition" },
  { method: "POST", path: "/desktop/edition" },
  /** Domain and HTTPS (ADR 0028 in vibechat-desktop): put the owner's names on the saved server, and its progress. */
  { method: "GET", path: "/desktop/domain" },
  { method: "POST", path: "/desktop/domain" },
]

/**
 * `GET /desktop/capabilities` (ADR 0023 in vibechat-desktop). `multiServer`: several saved servers, one connection at
 * a time (the default since 0.2.44); false: one saved server, exactly as before. `manageServers`: this origin may
 * add, switch and forget servers (the app's start screen); false in a server's Studio.
 */
export const DesktopCapabilitiesSchema = z.object({
  multiServer: z.boolean(),
  manageServers: z.boolean(),
})
export type DesktopCapabilities = z.infer<typeof DesktopCapabilitiesSchema>

/** One saved server in `GET /desktop/servers` (no secrets: the host token stays in the OS keychain). */
export const DesktopServerSchema = z.object({
  /** Stable random id; the keychain item of its host token is `host-token:<id>`. Empty in single-server mode. */
  id: z.string(),
  /** The owner's name for it (the address when none was given). */
  label: z.string(),
  address: z.string().min(1),
  user: z.string().min(1),
  /** `SHA256:…` of its pinned SSH host key; empty until the first connect. */
  hostKeyFingerprint: z.string(),
  tokenSaved: z.boolean(),
  /** The selected server (the one the app reconnects to at start when it was connected). */
  current: z.boolean(),
  /** The window's live connection is to this server. */
  connected: z.boolean(),
})
export type DesktopServer = z.infer<typeof DesktopServerSchema>

export const DesktopServersSchema = z.object({
  multiServer: z.boolean(),
  servers: z.array(DesktopServerSchema),
})
export type DesktopServers = z.infer<typeof DesktopServersSchema>

/** `PUT /desktop/servers/mode`: turning it off is refused (409) while more than one server is saved. */
export const DesktopServerModeInputSchema = z.object({
  multiServer: z.boolean(),
})
export type DesktopServerModeInput = z.infer<typeof DesktopServerModeInputSchema>

/**
 * The server's admin key (ADR 0006 in vibechat-desktop): an ed25519 key for root of the server, separate from the
 * app's tunnel key, made by the setup wizard (or later with `POST /desktop/admin-key` for an older server), its
 * private half encrypted in the app's age vault (the vault identity in the OS keychain). The webview never gets the
 * private key: `POST /desktop/admin-key/export` asks the OS (a native confirmation, then the Save dialog) and writes
 * a 0600 file. `GET` answers the state for the saved server in both modes (the start screen too: the server may be
 * down); `POST` (connected only) makes a key and hands its public line to the server; `POST .../check` signs in as
 * root with it once (`ssh … true`) and marks it ready.
 */
export const DesktopAdminKeySchema = z.object({
  /** none: no admin key for this server; added: made, root has not taken it yet (or not checked); ready: checked. */
  state: z.enum(["none", "added", "ready"]),
  /** The server the key belongs to (the saved server's address). */
  address: z.string().optional(),
  /** The public line (OpenSSH, comment `vibechat-admin`). */
  publicKey: z.string().optional(),
  /** `SHA256:…` of the public key. */
  fingerprint: z.string().optional(),
  /** wizard: installed by the setup wizard; added: made for a server set up before 0.2.18. */
  source: z.enum(["wizard", "added"]).optional(),
  /** Unix ms of the last good root sign-in check. */
  checkedAt: z.number().int().nonnegative().optional(),
  /** added: the line for the provider's console (as root on the host) that copies the checked key to root. */
  consoleCommand: z.string().optional(),
  /** The last check or handoff failed: why (never a secret). */
  problem: z.string().optional(),
})
export type DesktopAdminKey = z.infer<typeof DesktopAdminKeySchema>

export const DesktopAdminKeyExportSchema = z.object({
  /** false: the user said no or closed the Save dialog. */
  saved: z.boolean(),
  /** Where the private key went (0600). */
  file: z.string().optional(),
  /** `ssh -i "<file>" root@<host>` (with -p for another port). */
  sshCommand: z.string().optional(),
})
export type DesktopAdminKeyExport = z.infer<typeof DesktopAdminKeyExportSchema>

/** `GET /projects/:id/archive.zip?check=1`: what the download would carry. */
export const ProjectArchiveCheckSchema = z.object({
  /** The download's file name (`<slug>.zip`). */
  name: z.string().min(1),
  files: z.number().int().nonnegative(),
  /** Uncompressed bytes. */
  bytes: z.number().int().nonnegative(),
})
export type ProjectArchiveCheck = z.infer<typeof ProjectArchiveCheckSchema>

/**
 * `POST /desktop/archive` (the server's Studio in the desktop app): the app asks where to save (the system's Save
 * dialog) and writes the project's ZIP there from `GET /projects/:id/archive.zip` through the tunnel, because the
 * app's webviews do not all save downloads. Not in the app (404): the Studio lets the browser download the route.
 */
export const DesktopArchiveInputSchema = z.object({
  projectId: z.string().min(1).max(128),
})
export type DesktopArchiveInput = z.infer<typeof DesktopArchiveInputSchema>

export const DesktopArchiveSchema = z.object({
  /** false: the user closed the Save dialog. */
  saved: z.boolean(),
  /** Where the ZIP went (shown to the user). */
  file: z.string().optional(),
})
export type DesktopArchive = z.infer<typeof DesktopArchiveSchema>

/** Why the app is not (or cannot stay) connected; `protocol_*` opens the update screen. */
export const DesktopProblemCodeSchema = z.enum([
  "protocol_app_old",
  "protocol_server_old",
  "host_key_changed",
  "unreachable",
  "auth",
  "port_busy",
  "bad_input",
])
export type DesktopProblemCode = z.infer<typeof DesktopProblemCodeSchema>

export const DesktopConnectionSchema = z.object({
  /**
   * local: not connected, the window shows the app's start screen (connect a server / set up a new one; the app has no
   * local agent); remote: the server's Studio, through the tunnel.
   */
  mode: z.enum(["local", "remote"]),
  /** A connect to the saved server is in progress (at start the app reconnects by itself). */
  connecting: z.boolean().optional(),
  appVersion: z.string().min(1),
  /** `HOST_PROTOCOL` of the app's pinned contract. */
  appProtocol: z.number().int().positive(),
  /** The app's SSH public key (one OpenSSH line) for the server's authorized_keys; the private key stays in the OS keychain. */
  sshPublicKey: z.string(),
  /** The saved server, if any. */
  target: z
    .object({
      address: z.string().min(1),
      user: z.string().min(1),
      /** SHA256 fingerprint of the pinned SSH host key (`SHA256:…`); empty until the first connect. */
      hostKeyFingerprint: z.string(),
      /** A host token is in the keychain. */
      tokenSaved: z.boolean(),
      /** Multi-server mode (ADR 0023 in vibechat-desktop): the saved server's id and name. */
      id: z.string().optional(),
      label: z.string().optional(),
    })
    .optional(),
  /** The server's hello, once connected (or when the protocol check failed). */
  server: z
    .object({
      version: z.string().min(1),
      protocol: z.number().int().positive(),
      minClientProtocol: z.number().int().positive(),
      instanceId: z.string().min(1),
    })
    .optional(),
  /** The server's version is older than the app's (it updates itself daily from official releases). */
  serverOutdated: z.boolean().optional(),
  problem: z.object({ code: DesktopProblemCodeSchema, message: z.string() }).optional(),
})
export type DesktopConnection = z.infer<typeof DesktopConnectionSchema>

export const DesktopConnectInputSchema = z.object({
  /** host or host:port (SSH, default port 22). */
  address: z.string().min(1).max(255),
  /** SSH user on the server (the tunnel user). */
  user: z.string().min(1).max(64),
  /** The host token from `vibechat-server token new`; omitted to reuse the one in the keychain. */
  token: z.string().max(256).optional(),
  /**
   * Multi-server mode: a saved server's id (switch to it; address and user must be its own). Omitted: the saved
   * server with this address and user, or a new one. Only the app's start screen may name another server.
   */
  id: z.string().max(64).optional(),
  /** A new server's name (shown in the list); the address when omitted. */
  label: z.string().max(64).optional(),
})
export type DesktopConnectInput = z.infer<typeof DesktopConnectInputSchema>

/**
 * The setup wizard of a new server (level 1): the user enters the VPS address and the root password once; the app
 * runs these steps over SSH as root on a Debian 13 host, each one check → act → check, so a second run continues
 * where the first stopped. `POST /desktop/provision` starts a run (409 while one runs) and answers at once; `GET`
 * answers the progress. The root password lives only in the app's memory for the run; the host token goes to the
 * OS keychain; at the end the app connects like `PUT /desktop/connection` (local mode only: in the server's Studio
 * the routes are not answered).
 */
export const DESKTOP_PROVISION_STEPS = [
  "connect",
  "preflight",
  "incus",
  "container",
  "server",
  "edition",
  "egress",
  "token",
  "tunnel",
  "verify",
  "lockdown",
  "domain",
] as const
export const DesktopProvisionStepIdSchema = z.enum(DESKTOP_PROVISION_STEPS)
export type DesktopProvisionStepId = z.infer<typeof DesktopProvisionStepIdSchema>

export const DesktopProvisionStepStateSchema = z.enum(["pending", "running", "done", "skipped", "failed"])
export type DesktopProvisionStepState = z.infer<typeof DesktopProvisionStepStateSchema>

/** Substeps of the long steps, in order (desktop/internal/provision.Substeps): the apply script reports each one as
 * it starts, so the wizard shows real parts of the Incus install and the container build. */
export const DESKTOP_PROVISION_SUBSTEPS = {
  incus: ["apt-update", "install-packages", "admin-init"],
  container: ["storage-pool", "bridge", "profile", "launch-image", "wait-dns"],
  domain: ["dns", "caddy", "firewall", "server"],
} as const
export const DesktopProvisionSubstepIdSchema = z.enum([
  ...DESKTOP_PROVISION_SUBSTEPS.incus,
  ...DESKTOP_PROVISION_SUBSTEPS.container,
  ...DESKTOP_PROVISION_SUBSTEPS.domain,
])
export type DesktopProvisionSubstepId = z.infer<typeof DesktopProvisionSubstepIdSchema>

/** Unix milliseconds of the app's clock. */
const MsSchema = z.number().int().nonnegative()

/** Why a run stopped: `unsupported` is preflight's refusal (not Debian 13 amd64, too small) or the domain step's (80/443
 * taken, Caddy with its own configuration); `not_confirmed` means the SSH lockdown was not confirmed and the server
 * allows password login again within `rollbackSeconds`; `dns` means the owner's names do not point at the server yet. */
export const DesktopProvisionProblemCodeSchema = z.enum([
  "unreachable",
  "auth",
  "host_key_changed",
  "unsupported",
  "step_failed",
  "not_confirmed",
  "bad_input",
  "busy",
  "dns",
])
export type DesktopProvisionProblemCode = z.infer<typeof DesktopProvisionProblemCodeSchema>

export const DesktopProvisionSchema = z.object({
  state: z.enum(["idle", "running", "done", "failed"]),
  /** Every step in DESKTOP_PROVISION_STEPS order. */
  steps: z.array(
    z.object({
      id: DesktopProvisionStepIdSchema,
      state: DesktopProvisionStepStateSchema,
      /** Why it failed (never a secret). */
      detail: z.string().optional(),
      /** When the step started and ended (set once it ran). */
      startedAt: MsSchema.optional(),
      endedAt: MsSchema.optional(),
      /** The substeps of incus, container and domain (DESKTOP_PROVISION_SUBSTEPS), in order. */
      subs: z
        .array(
          z.object({
            id: DesktopProvisionSubstepIdSchema,
            state: DesktopProvisionStepStateSchema,
            startedAt: MsSchema.optional(),
            endedAt: MsSchema.optional(),
          }),
        )
        .optional(),
    }),
  ),
  /** The server of the current or last run. */
  address: z.string().optional(),
  /** SHA256 fingerprint of the server's pinned SSH host key, once connected. */
  hostKeyFingerprint: z.string().optional(),
  /** The lockdown safety net: password login comes back after this many seconds unless the app confirms. */
  rollbackSeconds: z.number().int().positive(),
  problem: z.object({ code: DesktopProvisionProblemCodeSchema, message: z.string() }).optional(),
  /** When the current or last run started. */
  startedAt: MsSchema.optional(),
  /** The app's clock when it answered: elapsed times are `now - startedAt`, independent of the page's clock. */
  now: MsSchema,
  /** The last lines of the run's log (at most 200), oldest first; secrets are redacted by the app. */
  log: z.array(z.object({ at: MsSchema, text: z.string() })).max(200),
})
export type DesktopProvision = z.infer<typeof DesktopProvisionSchema>

/**
 * `POST /desktop/domain` (ADR 0028 in vibechat-desktop): the owner's names. `previewSuffix`: previews open at
 * `https://<project>.<previewSuffix>/` (DNS `*.<previewSuffix>` A to the server); `sitesTarget`: the name custom
 * domains CNAME to (DNS A to the server); `studioHost` (optional): the Studio in a browser (browser sign-in with the
 * host token). Then Project settings > Domain appears.
 */
export const DesktopDomainInputSchema = z.object({
  previewSuffix: z.string().min(1).max(253),
  sitesTarget: z.string().min(1).max(253),
  studioHost: z.string().max(253).optional(),
})
export type DesktopDomainInput = z.infer<typeof DesktopDomainInputSchema>

export const DesktopProvisionInputSchema = z.object({
  /** host or host:port of the VPS (SSH, default port 22). */
  address: z.string().min(1).max(255),
  /** The root password, used for this run only (never stored). */
  password: z.string().min(1).max(1024),
  /** An optional public key line of the user's own for root, installed before password login is turned off. */
  rootPublicKey: z.string().max(8192).optional(),
  /** Optional edition.json of the configurator (BUI-59 in vibechat-desktop): the "edition" step applies it. */
  edition: z.string().max(256 * 1024).optional(),
  /** The values of the edition's key names (`DesktopEditionInfo.keyNames`), for this run only (never stored by the app). */
  keys: z.record(z.string(), z.string().max(8192)).optional(),
  /** Optional names for Domain and HTTPS (ADR 0028 in vibechat-desktop): the "domain" step puts them on the server. */
  domain: DesktopDomainInputSchema.optional(),
})
export type DesktopProvisionInput = z.infer<typeof DesktopProvisionInputSchema>

/** The steps of Apply edition on a server set up before (root with the app's admin key). */
export const DESKTOP_EDITION_STEPS = ["connect", "edition", "egress", "verify"] as const satisfies readonly DesktopProvisionStepId[]

/**
 * `POST /desktop/edition/parse`: what an edition.json asks for before it is applied: the key names (one per Pi
 * provider, `CURSOR_API_KEY` with the Cursor SDK) the app shows as masked fields.
 */
export const DesktopEditionInfoSchema = z.object({
  edition: z.string(),
  profile: z.string(),
  contour: z.string(),
  pi: z.boolean(),
  keyNames: z.array(z.string()),
})
export type DesktopEditionInfo = z.infer<typeof DesktopEditionInfoSchema>

/** `POST /desktop/edition`: apply an edition to the saved server; every key name of the edition needs a value. */
export const DesktopEditionInputSchema = z.object({
  edition: z.string().min(1).max(256 * 1024),
  keys: z.record(z.string(), z.string().max(8192)).optional(),
})
export type DesktopEditionInput = z.infer<typeof DesktopEditionInputSchema>

/**
 * `GET /desktop/edition`: the progress of Apply edition (DESKTOP_EDITION_STEPS): the edition step writes contour.json,
 * stores the keys on the server (never shown again) and installs Pi; egress adds the provider hosts; verify runs the
 * doctor. Projects, sites and data stay as they are; the server restarts once.
 */
export const DesktopEditionApplySchema = z.object({
  state: z.enum(["idle", "running", "done", "failed"]),
  steps: z.array(
    z.object({
      id: DesktopProvisionStepIdSchema,
      state: DesktopProvisionStepStateSchema,
      detail: z.string().optional(),
      startedAt: MsSchema.optional(),
      endedAt: MsSchema.optional(),
      subs: z.array(z.object({ id: DesktopProvisionSubstepIdSchema, state: DesktopProvisionStepStateSchema })).optional(),
    }),
  ),
  address: z.string().optional(),
  hostKeyFingerprint: z.string().optional(),
  problem: z.object({ code: DesktopProvisionProblemCodeSchema, message: z.string() }).optional(),
  startedAt: MsSchema.optional(),
  now: MsSchema,
  log: z.array(z.object({ at: MsSchema, text: z.string() })).max(200),
  edition: z.string().optional(),
  keysMissing: z.array(z.string()).optional(),
})
export type DesktopEditionApply = z.infer<typeof DesktopEditionApplySchema>

/** The steps of Domain and HTTPS on a server set up before (root with the app's admin key). */
export const DESKTOP_DOMAIN_STEPS = ["connect", "domain", "verify"] as const satisfies readonly DesktopProvisionStepId[]

/**
 * `GET /desktop/domain`: the progress of Domain and HTTPS (DESKTOP_DOMAIN_STEPS): the domain step checks the DNS
 * records, installs Caddy on the host (on-demand TLS), opens 80 and 443, and sets the server's names (one restart);
 * verify runs the doctor. `records` are the DNS records to add, `domain` the names of the current or last run.
 */
export const DesktopDomainApplySchema = z.object({
  state: z.enum(["idle", "running", "done", "failed"]),
  steps: z.array(
    z.object({
      id: DesktopProvisionStepIdSchema,
      state: DesktopProvisionStepStateSchema,
      detail: z.string().optional(),
      startedAt: MsSchema.optional(),
      endedAt: MsSchema.optional(),
      subs: z
        .array(
          z.object({
            id: DesktopProvisionSubstepIdSchema,
            state: DesktopProvisionStepStateSchema,
            startedAt: MsSchema.optional(),
            endedAt: MsSchema.optional(),
          }),
        )
        .optional(),
    }),
  ),
  address: z.string().optional(),
  hostKeyFingerprint: z.string().optional(),
  problem: z.object({ code: DesktopProvisionProblemCodeSchema, message: z.string() }).optional(),
  startedAt: MsSchema.optional(),
  now: MsSchema,
  log: z.array(z.object({ at: MsSchema, text: z.string() })).max(200),
  domain: DesktopDomainInputSchema.optional(),
  records: z.array(z.string()).optional(),
})
export type DesktopDomainApply = z.infer<typeof DesktopDomainApplySchema>

/** Default SSH user of the tunnel (port forwarding only, no shell). */
export const DESKTOP_TUNNEL_USER = "vibechat-tunnel" as const

/**
 * Egress allow (ADR 0026 in vibechat-desktop). A server error answer may carry `code: "egress_blocked"` and
 * `egress: EgressNeed` when the container's egress ACL refused the connection to a provider.
 */
export const EgressNeedSchema = z.object({
  /** Allowlist lines: a host name, or name:port for a TCP port other than 443. */
  hosts: z.array(z.string()),
  /** Why they are needed, e.g. "git:gitverse" or "provider:gigachat". */
  reason: z.string(),
})
export type EgressNeed = z.infer<typeof EgressNeedSchema>

/** `POST /desktop/egress` body: the hosts to add and the reason shown in the native confirmation. */
export const DesktopEgressInputSchema = EgressNeedSchema
export type DesktopEgressInput = z.infer<typeof DesktopEgressInputSchema>

/**
 * `GET /desktop/egress` and `POST /desktop/egress`: `available` when the app has an admin key for the saved server;
 * `added` the lines this call appended; `cancelled` when the owner declined the native confirmation; `manual` the
 * commands for the host's root shell when the app cannot apply it.
 */
export const DesktopEgressResultSchema = z.object({
  available: z.boolean(),
  added: z.array(z.string()).optional(),
  already: z.array(z.string()).optional(),
  cancelled: z.boolean().optional(),
  output: z.string().optional(),
  manual: z.string().optional(),
  problem: z.string().optional(),
})
export type DesktopEgressResult = z.infer<typeof DesktopEgressResultSchema>
