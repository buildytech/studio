import { describe, expect, mock, test } from "bun:test"

let accountsAnswer: unknown = {}
let accountsImpl: () => Promise<unknown> = async () => structuredClone(accountsAnswer)
const egressCalls: unknown[] = []
let egressImpl: (input: unknown) => Promise<unknown> = async () => ({ available: true, added: [] })

mock.module("../api", () => ({
  api: {
    gitAccounts: () => accountsImpl(),
    addGitAccount: () => accountsImpl(),
    checkGitAccount: () => accountsImpl(),
    deleteGitAccount: () => accountsImpl(),
    projectGit: async () => ({ available: true, binding: null }),
    desktopEgressAllow: (input: unknown) => {
      egressCalls.push(input)
      return egressImpl(input)
    },
  },
}))

const settle = async (ms = 0) => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, ms))
}
const providers = [{ id: "gitverse", label: "GitVerse", tokenUrl: "https://gitverse.ru/settings/tokens", tokenHelp: "x" }]
const acc = { id: "a1", provider: "gitverse", login: "", name: "", scopes: [], token: "\u2022\u2022\u2022\u2022cdef", createdAt: "", checkedAt: "" }

async function mountSettings() {
  const { render } = await import("solid-js/web")
  const Git = (await import("./sections/Git")).default
  const host = document.createElement("div")
  document.body.append(host)
  const dispose = render(() => <Git />, host)
  await settle()
  return { host, dispose }
}

describe("Settings > Git accounts never hangs on Loading", () => {
  test("a GitVerse account without a login and scopes null is shown", async () => {
    accountsImpl = async () => ({ available: true, providers, accounts: [{ ...acc, scopes: null }] })
    const { host, dispose } = await mountSettings()
    expect(host.textContent).not.toContain("Loading")
    expect(host.querySelector("[data-git-account]")).not.toBeNull()
    dispose()
    host.remove()
  })

  test("an answer without accounts shows the list area, not Loading", async () => {
    accountsImpl = async () => ({ available: true, providers })
    const { host, dispose } = await mountSettings()
    expect(host.querySelector("[data-git-loading]")).toBeNull()
    expect(host.querySelector("[data-git-problem]")).not.toBeNull()
    dispose()
    host.remove()
  })

  test("a failed request shows the error and Retry loads again", async () => {
    let n = 0
    accountsImpl = async () => {
      n++
      if (n === 1) throw new Error("HTTP 502")
      return { available: true, providers, accounts: [acc] }
    }
    const { host, dispose } = await mountSettings()
    expect(host.querySelector("[data-git-error]")!.textContent).toContain("HTTP 502")
    expect(host.querySelector("[data-git-loading]")).toBeNull()
    host.querySelector<HTMLButtonElement>("[data-git-retry]")!.click()
    await settle()
    expect(host.querySelector("[data-git-account]")).not.toBeNull()
    dispose()
    host.remove()
  })

  test("a request that never settles ends in a timeout error with Retry", async () => {
    const mod = await import("./git-accounts")
    accountsImpl = () => new Promise(() => {})
    const { host, dispose } = await mountSettings()
    expect(host.querySelector("[data-git-loading]")).not.toBeNull()
    await new Promise((r) => setTimeout(r, mod.GIT_LOAD_TIMEOUT_MS + 200))
    expect(host.querySelector("[data-git-loading]")).toBeNull()
    expect(host.querySelector("[data-git-error]")).not.toBeNull()
    expect(host.querySelector("[data-git-retry]")).not.toBeNull()
    dispose()
    host.remove()
  }, 30_000)

  test("egress blocked on add: offers Allow hosts, the desktop app applies it", async () => {
    const { ApiError } = await import("../chat/banner")
    accountsImpl = async () => {
      throw new ApiError(400, "The token was not saved: GitVerse is not reachable: connection refused", {
        error: "x",
        code: "egress_blocked",
        egress: { hosts: ["gitverse.ru", "api.gitverse.ru"], reason: "git:gitverse" },
      })
    }
    egressImpl = async () => ({ available: true, added: ["gitverse.ru", "api.gitverse.ru"] })
    const { host, dispose } = await mountSettings()
    const btn = host.querySelector<HTMLButtonElement>("[data-egress-allow]")
    expect(btn).not.toBeNull()
    expect(btn!.textContent).toContain("gitverse.ru, api.gitverse.ru")
    btn!.click()
    await settle()
    expect(egressCalls).toEqual([{ hosts: ["gitverse.ru", "api.gitverse.ru"], reason: "git:gitverse" }])
    expect(host.querySelector("[data-egress-allowed]")).not.toBeNull()
    dispose()
    host.remove()
  })
})
