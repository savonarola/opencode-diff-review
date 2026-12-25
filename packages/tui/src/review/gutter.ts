import type { CliRenderer, CodeRenderable, DiffRenderable, LineNumberRenderable, MouseEvent } from "@opentui/core"
import { onCleanup } from "solid-js"
import type { Review } from "./controller"
import { anchor, isActive, marker, type Point } from "./model"

function gutters(node: DiffRenderable) {
  return node.getChildren().filter((child): child is LineNumberRenderable => "getLineNumbers" in child)
}

function sideOf(node: DiffRenderable, gutter: LineNumberRenderable, row: number) {
  if (node.view === "split") return gutters(node)[0] === gutter ? "old" : "new"
  return gutter.getLineSigns().get(row)?.after?.endsWith("-") ? "old" : "new"
}

export function hit(node: DiffRenderable, x: number, y: number): Point | undefined {
  for (const gutter of gutters(node)) {
    const code = gutter.getChildren().find((child): child is CodeRenderable => "lineInfo" in child)
    if (!code || x < gutter.x || x >= code.x || y < code.y || y >= code.y + code.height) continue
    const row = code.lineInfo.lineSources[y - code.y]
    const line = gutter.getLineNumbers().get(row)
    if (line !== undefined) return { line, side: sideOf(node, gutter, row) }
  }
}

export function attach(node: DiffRenderable, review: Review, file: string, renderer: CliRenderer) {
  let start: Point | undefined
  node.onMouseDown = event => {
    start = event.button === 0 ? hit(node, event.x, event.y) : undefined
    if (start) event.stopPropagation()
  }
  const finish = (event: MouseEvent) => {
    if (!start) return
    const a = start
    start = undefined
    const b = hit(node, event.x, event.y)
    if (!b) return
    event.stopPropagation()
    const target = anchor(file, node.diff, a, b)
    if (!target) return
    const existing = review.comments().find(c => !c.orphaned && c.file === file && c.side === a.side &&
      c.line === target.line && c.end === target.end && c.snippet === target.snippet)
    if (existing) void review.manage(existing)
    else void review.edit(target)
  }
  node.onMouseUp = finish
  node.onMouseDragEnd = finish

  // DiffRenderable replaces its line maps on reflow. Reapply markers only when
  // those maps or the set of pending anchors change.
  const previous = node.onLifecyclePass
  let version = ""
  let seen = new WeakSet<Map<number, number>>()
  const restore = new Map<LineNumberRenderable, () => void>()
  node.onLifecyclePass = () => {
    previous?.()
    const comments = review.comments()
    if (!comments.length && !version) return
    const relevant = comments.filter(c => !c.orphaned && c.file === file)
    const key = relevant.map(c => `${c.id}:${c.line}:${marker(c)}`).join(",")
    if (key !== version) {
      restore.forEach(fn => fn())
      restore.clear()
      seen = new WeakSet()
      version = key
    }
    if (!version) return
    for (const gutter of gutters(node)) {
      const numbers = gutter.getLineNumbers()
      if (seen.has(numbers)) continue
      seen.add(numbers)
      const signs = gutter.getLineSigns()
      const marked = new Map(signs)
      for (const [row, line] of numbers) {
        const matches = relevant.filter(c => c.line === line && c.side === sideOf(node, gutter, row))
        const c = matches.find(isActive) ?? matches[0]
        if (!c) continue
        const sign = signs.get(row)
        marked.set(row, { ...sign, after: `${marker(c)}${sign?.after?.trim() || " "}` })
      }
      gutter.setLineSigns(marked)
      restore.set(gutter, () => {
        if (!gutter.isDestroyed && numbers === gutter.getLineNumbers()) gutter.setLineSigns(signs)
      })
    }
  }
  renderer.registerLifecyclePass(node)
  onCleanup(() => {
    if (node.isDestroyed) return
    node.onLifecyclePass = previous
    if (!previous) renderer.unregisterLifecyclePass(node)
    restore.forEach(fn => fn())
  })
}
