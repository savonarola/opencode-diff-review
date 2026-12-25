import { expect, test } from "bun:test"
import type { Plugin } from "@opencode/plugin/tui"
import { DiffRenderable, TextareaRenderable } from "@opentui/core"
import { trackPrompt } from "./packages/tui/src/review/editor"
import { createTestRenderer } from "@opentui/core/testing"
import { createRoot } from "solid-js"
import { anchor, type Comment } from "./packages/tui/src/review/model"
import { attach, hit } from "./packages/tui/src/review/gutter"
import { createReview, type Review } from "./packages/tui/src/review/controller"

const patch = "@@ -7,3 +12,3 @@\n first\n-before\n+after\n last\n"
const start = { side: "new", line: 12 } as const
const end = { side: "new", line: 14 } as const
const removed = { side: "old", line: 8 } as const

test("ranges preserve context and exclude the opposite side", () => {
  expect(anchor("a", patch, end, start)?.snippet).toBe("first\nafter\nlast")
  expect(anchor("a", patch, removed, removed)?.snippet).toBe("before")
  expect(anchor("a", patch, removed, start)).toBeUndefined()
  expect(anchor("a", patch, start, { ...end, line: 15 })).toBeUndefined()
})

for (const view of ["split", "unified"] as const) {
  test(`${view} gutter uses source positions and supports mouse ranges`, async () => {
    const ui = await createTestRenderer({ width: 100, height: 12 })
    const node = new DiffRenderable(ui.renderer, { diff: patch, view, width: 100, showLineNumbers: true })
    ui.renderer.root.add(node)
    const selected: unknown[] = []
    const comment = { ...anchor("a", patch, removed, removed)!, id: "1", body: "test" }
    const pending = [comment]
    const review = {
      comments: () => pending,
      edit: (c: unknown) => selected.push(c),
      manage: (c: unknown) => selected.push(c),
    } as unknown as Review
    const dispose = createRoot(dispose => {
      attach(node, review, "a", ui.renderer)
      return dispose
    })
    try {
      await ui.renderOnce()
      expect(hit(node, 1, 1)).toEqual(removed)
      expect(hit(node, 10, 1)).toBeUndefined()
      await ui.mockMouse.click(1, 1)
      expect(selected[0]).toEqual(comment)
      const x = view === "split" ? 51 : 1
      await ui.mockMouse.drag(x, 0, x, view === "split" ? 2 : 3)
      expect(selected[1]).toEqual(anchor("a", patch, start, end))
      expect(ui.captureCharFrame()).toContain("●")
      pending.pop()
      await ui.renderOnce()
      expect(ui.captureCharFrame()).not.toContain("●")
    } finally {
      dispose()
      await ui.dispose()
    }
  })
}

test("wrapped rows resolve to the original source line", async () => {
  const ui = await createTestRenderer({ width: 30, height: 12 })
  try {
    const node = new DiffRenderable(ui.renderer, {
      diff: `@@ -0,0 +1,2 @@\n+${"x".repeat(58)}\n+last\n`,
      view: "unified", width: 30, showLineNumbers: true, wrapMode: "char",
    })
    ui.renderer.root.add(node)
    await ui.renderOnce()
    expect(hit(node, 1, 1)).toEqual({ side: "new", line: 1 })
    expect(hit(node, 1, 3)).toEqual({ side: "new", line: 2 })
  } finally {
    await ui.dispose()
  }
})

function fixture(editor?: TextareaRenderable) {
  const state = { comments: [] as Comment[] }
  const calls: { text: string; sessionID: string; delivery: string }[] = []
  const ctx = {
    storage: {
      store: () => [state, async (fn: Function) => fn(state)],
    },
    renderer: { currentFocusedEditor: editor },
    ui: {
      router: { current: () => ({ type: "session", sessionID: "original" }) },
      dialog: { prompt: async () => "Fix it", select: async () => "delete" },
      toast: { show() {} },
    },
    client: { session: { prompt: async (req: typeof calls[number]) => { calls.push(req) } } },
  }
  const context = ctx as unknown as Plugin.Context
  createRoot(() => trackPrompt(context, { sessionID: "original", mode: "normal", showDetails: true }))
  const review = createReview(context, "original", () => {})
  return { review, ctx, calls }
}

test("append both files once after the selected draft without sending", async () => {
  await using ui = await createTestRenderer({ width: 100, height: 12 })
  const editor = new TextareaRenderable(ui.renderer, {
    initialValue: "Existing draft", onSubmit: () => { throw Error("unexpected send") },
  })
  ui.renderer.root.add(editor)
  editor.setSelection(0, 5)
  const { review, calls } = fixture(editor)
  await review.edit(anchor("a", patch, start, end)!)
  await review.edit(anchor("b", patch, removed, removed)!)
  await Promise.all([review.submit(), review.submit()])
  expect(calls).toHaveLength(0)
  expect(editor.plainText.startsWith("Existing draft\n\n")).toBe(true)
  expect(editor.plainText.split("a:12-14 (new)")).toHaveLength(2)
  expect(editor.plainText).toContain("b:8 (old)")
  expect(editor.plainText).toContain("before")
  expect(review.comments()).toHaveLength(0)
})

test("missing editor retains comments for editing and deletion", async () => {
  const { review, ctx, calls } = fixture()
  await review.edit(anchor("a", patch, start, end)!)
  await review.submit()
  expect(calls).toHaveLength(0)
  expect(review.comments()).toHaveLength(1)
  ctx.ui.dialog.prompt = async () => "Updated"
  await review.edit(review.comments()[0], review.comments()[0])
  expect(review.comments()[0].body).toBe("Updated")
  await review.manage(review.comments()[0])
  expect(review.comments()).toHaveLength(0)
})
