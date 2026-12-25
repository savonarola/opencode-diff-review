import { expect, test } from "bun:test"
import type { Plugin } from "@opencode/plugin/tui"
import { DiffRenderable, TextareaRenderable } from "@opentui/core"
import { trackPrompt } from "./packages/tui/src/review/editor"
import { createTestRenderer } from "@opentui/core/testing"
import { createRoot } from "solid-js"
import { anchor, fileMarkers, isActive, locate, type Comment } from "./packages/tui/src/review/model"
import { attach, hit } from "./packages/tui/src/review/gutter"
import { createReview, type Review } from "./packages/tui/src/review/controller"
import { parseComparison } from "./packages/tui/src/review/git"
import { fileTreeColumns } from "./packages/tui/src/feature-plugins/system/diff-viewer-file-tree-utils"

test("the tree keeps its preferred width when space permits and resets to automatic sizing", () => {
  expect(fileTreeColumns(160, 55)).toBe(55)
  expect(fileTreeColumns(101, 55)).toBe(50)
  expect(fileTreeColumns(160, 5)).toBe(20)
  expect(fileTreeColumns(160, null)).toBe(40)
  expect(fileTreeColumns(100, null)).toBe(30)
})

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
    const comment: Comment = { ...anchor("a", patch, removed, removed)!, id: "1", body: "test" }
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
      comment.active = false
      await ui.renderOnce()
      expect(ui.captureCharFrame()).toContain("○")
      pending.pop()
      await ui.renderOnce()
      expect(ui.captureCharFrame()).not.toContain("○")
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
      dialog: { prompt: async () => "Fix it", select: async () => "delete", confirm: async () => false },
      toast: { show() {} },
    },
    client: { session: { prompt: async (req: typeof calls[number]) => { calls.push(req) } } },
  }
  const context = ctx as unknown as Plugin.Context
  createRoot(() => trackPrompt(context, { sessionID: "original", mode: "normal", showDetails: true }))
  const review = createReview(context, "original", () => {})
  return { review, ctx, calls, state, context }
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
  expect(review.comments().map(c => c.active)).toEqual([false, false])
  const draft = editor.plainText
  await review.submit()
  expect(editor.plainText).toBe(draft)
})

test("review sets follow session, command and normalized revision arguments", async () => {
  const { context, ctx, state } = fixture()
  const stores = new Map([["review-original", state]])
  Object.assign(ctx.storage, {
    store(key: string) {
      const saved = stores.get(key) ?? { comments: [] }
      stores.set(key, saved)
      return [saved, async (fn: (draft: typeof state) => void) => fn(saved)]
    },
  })
  const open = (command: "diff" | "show", input = "", session = "original") =>
    createReview(context, session, () => {}, undefined, parseComparison(command, input))
  const target = anchor("a", patch, start, end)!
  state.comments.push({ ...target, id: "legacy", body: "Original" })
  const comparison = open("diff", "main feature/one")
  expect(comparison.comments()).toHaveLength(0)
  await comparison.edit(target)
  await comparison.disableAll()
  expect(open("diff", " main   feature/one ").comments()[0].active).toBe(false)
  expect(open("diff", "main..feature/one").comments()).toEqual(comparison.comments())
  for (const args of ["main...feature/one", "feature/one main", "main feature/two", "main"]) {
    expect(open("diff", args).comments()).toHaveLength(0)
  }
  expect(open("diff", "main feature/one", "another").comments()).toHaveLength(0)
  await open("show").edit(target)
  expect(open("show", "HEAD").comments()).toHaveLength(1)
  expect(open("diff", "HEAD").comments()).toHaveLength(0)
  expect(open("show", "HEAD~1").comments()).toHaveLength(0)
  expect(open("diff").comments()[0].body).toBe("Original")
  expect(open("diff").comments().map(isActive)).toEqual([true])
})

test("missing editor retains comments for editing and deletion", async () => {
  const { review, ctx, calls } = fixture()
  await review.edit(anchor("a", patch, start, end)!)
  await review.submit()
  expect(calls).toHaveLength(0)
  expect(review.comments()).toHaveLength(1)
  expect(review.comments()[0].active).toBe(true)
  ctx.ui.dialog.prompt = async () => "Updated"
  await review.edit(review.comments()[0], review.comments()[0])
  expect(review.comments()[0].body).toBe("Updated")
  await review.manage(review.comments()[0])
  expect(review.comments()).toHaveLength(0)
})

