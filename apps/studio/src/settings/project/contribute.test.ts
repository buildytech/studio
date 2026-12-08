import { beforeEach, describe, expect, mock, test } from "bun:test"
import {
  buildProjectMenuContext,
  projectMenuLabel,
  resetProjectMenuForTests,
  visibleProjectMenuItems,
  type ProjectRef,
} from "../../project-menu/registry"

let available = false
let domainsAvailable = false
let gitAvailable = false

mock.module("../../api", () => ({
  api: {
    managed: async () => ({ available }),
    domains: async () => ({ available: domainsAvailable }),
    gitAccounts: async () => ({ available: gitAvailable }),
  },
}))

const { registerProjectSettingsContributions } = await import("./contribute")

const project: ProjectRef = { id: "demo", name: "Demo" }

describe("project settings menu contributions", () => {
  beforeEach(() => {
    available = false
    domainsAvailable = false
    gitAvailable = false
    resetProjectMenuForTests()
    registerProjectSettingsContributions()
  })

  test("Project settings and Network & tools are always listed, with project hrefs", async () => {
    const ctx = await buildProjectMenuContext(project)
    const ids = visibleProjectMenuItems(ctx).map((i) => i.id)
    expect(ids).toEqual(["settings", "network"])
    expect(visibleProjectMenuItems(ctx).map((i) => i.href(ctx))).toEqual([
      "/p/demo/settings",
      "/p/demo/settings/network",
    ])
    expect(projectMenuLabel(visibleProjectMenuItems(ctx)[0]!, ctx)).toBe("Project settings")
    expect(projectMenuLabel(visibleProjectMenuItems(ctx)[1]!, ctx)).toBe("Network & tools")
    expect(ids).not.toContain("connect-agent")
  })

  test("Managed mode appears only when the cluster is available", async () => {
    available = true
    const ctx = await buildProjectMenuContext(project)
    const items = visibleProjectMenuItems(ctx)
    expect(items.map((i) => i.id)).toEqual(["settings", "network", "managed"])
    expect(items.at(-1)!.href(ctx)).toBe("/p/demo/settings/managed")
    expect(projectMenuLabel(items.at(-1)!, ctx)).toBe("Managed mode")
  })

  test("Domain & publish appears only when the host serves custom domains", async () => {
    domainsAvailable = true
    const ctx = await buildProjectMenuContext(project)
    const items = visibleProjectMenuItems(ctx)
    expect(items.map((i) => i.id)).toEqual(["settings", "network", "domain"])
    expect(items.at(-1)!.href(ctx)).toBe("/p/demo/settings/domain")
    expect(projectMenuLabel(items.at(-1)!, ctx)).toBe("Domain & publish")
  })

  test("Git appears only when the host has git accounts", async () => {
    gitAvailable = true
    const ctx = await buildProjectMenuContext(project)
    const items = visibleProjectMenuItems(ctx)
    expect(items.map((i) => i.id)).toEqual(["settings", "network", "git"])
    expect(items.at(-1)!.href(ctx)).toBe("/p/demo/settings/git")
    expect(projectMenuLabel(items.at(-1)!, ctx)).toBe("Git")
  })
})
