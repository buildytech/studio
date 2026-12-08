import { describe, expect, mock, test } from "bun:test"
import type { GitAccountsInfo, ProjectGitInfo } from "../host/types"

const providers: GitAccountsInfo["providers"] = [
  { id: "github", label: "GitHub", tokenUrl: "https://github.com/settings/tokens", tokenHelp: "repo scope" },
  { id: "gitverse", label: "GitVerse", tokenUrl: "https://gitverse.ru/settings/tokens", tokenHelp: "repo rights" },
  { id: "gitlab", label: "GitLab", baseUrl: true, tokenUrl: "https://gitlab.com/", tokenHelp: "api scope" },
]
let accounts: GitAccountsInfo = { available: true, providers, accounts: [] }
let project: ProjectGitInfo = { available: true, binding: null }
const calls: string[] = []

mock.module("../api", () => ({
  api: {
    gitAccounts: async () => structuredClone(accounts),
    addGitAccount: async (provider: string, token: string) => {
      calls.push(`add ${provider} ${token.length}`)
      accounts = {
        ...accounts,
        accounts: [{ id: "a1", provider: "github", login: "octo", name: "Octo", scopes: ["repo"], token: "\u2022\u2022\u2022\u2022cdef", createdAt: "", checkedAt: "" }],
      }
      return structuredClone(accounts)
    },
    checkGitAccount: async () => structuredClone(accounts),
    deleteGitAccount: async () => {
      calls.push("delete")
      accounts = { ...accounts, accounts: [] }
      return structuredClone(accounts)
    },
    projectGit: async () => structuredClone(project),
    gitRepos: async () => ({ repos: [{ fullName: "octo-org/site", cloneUrl: "", private: true, defaultBranch: "trunk" }] }),
    createGitRepo: async (_a: string, name: string) => ({ repo: { fullName: `octo/${name}`, cloneUrl: "", private: true } }),
    bindGit: async (_id: string, b: { repo: string; branch: string }) => {
      calls.push(`bind ${b.repo} ${b.branch}`)
      project = {
        available: true,
        binding: { account: "a1", accountLogin: "octo", provider: "github", repo: b.repo, url: "", branch: b.branch, authorName: "", authorEmail: "", boundAt: "" },
        status: { synced: "", localChanged: true, remoteExists: false, remoteChanged: false },
      }
      return structuredClone(project)
    },
    gitPush: async () => {
      calls.push("push")
      project = { ...project, status: { synced: "abc", localChanged: false, remoteChanged: false, lastCommit: { sha: "abcdef1234567", subject: "First", author: "octo", date: "today" } }, push: { sha: "abcdef1234567", noChange: false, excluded: [".env"] } }
      return structuredClone(project)
    },
    gitPull: async () => {
      calls.push("pull")
      throw new Error("both sides changed")
    },
    gitDeploy: async () => structuredClone(project),
    unbindGit: async () => structuredClone(project),
    domains: async () => ({ site: { state: "off" } }),
  },
}))

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => {
  for (let i = 0; i < 8; i++) await tick()
}
const type = (el: HTMLInputElement, v: string) => {
  el.value = v
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

describe("Git accounts and Project settings > Git", () => {
  test("add an account: the token leaves the form, only a masked hint is shown", async () => {
    const { render } = await import("solid-js/web")
    const Git = (await import("./sections/Git")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Git />, host)
    await settle()
    expect(host.querySelector("[data-git-none]")).not.toBeNull()
    const input = host.querySelector<HTMLInputElement>("[data-git-token-input]")!
    expect(input.type).toBe("password")
    type(input, "ghp_secret_value_cdef")
    await settle()
    host.querySelector<HTMLButtonElement>("[data-git-add]")!.click()
    await settle()
    expect(calls).toContain("add github 21")
    expect(input.value).toBe("")
    expect(host.querySelector("[data-git-account]")!.textContent).toContain("GitHub: octo")
    expect(host.textContent).not.toContain("ghp_secret_value")
    expect(host.querySelector("[data-git-token]")!.textContent).toContain("\u2022\u2022\u2022\u2022cdef")
    host.remove()
  })

  test("bind a repository, push, and a refused pull is reported", async () => {
    const { render } = await import("solid-js/web")
    const GitProject = (await import("./project/Git")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <GitProject projectId="p1" />, host)
    await settle()
    host.querySelector<HTMLButtonElement>("[data-git-load-repos]")!.click()
    await settle()
    expect(host.querySelector<HTMLInputElement>("[data-git-repo]")!.value).toBe("octo-org/site")
    expect(host.querySelector<HTMLInputElement>("[data-git-branch]")!.value).toBe("trunk")
    host.querySelector<HTMLButtonElement>("[data-git-bind-button]")!.click()
    await settle()
    expect(calls).toContain("bind octo-org/site trunk")
    expect(host.querySelector("[data-git-local-changed]")).not.toBeNull()
    host.querySelector<HTMLButtonElement>("[data-git-push]")!.click()
    await settle()
    expect(host.querySelector("[data-git-last-commit]")!.textContent).toContain("abcdef1234")
    expect(host.querySelector("[data-git-notice]")!.textContent).toContain("1")
    host.querySelector<HTMLButtonElement>("[data-git-pull]")!.click()
    await settle()
    expect(host.querySelector("[data-git-error]")!.textContent).toContain("both sides changed")
    host.remove()
  })

  test("repository input check and section visibility", async () => {
    const { plausibleRepo } = await import("./project/Git")
    expect(plausibleRepo("octo/site")).toBe(true)
    expect(plausibleRepo("https://gitverse.ru/org/site")).toBe(true)
    expect(plausibleRepo("site")).toBe(false)
    expect(plausibleRepo("https://x")).toBe(false)
    const { visibleSections } = await import("./ProjectSettingsPage")
    expect(visibleSections(false, false, true).map((s) => s.id)).toEqual(["network", "git", "variables"])
  })
})