test("unique snippets relocate within one side and one hunk; ambiguous and missing ranges stay orphaned", () => {
  const c = { ...anchor("a", patch, start, end)!, id: "a", body: "review" }
  const moved = patch.replace("+12", "+30")
  expect(locate(c, moved)).toMatchObject({ line: 30, end: 32 })
  expect(locate(c, moved + moved.replace("+30", "+45")).orphaned).toBe(true)
  expect(locate(c, moved.replace(" last", "@@ -20 +32 @@\n last")).orphaned).toBe(true)
  expect(locate(c, moved.replace("+after", "+changed")).orphaned).toBe(true)
  expect(locate(c).orphaned).toBe(true)
  expect(locate(c, patch)).toEqual(c)
  const old = { ...c, ...anchor("a", patch, removed, removed)! }
  expect(locate(old, patch.replace("-7", "-50")).line).toBe(51)
  expect(locate(old, patch.replace("-before", "+before")).orphaned).toBe(true)
})

test("legacy comments start active and file markers prefer active comments", () => {
  const legacy = { ...anchor("a", patch, start, end)!, id: "1", body: "review" }
  const off = { ...legacy, id: "2", active: false }
  expect(isActive(legacy)).toBe(true)
  expect(fileMarkers([legacy, off]).get("a")).toBe("●")
  expect(fileMarkers([off, legacy]).get("a")).toBe("●")
  expect(fileMarkers([off]).get("a")).toBe("○")
  expect(fileMarkers([]).has("a")).toBe(false)
})

test("reopening preserves toggles and edits; only active comments including orphans enter the draft", async () => {
  await using ui = await createTestRenderer({ width: 100, height: 12 })
  const editor = new TextareaRenderable(ui.renderer, { onSubmit: () => { throw Error("unexpected send") } })
  ui.renderer.root.add(editor)
  const { review, ctx, calls, context } = fixture(editor)
  await review.edit(anchor("a", patch, start, end)!)
  await review.edit(anchor("missing", patch, removed, removed)!)
  await review.toggle(review.comments()[0])
  ctx.ui.dialog.prompt = async () => "Edited while inactive"
  await review.edit(review.comments()[0], review.comments()[0])
  const reopen = () => createReview(context, "original", () => {}, () => [{ file: "a", patch: patch.replace("+12", "+22") }])
  const next = reopen()
  expect(next.comments()[0]).toMatchObject({ line: 22, active: false, body: "Edited while inactive" })
  expect(next.comments()[1].orphaned).toBe(true)
  await next.submit()
  expect(editor.plainText).toContain("missing:8 (old) (orphaned, original location)")
  expect(editor.plainText).not.toContain("Edited while inactive")
  const last = reopen()
  expect(last.comments().map(isActive)).toEqual([false, false])
  await last.toggle(last.comments()[0])
  await last.submit()
  expect(editor.plainText).toContain("a:22-24 (new)")
  expect(editor.plainText).toContain("Edited while inactive")
  expect(editor.plainText.split("missing:8")).toHaveLength(2)
  expect(calls).toHaveLength(0)
})

test("disable all keeps attached, orphaned and legacy comments across reopen", async () => {
  const { context, state } = fixture()
  const reopen = () => createReview(context, "original", () => {}, () => [{ file: "a", patch }])
  const review = reopen()
  await review.edit(anchor("a", patch, start, end)!)
  await review.edit(anchor("missing", patch, removed, removed)!)
  state.comments.push({ ...anchor("legacy", patch, start, end)!, id: "legacy", body: "old" })
  await review.disableAll()
  await review.disableAll()
  expect(reopen().comments().map(isActive)).toEqual([false, false, false])
  expect(reopen().comments().map(c => c.body)).toEqual(["Fix it", "Fix it", "old"])
})

test("orphan cleanup requires a loaded diff and confirmation and preserves attached comments", async () => {
  const { context, ctx } = fixture()
  let files: { file: string; patch: string }[] | undefined
  const review = createReview(context, "original", () => {}, () => files)
  await review.edit(anchor("a", patch, start, end)!)
  await review.edit(anchor("missing", patch, start, end)!)
  await review.edit(anchor("changed", patch, removed, removed)!)
  await review.toggle(review.comments()[2])
  let confirmations = 0
  ctx.ui.dialog.confirm = async () => { confirmations++; return false }
  await review.removeOrphans()
  expect(confirmations).toBe(0)
  files = [{ file: "a", patch }, { file: "changed", patch: patch.replace("before", "different") }]
  await review.removeOrphans()
  expect(confirmations).toBe(1)
  expect(review.comments()).toHaveLength(3)
  ctx.ui.dialog.confirm = async () => true
  await review.removeOrphans()
  expect(review.comments().map(c => c.file)).toEqual(["a"])
  expect(review.comments()[0].active).toBe(true)
})

test("orphan cleanup rechecks matches and ignores newly orphaned comments after confirmation", async () => {
  const { context, ctx } = fixture()
  let files = [{ file: "a", patch }]
  const review = createReview(context, "original", () => {}, () => files)
  for (const file of ["a", "b", "c"]) await review.edit(anchor(file, patch, start, end)!)
  ctx.ui.dialog.confirm = async () => {
    files = [{ file: "b", patch }]
    return true
  }
  await review.removeOrphans()
  expect(review.comments().map(c => c.file)).toEqual(["a", "b"])
})
