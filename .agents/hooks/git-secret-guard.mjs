#!/usr/bin/env node
/**
 * Antigravity PreToolUse safety hook for `run_command` (development-time only).
 *
 * Enforces the project's Git & secret governance policy:
 * - Allows ordinary non-destructive `git push` after verified logical tasks (explicitly authorized).
 * - Blocks destructive remote pushes (`--force`, `-f`, `--force-with-lease`, `--force-if-includes`,
 *   `--delete`, `-d`, `--mirror`, `--prune`, `+<refspec>`, `:<refspec>`).
 * - Blocks destructive `git reset --hard` and `git clean -fd` (including flag permutations).
 * - Blocks staging recognized secret files via `git add`.
 *
 * Contract: reads Antigravity PreToolUse camelCase JSON from stdin and writes
 * strict protojson (`{"decision":"allow"}` or `{"decision":"deny","reason":"..."}`)
 * to stdout without ever rewriting commands.
 */

import path from "node:path";

const SAFE_ENV_SUFFIXES = new Set([
  ".env.example",
  ".env.sample",
  ".env.template",
  ".env.dist",
  ".env.schema",
]);

const EXACT_SECRET_BASENAMES = new Set([
  ".env",
  ".npmrc",
  ".netrc",
  ".htpasswd",
  "id_rsa",
  "id_ed25519",
  "id_ecdsa",
  "id_dsa",
  "credentials.json",
  "credentials.yaml",
  "credentials.yml",
  "secrets.json",
  "secrets.yaml",
  "secrets.yml",
]);

const SECRET_EXTENSIONS = new Set([
  ".pem",
  ".key",
  ".p12",
  ".pfx",
  ".jks",
  ".keystore",
  ".kdbx",
  ".ovpn",
  ".ppk",
]);

const SECRET_DATA_EXTENSIONS = new Set([
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".txt",
  ".conf",
  ".cfg",
]);

// Git global options that take a separate following argument before the subcommand.
const GIT_GLOBAL_OPTS_WITH_VALUE = new Set([
  "-c",
  "-C",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--config-env",
]);

/**
 * Splits a shell command line into top-level segments separated by unquoted
 * `;`, `&&`, `||`, `|`, or newlines, and tokenizes each segment while respecting
 * single and double quotes so commit messages and echo strings are not misparsed.
 */
function parseCommandSegments(commandLine) {
  const segments = [];
  let currentTokens = [];
  let currentToken = "";
  let inToken = false;
  let quote = null;

  const pushToken = () => {
    if (inToken) {
      currentTokens.push(currentToken);
      currentToken = "";
      inToken = false;
    }
  };

  const pushSegment = () => {
    pushToken();
    if (currentTokens.length > 0) {
      segments.push(currentTokens);
      currentTokens = [];
    }
  };

  for (let i = 0; i < commandLine.length; i++) {
    const ch = commandLine[i];
    const next = commandLine[i + 1];

    if (quote) {
      if (ch === "\\" && quote === '"' && next === '"') {
        currentToken += '"';
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
      } else {
        currentToken += ch;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      continue;
    }

    if (ch === ";" || ch === "\n" || ch === "\r") {
      pushSegment();
      continue;
    }

    if ((ch === "&" && next === "&") || (ch === "|" && next === "|")) {
      pushSegment();
      i++;
      continue;
    }

    if (ch === "|") {
      pushSegment();
      continue;
    }

    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }

    currentToken += ch;
    inToken = true;
  }

  pushSegment();
  return segments;
}

/**
 * Checks whether a command token invokes Git (handling `git`, `git.exe`, or paths).
 */
function isGitExecutable(token) {
  if (!token) return false;
  const cleaned = token.replace(/^&/, "").trim();
  const base = path.win32.basename(cleaned).toLowerCase();
  return base === "git" || base === "git.exe";
}

/**
 * Extracts the Git subcommand and its arguments, skipping global flags before it.
 */
