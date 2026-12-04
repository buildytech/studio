import type { SetupProgress } from "../host/types"
import { tprev } from "../i18n/preview"
import { buildStepLabel } from "../preview-card"

/**
 * What the ZIP import wait says while the host works (GET /projects/:id/status `setup`): the Rust toolchain, the
 * crates, the build with the crate it is on. Without a setup (an older host, a Go or Vite import) it is the plain step.
 */
export function importProgressText(setup: SetupProgress | null | undefined, base: string): { step: string; detail: string } {
  const line = (setup?.line ?? "").trim()
  switch (setup?.phase) {
    case "toolchain":
      return { step: tprev("import.toolchain"), detail: line }
    case "fetch":
      return { step: tprev("import.fetch"), detail: line }
    case "build": {
      const n = setup.compiled ?? 0
      return { step: n > 0 ? tprev("import.build", { count: n }) : tprev("import.buildStart"), detail: buildStepLabel(line) }
    }
    default:
      return { step: base, detail: "" }
  }
}
