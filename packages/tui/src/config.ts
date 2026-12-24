import { usePlugin } from "@opencode/plugin/tui"
import type { ScrollConfig } from "./util/scroll"

export type DiffSource = "branch" | "committed" | "working" | "turn"
type Preferences = ScrollConfig & {
  diffs?: { source?: DiffSource; tree?: boolean; single?: boolean; view?: "split" | "unified" | "auto"; fullscreen?: boolean }
}

export function useConfig() {
  const [data, update] = usePlugin().storage.store<Preferences>("preferences", { initial: {} })
  return { data, update }
}
