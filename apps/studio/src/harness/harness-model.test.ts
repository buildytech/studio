import { describe, expect, test } from "bun:test"
import type { HarnessEntry, HarnessLevelInfo } from "@buildy/agent-contract"
import { displayName, groupByLevel, missingNetworkPlaceholder, newFileContent, parseGlobsInput, parseRule, ruleMode, useNoteKey, withRule } from "./harness-model"

const level = (id: string, available = true): HarnessLevelInfo => ({ id, inWorktree: id !== "system", inGit: id === "repo", inAgent: true, inArchive: id !== "system", available })
const entry = (level: string, path: string, kind: HarnessEntry["kind"]): HarnessEntry => ({ level, path, kind, bytes: 1, uses: [] })

describe("harness model", () => {
  test("groups by level: system first, then repo and private, later levels after them", () => {
    const groups = groupByLevel(
      [level("repo"), level("private"), level("manual", false), level("system")],
      [entry("repo", ".cursor/rules/b.mdc", "rule"), entry("repo", "AGENTS.md", "agents"), entry("system", ".buildy/host-notes.md", "notes"), entry("private", "CLAUDE.md", "agents")],
    )
    expect(groups.map((g) => g.level.id)).toEqual(["system", "repo", "private", "manual"])
    expect(groups[1]!.files.map((f) => f.path)).toEqual(["AGENTS.md", ".cursor/rules/b.mdc"])
    expect(groups[3]!.files).toEqual([])
  })

  test("display names", () => {
    expect(displayName({ path: ".cursor/skills/kit/SKILL.md", kind: "skill" })).toBe("kit")
    expect(displayName({ path: ".cursor/rules/ui/forms.mdc", kind: "rule" })).toBe("ui/forms.mdc")
    expect(displayName({ path: "AGENTS.md", kind: "agents" })).toBe("AGENTS.md")
  })

  test("parses the rule forms the host parses", () => {
    expect(parseRule("---\ndescription: Svelte\nglobs: src/**/*.svelte, src/**/*.ts\nalwaysApply: false\n---\nbody")).toEqual({
      description: "Svelte", globs: ["src/**/*.svelte", "src/**/*.ts"], alwaysApply: false, body: "body",
    })
    expect(parseRule("---\nglobs:\n  - a/*.go\n  - b/*.go\n---\nx").globs).toEqual(["a/*.go", "b/*.go"])
    expect(parseRule("---\nglobs: [\"*.css\", '*.scss']\n---\nx").globs).toEqual(["*.css", "*.scss"])
    expect(ruleMode(parseRule("---\nalwaysApply: true\n---\n"))).toBe("always")
    expect(ruleMode(parseRule("---\ndescription: d\n---\n"))).toBe("description")
    expect(ruleMode(parseRule("plain"))).toBe("manual")
  })

  test("rewrites the frontmatter from the form and keeps the body and other keys", () => {
    const src = "---\ndescription: Old\nglobs:\n  - a/*.go\nalwaysApply: false\nowner: me\n---\n# Body\n"
    const next = withRule(src, { description: "New: forms", globs: ["src/forms/**", "*.svelte"], alwaysApply: true })
    expect(next).toBe("---\ndescription: \"New: forms\"\nglobs: src/forms/**, *.svelte\nalwaysApply: true\nowner: me\n---\n# Body\n")
    const back = parseRule(next)
    expect(back.description).toBe("New: forms")
    expect(back.globs).toEqual(["src/forms/**", "*.svelte"])
    expect(withRule("just text", { description: "D", globs: [], alwaysApply: false })).toBe("---\ndescription: D\nglobs: \nalwaysApply: false\n---\njust text")
  })

  test("globs input and new file defaults", () => {
    expect(parseGlobsInput("a/**, b/*.ts\n c ")).toEqual(["a/**", "b/*.ts", "c"])
    expect(newFileContent(".cursor/rules/x.mdc")).toContain("alwaysApply: false")
    expect(newFileContent(".cursor/skills/kit/SKILL.md")).toContain("name: kit")
    expect(newFileContent("NOTES.md")).toBe("")
  })

  test("host notes without {{network}} and the CLAUDE.md skip note", () => {
    expect(missingNetworkPlaceholder("NOTES {{toolchain}}")).toBe(true)
    expect(missingNetworkPlaceholder("x {{network}} y")).toBe(false)
    expect(useNoteKey("skipped: AGENTS.md present")).toBe("note.claudeSkipped")
    expect(useNoteKey("other")).toBeNull()
  })
})
