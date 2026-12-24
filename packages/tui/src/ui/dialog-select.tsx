import { usePlugin } from "@opencode/plugin/tui"
import { createEffect, createSignal, For, Show, type JSX } from "solid-js"

export function DialogSelect<T>(props: {
  title: string; current?: T; placeholder?: string; skipFilter?: boolean; renderFilter?: boolean
  onFilter?: (query: string) => void; emptyView?: JSX.Element; noMatchView?: JSX.Element; footer?: JSX.Element
  options: { value: T; title: string; titleView?: string; description?: string; onSelect: () => void }[]
}) {
  const ctx = usePlugin()
  const theme = ctx.theme.surface("dialog")
  const [index, setIndex] = createSignal(0)
  createEffect(() => setIndex(Math.max(0, props.options.findIndex(o => o.value === props.current))))
  function move(delta: number) {
    const n = props.options.length
    if (n) setIndex(i => (i + n + delta) % n)
  }
  ctx.keymap.layer(() => ({ mode: "modal", commands: [
    { bind: "up", title: "Previous", run: () => move(-1) },
    { bind: "down", title: "Next", run: () => move(1) },
    { bind: "return", title: "Choose", run: () => props.options[index()]?.onSelect() },
  ] }))
  const start = () => Math.max(0, Math.min(props.options.length - 10, index() - 5))
  return <box paddingX={2} gap={1}>
    <text fg={theme.text.base}>{props.title}</text>
    <Show when={props.onFilter}><input focused placeholder={props.placeholder} onInput={props.onFilter} /></Show>
    <box>
      <For each={props.options.slice(start(), start() + 10)} fallback={props.emptyView}>
        {(item, i) => <text truncate fg={theme.text.base} bg={index() === start() + i() ? theme.hue.accent[600] : undefined}
          onMouseUp={() => item.onSelect()}>{item.title}  {item.description ?? ""}</text>}
      </For>
    </box>
    {props.footer}
  </box>
}
