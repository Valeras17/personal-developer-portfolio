# Development-Time Antigravity Safety Hook (`git-secret-guard`)

> **Scope:** Strictly development-time on the Windows development machine inside Google Antigravity. Never deployed to, installed on, or executed on the autonomous Realme GT Neo 3 production server.

## Purpose & Configuration

Configured in [`.agents/hooks.json`](../hooks.json) using Antigravity's native `PreToolUse` lifecycle event matched **exclusively** to `run_command` (no `PostToolUse`, `PreInvocation`, or `Stop` hooks).

- **Script:** [`.agents/hooks/git-secret-guard.mjs`](./git-secret-guard.mjs) (zero external npm dependencies; runs directly on Node.js 24).
- **Behavior:** Read-only decision gate emitting strict protojson (`{"decision":"allow"}` or `{"decision":"deny","reason":"..."}`). Commands are **never** rewritten or silently modified.

## What Is Blocked

1. **Destructive remote pushes (`git push`):**
   - Force & history-rewriting pushes: `--force`, `-f`, `--force-with-lease`, `--force-if-includes`, `--mirror`, `--prune`, and forced refspecs (`+<refspec>`).
   - Remote branch/tag deletion: `--delete`, `-d`, and deletion refspecs (`:<refspec>`).
2. **Destructive local resets & cleans:**
   - `git reset --hard`
   - `git clean -fd` (and equivalent non-dry-run flag permutations such as `-df`, `-f -d`, `-fdx`, `--force -d`)
3. **Staging recognized secret files (`git add`):**
   - Environment files: `.env`, `.env.local`, `.env.production`, `.env.*` _(safe templates such as `.env.example`, `.env.sample`, `.env.template`, `.env.dist`, `.env.schema` are allowed)_.
   - Private keys & keystores: `.pem`, `.key`, `.p12`, `.pfx`, `.jks`, `.keystore`, `.kdbx`, `.ovpn`, `.ppk`, `id_rsa`, `id_ed25519`, `id_ecdsa`, `id_dsa` _(public keys ending in `.pub` are allowed)_.
   - Credential/secret/token data files: `.npmrc`, `.netrc`, `.htpasswd`, `.cloudflared/*.json`, and structured data files (`.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.txt`, `.conf`, `.cfg`) whose names denote secrets, credentials, tokens, or service accounts _(source code and documentation such as `token-service.ts` or `credentials.md` are allowed)_.

## What Remains Allowed

- **Normal Git workflows** per [AGENTS.md](../../AGENTS.md) Section 7: `git status`, `git diff`, `git log`, `git branch`, `git add` for safe project files, local `git commit`, **ordinary non-destructive fast-forward `git push`** (e.g., `git push origin main` after completing and verifying a substantial logical task), non-destructive `git reset --soft` / `git reset HEAD <file>`, and preview `git clean -nd`.
- **Non-Git shell commands:** All non-Git commands remain permitted.

## Known Limitations

- **Workspace fail-open contract:** Per Antigravity's hook specification, workspace `PreToolUse` hooks fail open if the hook script itself fails to run.
- **Wildcard staging:** `git add .` or `git add -A` is not blocked directly to avoid false positives; keep `.gitignore` configured for `.env*` and private keys and stage explicit file paths.

## How to Safely Perform an Explicitly Authorized Destructive Operation

1. **Recommended — Run directly in your own terminal:** Antigravity's `PreToolUse` hook guards only agent `run_command` tool calls. When you explicitly intend to run a force-push, remote branch deletion, or destructive reset/clean, execute it directly in your own PowerShell / IDE terminal.
2. **Temporary toggle:** If an explicitly authorized operation must run through an agent command, set `"enabled": false` under `"git-secret-guard"` in `.agents/hooks.json`, run the operation, and immediately re-enable `"enabled": true` afterward.
