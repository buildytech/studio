import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

const FEATURE_IMPORT = /from\s+["'][^"']*settings\/project/

describe("shell boundary (ADR 0010)", () => {
  test("the app shell and the generic menu do not import feature modules", () => {
    const studio = readFileSync(join(root, "Studio.tsx"), "utf8")
    const menu = readFileSync(join(root, "project-menu/ProjectMenu.tsx"), "utf8")
    const registry = readFileSync(join(root, "project-menu/registry.ts"), "utf8")
    for (const [name, src] of [
      ["Studio.tsx", studio],
      ["ProjectMenu.tsx", menu],
      ["registry.ts", registry],
    ] as const) {
      expect(src, name).not.toMatch(FEATURE_IMPORT)
    }
    expect(studio).toContain("ProjectMenu")
    expect(studio).not.toContain("data-project-settings")
    expect(studio).not.toContain('t("studio.projectSettings")')
  })
})
