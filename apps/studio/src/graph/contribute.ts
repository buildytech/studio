import { t } from "../i18n"
import { registerProjectMenuItem } from "../project-menu/registry"

/**
 * The site graph in the Project menu (ADR 0010, ADR 0012): shown when the project is managed, like the content
 * editor (it reads `contentAvailable` from the content contribution's context). The page is a lazy route
 * (`/p/:id/graph`).
 */
export function registerGraphContributions(): void {
  registerProjectMenuItem({
    id: "graph",
    order: 6,
    label: () => t("studio.projectGraph"),
    icon: "share",
    visible: (ctx) => ctx.contentAvailable === true,
    href: (ctx) => `/p/${encodeURIComponent(ctx.project.id)}/graph`,
  })
}

registerGraphContributions()
