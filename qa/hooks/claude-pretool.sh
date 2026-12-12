#!/bin/sh
# Claude Code PreToolUse entry (docs/SPEC-qa.md Rule 4). Fails closed: exit 2 blocks the call.
# Only `npm install` / `npm ci` may pass while tsx is missing, so the guard can be restored.
root="${CLAUDE_PROJECT_DIR:-.}"
tsx="$root/node_modules/.bin/tsx"
if [ ! -x "$tsx" ]; then
  if node -e '
    const { tool_name, tool_input } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    process.exit(tool_name === "Bash" && ["npm install", "npm ci"].includes(tool_input?.command) ? 0 : 2);
  '; then exit 0; fi
  echo "qa guard hook: $tsx is missing, so every tool call is blocked. Run npm install first." >&2
  exit 2
fi
exec "$tsx" "$root/qa/src/hooks/claude-pretool.ts"
