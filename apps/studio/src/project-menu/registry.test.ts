import { describe, expect, test } from "bun:test"
import {
  buildProjectMenuContext,
  projectMenuItems,
  projectMenuLabel,
  registerProjectMenuContext,
  registerProjectMenuItem,
  resetProjectMenuForTests,
  visibleProjectMenuItems,
  type ProjectMenuItem,
  type ProjectRef,
} from "./registry"

const project: ProjectRef = { id: "p1", name: "Demo" }

const item = (over: Partial<ProjectMenuItem> & { id: string }): ProjectMenuItem => ({
  order: 10,
  label: over.id,
  visible: () => true,
  href: (ctx) => `/p/${ctx.project.id}/${over.id}`,
  ...over,
})

describe("project menu registry", () => {
  test("ids must be URL-safe; last write wins; items sort by order then id", () => {
    resetProjectMenuForTests()
    expect(() => registerProjectMenuItem(item({ id: "Bad Id" }))).toThrow("lowercase")
    registerProjectMenuItem(item({ id: "network", order: 20 }))
    registerProjectMenuItem(item({ id: "settings", order: 10 }))
    registerProjectMenuItem(item({ id: "managed", order: 20 }))
    expect(projectMenuItems().map((i) => i.id)).toEqual(["settings", "managed", "network"])
    registerProjectMenuItem(item({ id: "settings", order: 30, label: "General" }))
    expect(projectMenuItems().map((i) => i.id)).toEqual(["managed", "network", "settings"])
    expect(projectMenuLabel(projectMenuItems().at(-1)!, { project })).toBe("General")
  })

  test("visible() and href() see the project and feature context, never a missing item", () => {
    resetProjectMenuForTests()
    registerProjectMenuItem(item({ id: "settings" }))
    registerProjectMenuItem(
      item({
        id: "managed",
        order: 20,
        visible: (ctx) => ctx.managedAvailable === true,
        href: (ctx) => `/p/${ctx.project.id}/settings/managed`,
      }),
    )
    registerProjectMenuItem(
      item({
        id: "connect-agent",
        visible: () => false,
        href: () => "/broken",
      }),
    )
    const hidden = visibleProjectMenuItems({ project })
    expect(hidden.map((i) => i.id)).toEqual(["settings"])
    const shown = visibleProjectMenuItems({ project, managedAvailable: true })
    expect(shown.map((i) => i.id)).toEqual(["settings", "managed"])
    expect(shown[1]!.href({ project, managedAvailable: true })).toBe("/p/p1/settings/managed")
  })

  test("context providers fill keys; they cannot replace project", async () => {
    resetProjectMenuForTests()
    registerProjectMenuContext({
      id: "managed",
      provide: async (p) => ({ managedAvailable: p.id === "p1", project: { id: "other", name: "Nope" } }),
    })
    const ctx = await buildProjectMenuContext(project)
    expect(ctx.project).toEqual(project)
    expect(ctx.managedAvailable).toBe(true)
  })
})
