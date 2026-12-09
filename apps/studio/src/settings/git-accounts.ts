import type { GitAccount, GitAccountsInfo, GitProvider } from "../host/types"

/** How long Settings > Git accounts waits for the host before it shows an error with Retry. */
export const GIT_LOAD_TIMEOUT_MS = 20_000

/** A promise that rejects after `ms` when `p` has not settled (a request that never answers must not load forever). */
export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    p.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")
// An unknown provider id is kept as it is (shown as-is); the type only names the known ones.
const providerId = (v: unknown): GitProvider["id"] => (typeof v === "string" && v ? v : "github") as GitProvider["id"]
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

/**
 * The git accounts answer as the section renders it. A field of another type (a missing `accounts`, `scopes: null`)
 * used to throw while rendering, and Solid then left the "Loading…" fallback on screen with no error. Now such an
 * answer is repaired (lists become lists, strings become strings) and `problem` names what was odd, so the section
 * always ends in data or a visible error.
 */
export function normalizeGitAccounts(raw: unknown): { info: GitAccountsInfo; problem: string } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      info: { available: false, providers: [], accounts: [] },
      problem: "unreadable",
    }
  }
  const o = raw as Record<string, unknown>
  let problem = ""
  const providers: GitProvider[] = []
  if (Array.isArray(o.providers)) {
    for (const p of o.providers) {
      if (p && typeof p === "object" && typeof (p as GitProvider).id === "string") {
        const q = p as Record<string, unknown>
        providers.push({ ...(q as unknown as GitProvider), id: providerId(q.id), label: str(q.label) || (q.id as string), tokenUrl: str(q.tokenUrl), tokenHelp: str(q.tokenHelp) })
      } else problem = "providers"
    }
  } else if (o.providers !== undefined) problem = "providers"
  const accounts: GitAccount[] = []
  if (Array.isArray(o.accounts)) {
    for (const a of o.accounts) {
      if (a && typeof a === "object" && typeof (a as GitAccount).id === "string") {
        const q = a as Record<string, unknown>
        const acc = { ...(q as unknown as GitAccount) }
        acc.provider = providerId(q.provider)
        acc.login = str(q.login)
        acc.name = str(q.name)
        acc.token = str(q.token)
        acc.scopes = strList(q.scopes)
        if (q.note !== undefined && typeof q.note !== "string") delete acc.note
        if (q.expiresAt !== undefined && typeof q.expiresAt !== "string") delete acc.expiresAt
        if (q.checkError !== undefined && typeof q.checkError !== "string") delete acc.checkError
        accounts.push(acc)
      } else problem = "accounts"
    }
  } else {
    problem = "accounts"
  }
  const info: GitAccountsInfo = { available: o.available === true, providers, accounts }
  if (typeof o.reason === "string") info.reason = o.reason
  if (typeof o.error === "string" && o.error) problem = problem || o.error
  return { info, problem }
}

/** The egress detail of a failed provider call (ADR 0026): hosts to allow and why. */
export type EgressNeed = { hosts: string[]; reason: string }

/** Reads `{ code: "egress_blocked", egress: { hosts, reason } }` from an error (ApiError carries the body). */
export function egressNeedOf(e: unknown): EgressNeed | null {
  const body = (e as { body?: unknown } | null)?.body ?? e
  if (!body || typeof body !== "object") return null
  const b = body as Record<string, unknown>
  if (b.code !== "egress_blocked" || !b.egress || typeof b.egress !== "object") return null
  const eg = b.egress as Record<string, unknown>
  const hosts = strList(eg.hosts)
  if (hosts.length === 0) return null
  return { hosts, reason: str(eg.reason) }
}
