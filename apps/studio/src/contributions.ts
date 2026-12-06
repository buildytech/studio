/**
 * Composition root for VS Code-style contributions (ADR 0010).
 *
 * The app shell (Studio, the toolbar slot, ProjectMenu) must not import features.
 * Feature modules register their project-menu entries here. Add a new item by
 * registering it in the feature and importing that module below — do not edit
 * ProjectMenu.tsx or Studio.tsx.
 */
import "./settings/project/contribute"
import "./content/contribute"
import "./graph/contribute"
