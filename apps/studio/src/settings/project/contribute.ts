import { api } from "../../api"
import { t } from "../../i18n"
import {
  registerProjectMenuContext,
  registerProjectMenuItem,
} from "../../project-menu/registry"

/**
 * Project-settings contributions to the project toolbar menu (ADR 0010).
 * The app shell does not import this module; the composition root does
 * (`src/contributions.ts`). A new section registers itself here (or in its
 * own feature file) and is imported from that root — not from ProjectMenu.
 */
export function registerProjectSettingsContributions(): void {
  registerProjectMenuItem({
    id: "settings",
    order: 10,
    label: () => t("studio.projectSettings"),
    icon: "sliders",
    visible: () => true,
    href: (ctx) => `/p/${encodeURIComponent(ctx.project.id)}/settings`,
  })

  registerProjectMenuItem({
    id: "network",
    order: 20,
    label: () => t("studio.projectNetwork"),
    icon: "globe",
    visible: () => true,
    href: (ctx) => `/p/${encodeURIComponent(ctx.project.id)}/settings/network`,
  })

  registerProjectMenuContext({
    id: "managed",
    provide: async (project) => {
      try {
        const status = await api.managed(project.id)
        return { managedAvailable: status.available === true }
      } catch {
        return { managedAvailable: false }
      }
    },
  })

  registerProjectMenuItem({
    id: "managed",
    order: 30,
    label: () => t("studio.projectManaged"),
    icon: "database",
    visible: (ctx) => ctx.managedAvailable === true,
    href: (ctx) => `/p/${encodeURIComponent(ctx.project.id)}/settings/managed`,
  })

  registerProjectMenuContext({
    id: "domains",
    provide: async (project) => {
      try {
        const d = await api.domains(project.id)
        return { domainsAvailable: d.available === true }
      } catch {
        return { domainsAvailable: false }
      }
    },
  })

  registerProjectMenuItem({
    id: "domain",
    order: 40,
    label: () => t("studio.projectDomain"),
    icon: "external-link",
    visible: (ctx) => ctx.domainsAvailable === true,
    href: (ctx) => `/p/${encodeURIComponent(ctx.project.id)}/settings/domain`,
  })

  registerProjectMenuContext({
    id: "git",
    provide: async () => {
      try {
        const g = await api.gitAccounts()
        return { gitAvailable: g.available === true }
      } catch {
        return { gitAvailable: false }
      }
    },
  })

  registerProjectMenuItem({
    id: "git",
    order: 50,
    label: () => t("studio.projectGit"),
    icon: "git-branch",
    visible: (ctx) => ctx.gitAvailable === true,
    href: (ctx) => `/p/${encodeURIComponent(ctx.project.id)}/settings/git`,
  })
}

registerProjectSettingsContributions()
