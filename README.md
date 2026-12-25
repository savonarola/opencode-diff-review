# Diff review

Review changes in the terminal and add comments to the current session's prompt.
This plugin replaces the built-in diff viewer in OpenCode v2.6.7.

## Try it

Run `bun install --frozen-lockfile` in the checkout. To try the plugin for one launch, run:

```sh
OPENCODE_CLI_CONFIG_CONTENT="{\"plugins\":[\"-opencode.diffs\",\"$PWD\"]}" opencode
```

For regular use, append these entries to `plugins` in `~/.config/opencode/cli.json`.
Replace the example path with the absolute path to this checkout.

```json
{
  "plugins": [
    "-opencode.diffs",
    "/absolute/path/to/opencode-diff-review"
  ]
}
```

Remove both entries to restore the built-in viewer. The plugin stores its own view preferences.

## Review a diff

1. Open `/diff` inside a session. The home screen supports browsing only.
2. Click a line number or drag along the gutter within one side of a hunk. Enter a comment.
3. Repeat across files. The dot marks the first line. Click a single-line marker or the comment below the file to edit or delete it.
4. Press `c` to manage all comments. Select **Add review to prompt** or press `Ctrl+Enter` in the viewer.
5. Edit the review in the session prompt. Press Enter when you want to send it.

Pending comments and source excerpts persist on disk in plugin storage. Each session has a separate review.
Switching diff sources keeps all pending comments. A changed excerpt can lose its marker.
The plugin appends the comments and captured excerpts after any existing draft. It clears the review list after insertion.
It never sends or queues a message.
Ranges cannot span separate hunks or virtual chunks in large added files.

## Development

Run `bun run check` and `bun run test`. The tests use a terminal renderer and a mock session client.

The `upstream` branch contains unmodified files from
[v2.6.7](https://github.com/anomalyco/opencode/tree/e78283a2217c8c7501c5b45a4687ab1781f8e8c2).
The `main` branch holds the external plugin adapters and review code.

To update, check out `upstream` in a separate worktree. Copy the tracked paths from a pinned upstream checkout.
Check for renamed files and new dependencies. Commit the import with the tag and commit ID.
Merge `upstream` into `main`, resolve conflicts, and repeat the tests.
Check `/diff` from home and from a session before pushing both branches.
