import { api } from "../api"
import { t } from "../i18n"
import { registerProjectMenuContext, registerProjectMenuItem } from "../project-menu/registry"

/**
 * The content editor in the Project menu (ADR 0010, ADR 0011): shown when the project is managed (its own database
 * and the site's API). The page itself is a lazy route (`/p/:id/content`).
 */
export function registerContentContributions(): void {
  registerProjectMenuContext({
    id: "content",
    provide: async (project) => {
      try {
        const status = await api.managed(project.id)
        return { contentAvailable: status.available === true && status.state === "on" }
      } catch {
        return { contentAvailable: false }
      }
    },
  })

  registerProjectMenuItem({
    id: "content",
    order: 5,
    label: () => t("studio.projectContent"),
    icon: "file-text",
    visible: (ctx) => ctx.contentAvailable === true,
    href: (ctx) => `/p/${encodeURIComponent(ctx.project.id)}/content`,
  })
}

registerContentContributions()
