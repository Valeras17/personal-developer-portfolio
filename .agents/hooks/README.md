# Development-Time Antigravity Safety Hook (`git-secret-guard`)

> **Scope:** Strictly development-time on the Windows development machine inside Google Antigravity. Never deployed to, installed on, or executed on the autonomous Realme GT Neo 3 production server.

## Purpose & Configuration

Configured in [`.agents/hooks.json`](../hooks.json) using Antigravity's native `PreToolUse` lifecycle event matched **exclusively** to `run_command` (no `PostToolUse`, `PreInvocation`, or `Stop` hooks).

- **Script:** [`.agents/hooks/git-secret-guard.mjs`](./git-secret-guard.mjs) (zero external npm dependencies; runs directly on Node.js 24).
- **Behavior:** Read-only decision gate emitting strict protojson (`{"decision":"allow"}` or `{"decision":"deny","reason":"..."}`). Commands are **never** rewritten or silently modified.

## What Is Blocked

1. **Accidental remote pushes:** Any `git push` invocation (including chained commands like `git status; git push` or global flags like `git -C repo push`).
2. **Destructive Git resets & cleans:**
   - `git reset --hard`
   - `git clean -fd` (and equivalent non-dry-run flag permutations such as `-df`, `-f -d`, `-fdx`, `--force -d`)
3. **Staging recognized secret files (`git add`):**
   - Environment files: `.env`, `.env.local`, `.env.production`, `.env.*` *(safe templates such as `.env.example`, `.env.sample`, `.env.template`, `.env.dist`, `.env.schema` are allowed)*
   - Private keys & keystores: `.pem`, `.key`, `.p12`, `.pfx`, `.jks`, `.keystore`, `.kdbx`, `.ovpn`, `.ppk`, `id_rsa`, `id_ed25519`, `id_ecdsa`, `id_dsa` *(public keys ending in `.pub` are allowed)*
   - Credential/secret/token data files: `.npmrc`, `.netrc`, `.htpasswd`, `.cloudflared/*.json`, and structured data files (`.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.txt`, `.conf`, `.cfg`) whose names denote secrets, credentials, tokens, or service accounts *(source code and documentation such as `token-service.ts` or `credentials.md` are allowed)*

## What Remains Allowed

- Normal Git workflows: `git status`, `git diff`, `git log`, `git branch`, `git add` for safe project files, local `git commit` (even when commit messages mention `"git push"` or `".env"`), non-destructive `git reset --soft` / `git reset HEAD <file>`, and preview `git clean -nd`.
- All non-Git shell commands.

## Known Limitations

- **Workspace fail-open contract:** Per Antigravity's hook specification, workspace `PreToolUse` hooks fail open if the hook script itself fails to run.
- **Wildcard staging:** `git add .` or `git add -A` is not blocked directly to avoid false positives; keep `.gitignore` properly configured for `.env*` and private keys and prefer staging explicit file paths.

## How to Safely Perform an Explicitly Authorized Operation

1. **Recommended — Run directly in your own terminal:** Antigravity's `PreToolUse` hook guards only agent `run_command` tool calls. When you explicitly want to run `git push` or a destructive reset/clean, execute it directly in your own PowerShell / IDE terminal.
2. **Temporary toggle (if an agent command is explicitly authorized):** Set `"enabled": false` under `"git-secret-guard"` in `.agents/hooks.json`, run the authorized operation, and immediately set `"enabled": true` (or remove `"enabled": false`) afterward.
