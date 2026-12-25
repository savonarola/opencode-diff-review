import { afterAll, beforeAll, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { compare, parseComparison, revisionOptions } from "./packages/tui/src/review/git"
import { anchor } from "./packages/tui/src/review/model"

const cwd = mkdtempSync(join(tmpdir(), "review-git-"))
const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.org",
  "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args],
  { cwd, encoding: "utf8" }).trim()
const diff = (input: string) => compare(cwd, parseComparison("diff", input)!, 12)
const show = (input = "") => compare(cwd, parseComparison("show", input)!, 12)

beforeAll(() => {
  git("init", "-q", "-b", "main")
  writeFileSync(join(cwd, "a file.txt"), "first\n")
  git("add", ".")
  git("commit", "-qm", "root")
  git("tag", "v1")
  git("branch", "feature")
  writeFileSync(join(cwd, "main.txt"), "main\n")
  git("add", ".")
  git("commit", "-qm", "main only")
  git("checkout", "-q", "feature")
  writeFileSync(join(cwd, "a file.txt"), "second\n")
  writeFileSync(join(cwd, "binary"), Buffer.from([0, 1, 2]))
  git("add", ".")
  git("commit", "-qm", "feature only")
  git("checkout", "-q", "main")
  git("merge", "--no-ff", "-qm", "merge", "feature")
  writeFileSync(join(cwd, "staged.txt"), "staged\n")
  git("add", "staged.txt")
  writeFileSync(join(cwd, "main.txt"), "local\n")
})

afterAll(() => rmSync(cwd, { recursive: true, force: true }))

test("bare diff keeps normal sources; revision arguments reject options and incomplete ranges", () => {
  expect(parseComparison("diff", "")).toBeUndefined()
  for (const input of ["--help", "a b c", "main..", "main...feature extra", "main --stat"]) {
    expect(() => parseComparison("diff", input)).toThrow()
  }
  expect(() => parseComparison("show", "main feature")).toThrow()
})

test("one revision includes staged and unstaged edits, two exclude local edits", async () => {
  expect((await diff("HEAD")).map(f => f.file)).toEqual(["main.txt", "staged.txt"])
  expect(await diff("HEAD main")).toEqual([])
  expect(await diff("v1 feature")).toEqual(await diff("v1..feature"))
  await expect(diff("missing")).rejects.toThrow("Cannot resolve commit")
})

test("three dots compare from the common ancestor, including reviewable text and binary metadata", async () => {
  const tips = await diff("main^1 feature")
  expect(tips.find(f => f.file === "main.txt")?.status).toBe("deleted")
  const files = await diff("main^1...feature")
  expect(files).toHaveLength(2)
  expect(files[0]).toMatchObject({ file: "a file.txt", status: "modified", additions: 1, deletions: 1 })
  expect(files[1]).toMatchObject({ file: "binary", status: "added", additions: 0, deletions: 0 })
  expect(files[1].patch).toBeUndefined()
  const point = { line: 1, side: "new" } as const
  expect(anchor(files[0].file, files[0].patch!, point, point)?.snippet).toBe("second")
})

test("show handles root, ordinary and merge commits without changing the checkout", async () => {
  const before = git("status", "--porcelain")
  expect((await show("v1"))[0]).toMatchObject({ file: "a file.txt", status: "added", additions: 1 })
  expect(await show(git("rev-parse", "--short", "feature"))).toEqual(await diff("v1 feature"))
  expect(await show()).toEqual(await diff("HEAD^1 HEAD"))
  expect(git("status", "--porcelain")).toBe(before)
})

test("picker includes branches, tags and recent commits", async () => {
  const options = await revisionOptions(cwd)
  expect(options.map(o => o.value)).toEqual(expect.arrayContaining(["main", "feature", "v1", "HEAD"]))
  expect(options.some(o => o.title.endsWith("feature only"))).toBe(true)
})
