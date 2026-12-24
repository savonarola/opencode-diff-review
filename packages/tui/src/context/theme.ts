import { usePlugin } from "@opencode/plugin/tui"
import { generateSyntax } from "@opencode/theme/tui"
import { createMemo, onCleanup } from "solid-js"

export const useTheme = () => usePlugin().theme
export function useThemes() {
  const { theme, renderer } = usePlugin()
  const currentSyntax = createMemo(() => {
    const syntax = generateSyntax(theme, renderer.nativeScene)
    onCleanup(() => void renderer.idle().then(() => syntax.destroy()))
    return syntax
  })
  return { currentSyntax }
}
