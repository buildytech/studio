import { describe, expect, test } from "bun:test"
import { render } from "solid-js/web"
import type { HarnessEntry, HarnessListing } from "@buildy/agent-contract"
import type { HostClient } from "../host/host-client"
import { HostProvider } from "../host/context"
import { HarnessView } from "./HarnessView"

const tick = async (n = 10) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}

const RULE = "---\ndescription: Svelte\nglobs: src/**/*.svelte\nalwaysApply: false\n---\nUse kit primitives.\n"

function fakeHost() {
  const files = new Map<string, string>([
    ["system:.buildy/host-notes.md", "NOTES {{toolchain}}"],
    ["repo:AGENTS.md", "# Agents"],
    ["repo:CLAUDE.md", "# Claude"],
    ["repo:.cursor/rules/03-svelte.mdc", RULE],
  ])
  const calls: string[] = []
  const entry = (key: string): HarnessEntry => {
    const [level, ...rest] = key.split(":")
    const path = rest.join(":")
    const kind = path.endsWith(".mdc") ? "rule" : path === ".buildy/host-notes.md" ? "notes" : "agents"
    return {
      path, level: level!, kind, bytes: files.get(key)!.length, default: kind === "notes" ? true : undefined,
      uses: kind === "rule"
        ? [{ runtime: "cursor-sdk", mode: "native" }, { runtime: "pi", mode: "skill", skill: "rule-03-svelte" }]
        : path === "CLAUDE.md"
          ? [{ runtime: "cursor-sdk", mode: "native" }, { runtime: "pi", mode: "none", note: "skipped: AGENTS.md present" }]
          : [{ runtime: "cursor-sdk", mode: "native" }, { runtime: "pi", mode: "native" }],
    }
  }
  const listing = (): HarnessListing => ({
    levels: [
      { id: "repo", inWorktree: true, inGit: true, inAgent: true, inArchive: true, available: true },
      { id: "private", inWorktree: true, inGit: false, inAgent: true, inArchive: true, available: true },
      { id: "system", inWorktree: false, inGit: false, inAgent: true, inArchive: false, available: true },
    ],
    runtimes: ["cursor-sdk", "pi"],
    files: [...files.keys()].map(entry),
    allowed: [],
  })
  const client = {
    harness: async () => listing(),
    readHarnessFile: async (_id: string, path: string, level: string) => ({ ...entry(`${level}:${path}`), content: files.get(`${level}:${path}`) ?? "" }),
    writeHarnessFile: async (_id: string, path: string, level: string, content: string) => {
      calls.push(`write ${level} ${path}`)
      files.set(`${level}:${path}`, content)
      return { ok: true, file: entry(`${level}:${path}`), commit: level === "repo" ? "abc1234" : undefined }
    },
    moveHarnessFile: async (_id: string, path: string, from: string, to: string) => {
      calls.push(`move ${path} ${from} ${to}`)
      files.set(`${to}:${path}`, files.get(`${from}:${path}`)!)
      files.delete(`${from}:${path}`)
      return { ok: true, file: entry(`${to}:${path}`) }
    },
    deleteHarnessFile: async () => ({ ok: true }),
    harnessPlan: async (_id: string, runtime: string) => runtime === "cursor-sdk"
      ? { runtime, prefix: "NOTES", systemAppend: "", skillDirs: [], skills: [], files: [] }
      : { runtime, prefix: "", systemAppend: "NOTES", skillDirs: [], skills: [{ name: "rule-03-svelte", description: "Svelte", from: ".cursor/rules/03-svelte.mdc", level: "repo" }], files: [] },
  } as unknown as HostClient
  return { client, files, calls }
}

async function mount() {
  const fake = fakeHost()
  const el = document.createElement("div")
  document.body.append(el)
  const dispose = render(() => <HostProvider client={fake.client}><HarnessView projectId="p1" /></HostProvider>, el)
  await tick()
  return { ...fake, el, dispose }
}

const buttonByText = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(text)) as HTMLButtonElement | undefined

describe("HarnessView", () => {
  test("lists the files by level: system first, then the repository", async () => {
    const { el, dispose } = await mount()
    const heads = [...el.querySelectorAll(".harness-group-name")].map((n) => n.textContent)
    expect(heads).toEqual(["System", "Repository", "Private"])
    const names = [...el.querySelectorAll(".harness-file-name")].map((n) => n.textContent)
    expect(names).toEqual([".buildy/host-notes.md", "AGENTS.md", "CLAUDE.md", "03-svelte.mdc"])
    dispose()
  })

  test("a rule: the form rewrites the frontmatter, the runtimes show the Pi skill, Save commits", async () => {
    const { el, calls, files, dispose } = await mount()
    buttonByText(el, "03-svelte.mdc")!.click()
    await tick()
    expect(el.querySelector(".harness-meta")!.textContent).toContain("becomes the skill rule-03-svelte")
    const always = el.querySelector(".harness-check input") as HTMLInputElement
    always.checked = true
    always.dispatchEvent(new Event("change", { bubbles: true }))
    await tick()
    expect(el.querySelector(".ws-dirty")).not.toBeNull()
    expect(el.querySelector(".harness-meta")!.textContent).toContain("Always: Cursor applies it")
    buttonByText(el, "Save")!.click()
    await tick()
    expect(calls).toContain("write repo .cursor/rules/03-svelte.mdc")
    expect(files.get("repo:.cursor/rules/03-svelte.mdc")).toContain("alwaysApply: true")
    expect(files.get("repo:.cursor/rules/03-svelte.mdc")).toContain("Use kit primitives.")
    expect(el.querySelector(".form-notice")!.textContent).toContain("abc1234")
    dispose()
  })

  test("warns when the host notes lack {{network}}, and shows that CLAUDE.md is skipped for Pi", async () => {
    const { el, dispose } = await mount()
    buttonByText(el, ".buildy/host-notes.md")!.click()
    await tick()
    expect(el.querySelector(".harness-meta")!.textContent).toContain("These notes have no {{network}} placeholder")
    buttonByText(el, "CLAUDE.md")!.click()
    await tick()
    expect(el.querySelector(".harness-meta")!.textContent).toContain("skipped: AGENTS.md present")
    dispose()
  })

  test("moving a file to another level and the plan of a runtime", async () => {
    const { el, calls, dispose } = await mount()
    buttonByText(el, "AGENTS.md")!.click()
    await tick()
    const levels = el.querySelector(".harness-levels")!
    const priv = [...levels.querySelectorAll("button")].find((b) => b.textContent === "Private") as HTMLButtonElement
    priv.click()
    await tick()
    expect(calls).toContain("move AGENTS.md repo private")
    buttonByText(el, "Show")!.click()
    await tick()
    expect(el.querySelector(".harness-plan")!.textContent).toContain("rule-03-svelte")
    const planSection = [...el.querySelectorAll(".harness-section")].find((n) => n.textContent?.includes("What the agent gets"))!
    const sel = planSection.querySelector("select") as HTMLSelectElement
    sel.value = "cursor-sdk"
    sel.dispatchEvent(new Event("change", { bubbles: true }))
    await tick()
    buttonByText(el, "Show")!.click()
    await tick()
    expect(el.querySelector(".harness-plan")!.textContent).toContain("Cursor has no system prompt from the harness")
    expect(el.querySelector(".harness-plan")!.textContent).not.toContain("Appended to the system prompt")
    dispose()
  })
})
