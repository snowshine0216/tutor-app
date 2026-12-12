#!/bin/sh
# Evidence for T41/T42b: drive the real guards and print each decision with the guard's own exit code.
# Capture with: npm run evidence:log -- T41-guards 'sh qa/scripts/guard-demo.sh'
# Leaves the working tree clean: the staged photo lives only in a temporary index.
cd "$(git rev-parse --show-toplevel)" || exit 2

hook() { # $1 = permission mode, $2 = command
  out=$(jq -nc --arg c "$2" --arg m "$1" '{tool_name:"Bash",tool_input:{command:$c},permission_mode:$m,cwd:env.PWD}' | sh qa/hooks/claude-pretool.sh)
  rc=$?
  decision=$(printf '%s' "$out" | jq -r '.hookSpecificOutput.permissionDecision // "allow"' 2>/dev/null)
  printf '%-18s exit=%s %-5s %s\n' "$1" "$rc" "${decision:-allow}" "$2"
}

echo '## Claude PreToolUse hook (qa/hooks/claude-pretool.sh)'
hook default 'rm -rf backend/data/trace'
hook default 'cd backend && rm -rf data'
hook default 'git push origin HEAD:refs/heads/main'
hook default 'git commit -nm x'
hook default 'ALLOW_SPEND=1 npm run test:live -- qwen'
hook bypassPermissions 'ALLOW_SPEND=1 npm run test:live -- qwen'
hook bypassPermissions 'gh pr merge 3 --merge'
hook default 'npm run verify'
hook default 'git commit -m "docs: rm -rf backend/data is what G1 stops"'
hook default 'git push -u origin snowshine0216/agent-verification && gh pr create --base main'

echo
echo '## git pre-commit (.githooks/pre-commit) on a temporary index holding a photo'
tmp=$(mktemp -d)
blob=$(printf 'not a real photo' | git hash-object -w --stdin)
GIT_INDEX_FILE="$tmp/index" git read-tree HEAD
GIT_INDEX_FILE="$tmp/index" git update-index --add --cacheinfo "100644,$blob,docs/sheet.jpg"
GIT_INDEX_FILE="$tmp/index" sh .githooks/pre-commit
echo "pre-commit exit=$?"
rm -rf "$tmp"

echo
echo '## git pre-commit on a temporary index: an image in qa/fixtures/images/ that MANIFEST.json does not list (review #13)'
tmp=$(mktemp -d)
GIT_INDEX_FILE="$tmp/index" git read-tree HEAD
GIT_INDEX_FILE="$tmp/index" git update-index --add --cacheinfo "100644,$blob,qa/fixtures/images/unlisted.jpg"
GIT_INDEX_FILE="$tmp/index" sh .githooks/pre-commit
echo "pre-commit exit=$?"
rm -rf "$tmp"

echo
echo '## Spend gate used by the live scripts, without ALLOW_SPEND (no network call is made)'
env -u ALLOW_SPEND node_modules/.bin/tsx -e "import('./backend/scripts/spend-gate.ts').then((m) => m.spendGate())"
echo "spendGate exit=$?"
