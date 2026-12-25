import { usePlugin } from "@opencode/plugin/tui"
import type { ScrollConfig } from "./util/scroll"

export type DiffSource = "branch" | "committed" | "working" | "turn"
export type DiffPreferences = {
  tree?: boolean
  treeWidth?: number | null
  single?: boolean
  view?: "split" | "unified" | "auto"
  fullscreen?: boolean
}
type Preferences = ScrollConfig & {
  diffs?: DiffPreferences & { source?: DiffSource }
}

export function useConfig() {
  const [data, update] = usePlugin().storage.store<Preferences>("preferences", { initial: {} })
  return { data, update }
}
