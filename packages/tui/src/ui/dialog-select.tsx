import { usePlugin } from "@opencode/plugin/tui"
import { CliRenderEvents, TextAttributes, type ScrollBoxRenderable } from "@opentui/core"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type JSX } from "solid-js"
import { getScrollAcceleration } from "../util/scroll"
import { useTerminalDimensions } from "../util/terminal-dimensions"
import { DIALOG_INSET, DIALOG_LIST_INSET, DialogHeader, DialogLayout } from "./dialog"

export function DialogSelect<T>(props: {
  title: string; current?: T; placeholder?: string; skipFilter?: boolean; renderFilter?: boolean
  onFilter?: (query: string) => void; emptyView?: JSX.Element; noMatchView?: JSX.Element; footer?: JSX.Element
  options: { value: T; title: string; titleView?: string; description?: string; onSelect: () => void }[]
}) {
  const ctx = usePlugin()
  const theme = ctx.theme.surface("dialog")
  const dimensions = useTerminalDimensions()
  const [selected, setSelected] = createSignal(0)
  const [filter, setFilter] = createSignal("")
  const flat = createMemo(() => props.options)
  const limit = () => Math.max(1, Math.floor(dimensions().height / 2) - 6)
  const acceleration = getScrollAcceleration()
  let scroll: ScrollBoxRenderable | undefined
  let selection: T | undefined

  function scrollToSelection(center: boolean) {
    if (!scroll || scroll.isDestroyed) return
    const target = scroll.getChildren()[selected()]
    if (!target) return
    const y = target.y - scroll.y
    if (center) scroll.scrollBy(y - Math.floor(scroll.height / 2))
    else if (y >= scroll.height) scroll.scrollBy(y - scroll.height + 1)
    else if (y < 0) scroll.scrollBy(y)
  }

  createEffect(on([flat, filter, () => props.current, limit], ([options, query, current], previous) => {
    if (!previous || query !== previous[1] || current !== previous[2]) {
      selection = query ? undefined : current
    }
    if (!options.length) return
    const next = Math.max(0, options.findIndex(option => option.value === selection))
    setSelected(next)
    // Keep the intended selection while the previous query's rows are still visible.
    if (options !== previous?.[0]) selection = options[next].value
    const reveal = () => {
      if (selected() === next) scrollToSelection(true)
    }
    ctx.renderer.once(CliRenderEvents.FRAME, reveal)
    ctx.renderer.requestRender()
    onCleanup(() => ctx.renderer.off(CliRenderEvents.FRAME, reveal))
  }))

  function moveTo(next: number, center = false) {
    const option = flat()[next]
    if (!option) return
    selection = option.value
    setSelected(next)
    scrollToSelection(center)
  }

  function move(delta: number) {
    const count = flat().length
    const next = selected() + delta
    moveTo(next < 0 ? count - 1 : next >= count ? 0 : next, true)
  }

  ctx.keymap.layer(() => ({ mode: "modal", commands: [
    { id: "dialog.select.prev", title: "Previous item", run: () => move(-1) },
    { id: "dialog.select.next", title: "Next item", run: () => move(1) },
    { id: "dialog.select.page_up", title: "Page up", run: () => move(-10) },
    { id: "dialog.select.page_down", title: "Page down", run: () => move(10) },
    { id: "dialog.select.home", title: "First item", run: () => moveTo(0) },
    { id: "dialog.select.end", title: "Last item", run: () => moveTo(flat().length - 1) },
    { id: "dialog.select.submit", title: "Select item", run: () => flat()[selected()]?.onSelect() },
  ] }))

  return (
    <DialogLayout header={
      <box paddingX={DIALOG_LIST_INSET - DIALOG_INSET}>
        <DialogHeader title={props.title} />
        <Show when={props.renderFilter !== false}>
          <box paddingTop={1}>
            <input
              focused
              ref={input => { input.traits = { status: "FILTER" } }}
              placeholder={props.placeholder ?? "Search"}
              placeholderColor={theme.text.muted}
              focusedBackgroundColor={theme.background.formfield.focused}
              focusedTextColor={theme.text.formfield.focused}
              cursorColor={theme.text.formfield.focused}
              onInput={query => {
                setFilter(query)
                props.onFilter?.(query)
              }}
            />
          </box>
        </Show>
      </box>
    }>
      <box marginLeft={-DIALOG_INSET} marginRight={-DIALOG_INSET}>
        <Show when={flat().length} fallback={filter() ? props.noMatchView : props.emptyView}>
          <scrollbox
            ref={node => { scroll = node }}
            paddingLeft={1}
            paddingRight={1}
            scrollbarOptions={{ visible: false }}
            scrollAcceleration={acceleration}
            maxHeight={Math.min(flat().length, limit())}
          >
            <For each={flat()}>
              {(option, index) => {
                const active = () => index() === selected()
                const current = () => option.value === props.current
                const color = () => active() ? theme.text.action.primary.focused
                  : current() ? theme.text.formfield.selected : theme.text.base
                return (
                  <box
                    flexDirection="row"
                    flexShrink={0}
                    paddingLeft={current() ? DIALOG_LIST_INSET - 3 : DIALOG_LIST_INSET - 1}
                    paddingRight={DIALOG_LIST_INSET - 1}
                    gap={1}
                    backgroundColor={active() ? theme.background.action.primary.focused : undefined}
                    onMouseMove={() => { if (!active()) moveTo(index()) }}
                    onMouseDown={() => moveTo(index())}
                    onMouseUp={() => option.onSelect()}
                  >
                    <Show when={current()}><text flexShrink={0} fg={color()}>●</text></Show>
                    <text flexGrow={1} fg={color()} attributes={active() ? TextAttributes.BOLD : undefined}
                      overflow="hidden" wrapMode="none">
                      {option.titleView ?? (option.title.length > 61 ? option.title.slice(0, 60) + "…" : option.title)}
                      <Show when={option.description}>
                        <span style={{ fg: active() ? color() : theme.text.muted }}>{" " + option.description}</span>
                      </Show>
                    </text>
                  </box>
                )
              }}
            </For>
          </scrollbox>
        </Show>
      </box>
      <Show when={props.footer}>
        <box paddingX={DIALOG_LIST_INSET - DIALOG_INSET}>{props.footer}</box>
      </Show>
    </DialogLayout>
  )
}
