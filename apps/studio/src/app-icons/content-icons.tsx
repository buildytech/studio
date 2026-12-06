/**
 * Icon zone of the content editor (ADR 0011): the Lucide glyphs it uses, imported one by one; this module loads with
 * the lazy Content route only.
 */
import { For, type JSX } from "solid-js"
import { Dynamic } from "solid-js/web"
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  Globe,
  History,
  Image,
  LoaderCircle,
  LocateFixed,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Share2,
  Search,
  SendHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
  type IconNode,
} from "lucide"
import { LucideIcon as Frame } from "../compose"

const GLYPHS = {
  "arrow-left": ArrowLeft,
  bell: Bell,
  check: Check,
  "chevron-down": ChevronDown,
  "external-link": ExternalLink,
  "file-text": FileText,
  globe: Globe,
  history: History,
  image: Image,
  loader: LoaderCircle,
  fit: LocateFixed,
  pin: Pin,
  "pin-off": PinOff,
  plus: Plus,
  graph: Share2,
  restore: RotateCcw,
  search: Search,
  send: SendHorizontal,
  sparkles: Sparkles,
  trash: Trash2,
  upload: Upload,
  x: X,
} satisfies Record<string, IconNode>

export type ContentIconName = keyof typeof GLYPHS

export function ContentIcon(props: { name: ContentIconName; size?: number; class?: string }): JSX.Element {
  return (
    <Frame class={props.class} data-icon={props.name}>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={props.size ?? 16} height={props.size ?? 16} fill="none"
        stroke="currentColor" stroke-width={2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <For each={GLYPHS[props.name]}>{([tag, attrs]) => <Dynamic component={tag} {...attrs} />}</For>
      </svg>
    </Frame>
  )
}