function parseGitInvocation(tokens) {
  // Handle PowerShell call operator (`& git ...`) and inline `VAR=val git ...` prefixes.
  let idx = 0;
  if (tokens[0] === "&" && tokens.length > 1) {
    idx = 1;
  }
  while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
    idx++;
  }
  if (!isGitExecutable(tokens[idx])) {
    return null;
  }

  idx++;
  while (idx < tokens.length) {
    const t = tokens[idx];
    if (!t.startsWith("-")) {
      return {
        subcommand: t.toLowerCase(),
        args: tokens.slice(idx + 1),
      };
    }
    if (GIT_GLOBAL_OPTS_WITH_VALUE.has(t)) {
      idx += 2;
      continue;
    }
    idx++;
  }

  return null;
}

/**
 * Determines whether a path argument passed to `git add` refers to a recognized
 * secret file (env file, private key, certificate, or credential/token data file).
 */
function isRecognizedSecretPath(rawPath) {
  if (!rawPath || rawPath === "." || rawPath === "./") return false;
  const normalized = rawPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const base = normalized.split("/").pop()?.toLowerCase() ?? "";
  if (!base) return false;

  // Allow safe public keys and example env templates.
  if (base.endsWith(".pub") || SAFE_ENV_SUFFIXES.has(base)) {
    return false;
  }

  if (EXACT_SECRET_BASENAMES.has(base)) {
    return true;
  }

  // Block `.env.*` variants (e.g. `.env.local`, `.env.production`) except safe templates above.
  if (base.startsWith(".env.")) {
    return true;
  }

  // Block private key and keystore file extensions.
  const ext = path.posix.extname(base);
  if (SECRET_EXTENSIONS.has(ext)) {
    return true;
  }

  // Block Cloudflared tunnel credential JSONs inside `.cloudflared/`.
  if (/(^|\/)\.cloudflared\/.+\.(json|pem)$/i.test(normalized)) {
    return true;
  }

  // Block secret/credential/token structured data files, without flagging source code or docs.
  if (
    SECRET_DATA_EXTENSIONS.has(ext) &&
    /(^|[-_.])(secret|secrets|credential|credentials|token|tokens|service[-_]?account)([-_.]|$)/i.test(
      base.slice(0, -ext.length || undefined)
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Evaluates a single parsed Git command and returns a denial reason string if blocked,
 * or null when the command is allowed.
 */
function evaluateGitCommand(gitCmd) {
  const { subcommand, args } = gitCmd;

  // 1. Block destructive remote `git push` operations (force-push, history rewrite, remote delete, mirror/prune).
  //    Ordinary fast-forward pushes after completed, verified logical tasks are authorized (AGENTS.md Section 7).
  if (subcommand === "push") {
    let afterDoubleDash = false;
    const positional = [];

    for (const arg of args) {
      if (!afterDoubleDash && arg === "--") {
        afterDoubleDash = true;
        continue;
      }
      if (!afterDoubleDash && arg.startsWith("--")) {
        const flagName = arg.split("=")[0];
        if (
          flagName === "--force" ||
          flagName === "--force-with-lease" ||
          flagName === "--force-if-includes" ||
          flagName === "--delete" ||
          flagName === "--mirror" ||
          flagName === "--prune"
        ) {
          return `Blocked by git-secret-guard: destructive \`git push ${flagName}\` is prohibited without explicit owner approval (see .agents/hooks/README.md).`;
        }
        continue;
      }
      if (!afterDoubleDash && arg.startsWith("-") && arg.length > 1) {
        const flags = arg.slice(1);
        if (flags.includes("f") || flags.includes("d")) {
          return `Blocked by git-secret-guard: destructive \`git push ${arg}\` (force/delete) is prohibited without explicit owner approval (see .agents/hooks/README.md).`;
        }
        continue;
      }
      positional.push(arg);
    }

    // Check refspec arguments (positional[1..]) for forced (`+ref`) or deletion (`:ref`) refspecs.
    for (const refspec of positional.slice(1)) {
      if (refspec.startsWith("+") || refspec.startsWith(":")) {
        return `Blocked by git-secret-guard: destructive refspec \`${refspec}\` in \`git push\` (force/delete) is prohibited without explicit owner approval (see .agents/hooks/README.md).`;
      }
    }
  }

  // 2. Block destructive `git reset --hard`.
  if (subcommand === "reset") {
    const hasHard = args.some((arg) => arg === "--hard");
    if (hasHard) {
      return "Blocked by git-secret-guard: destructive `git reset --hard` is prohibited. Run it directly in your own terminal if explicitly intended (see .agents/hooks/README.md).";
    }
  }

  // 3. Block destructive `git clean -fd` (and flag permutations like `-df`, `-f -d`, `--force -d`, `-fdx`).
  if (subcommand === "clean") {
    let hasForce = false;
    let hasDir = false;
    let hasDryRun = false;

    for (const arg of args) {
      if (arg === "--") break;
      if (arg === "--force") hasForce = true;
      else if (arg === "--dry-run") hasDryRun = true;
      else if (arg.startsWith("-") && !arg.startsWith("--")) {
        const flags = arg.slice(1);
        if (flags.includes("f")) hasForce = true;
        if (flags.includes("d")) hasDir = true;
        if (flags.includes("n")) hasDryRun = true;
      }
    }

    if (hasForce && hasDir && !hasDryRun) {
      return "Blocked by git-secret-guard: destructive `git clean -fd` is prohibited. Use `git clean -nd` to preview or run the command directly in your own terminal if intended (see .agents/hooks/README.md).";
    }
  }

  // 4. Block staging recognized secret files with `git add`.
  if (subcommand === "add") {
    let afterDoubleDash = false;
    for (const arg of args) {
      if (!afterDoubleDash && arg === "--") {
        afterDoubleDash = true;
        continue;
      }
      if (!afterDoubleDash && arg.startsWith("-")) {
        continue;
      }
      if (isRecognizedSecretPath(arg)) {
        return `Blocked by git-secret-guard: staging potential secret file "${arg}" via \`git add\` is prohibited (AGENTS.md Section 6). Keep secrets out of Git; see .agents/hooks/README.md if an exception is ever needed.`;
      }
    }
  }

  return null;
}

/**
 * Evaluates a full shell command line across all segments.
 */
export function evaluateCommandLine(commandLine) {
  if (typeof commandLine !== "string" || commandLine.trim() === "") {
    return { decision: "allow" };
  }

  const segments = parseCommandSegments(commandLine);
  for (const tokens of segments) {
    const gitCmd = parseGitInvocation(tokens);
    if (!gitCmd) continue;

    const reason = evaluateGitCommand(gitCmd);
    if (reason) {
      return { decision: "deny", reason };
    }
  }

  return { decision: "allow" };
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main() {
  try {
    const raw = await readStdin();
    if (!raw.trim()) {
      process.stdout.write(JSON.stringify({ decision: "allow" }) + "\n");
      return;
    }

    const payload = JSON.parse(raw);
    const toolName = payload?.toolCall?.name;
    if (toolName && toolName !== "run_command") {
      process.stdout.write(JSON.stringify({ decision: "allow" }) + "\n");
      return;
    }

    const commandLine =
      payload?.toolCall?.args?.CommandLine ??
      payload?.toolCall?.args?.commandLine ??
      "";

    const result = evaluateCommandLine(commandLine);
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch {
    // Fail-safe: never crash noisily or emit malformed stdout on unexpected input.
    process.stdout.write(JSON.stringify({ decision: "allow" }) + "\n");
  }
}

// Run CLI entrypoint only when executed directly (allows clean unit/test imports).
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const selfPath = path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
if (invokedPath.toLowerCase() === selfPath.toLowerCase()) {
  await main();
}
