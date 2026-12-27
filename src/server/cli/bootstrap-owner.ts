import readline from "node:readline/promises";
import { StringDecoder } from "node:string_decoder";
import { pathToFileURL } from "node:url";
import { loadDatabaseEnv } from "../config/env.js";
import {
  closeDatabaseClient,
  createDatabaseClient,
  type DatabaseClient,
} from "../db/client.js";
import { sanitizeErrorMessage } from "../logging/logger.js";
import {
  bootstrapOwnerAccount,
  MIN_OWNER_PASSWORD_LENGTH,
  OwnerAlreadyExistsError,
} from "../modules/auth/index.js";

export interface BootstrapCliCredentials {
  email: string;
  displayName: string;
  password: string;
  confirmPassword: string;
}

export interface BootstrapCliDependencies {
  createDbClient?: () => DatabaseClient;
  collectCredentials?: (defaults: {
    email?: string | undefined;
    displayName?: string | undefined;
  }) => Promise<BootstrapCliCredentials>;
  stdout?: (message: string) => void;
  stderr?: (message: string) => void;
}

/**
 * Prompts securely for a password on an interactive TTY without echoing characters
 * to the terminal or leaving secrets in shell history.
 * Filters ANSI escape sequences and non-printable control bytes safely.
 */
async function promptHiddenPassword(label: string): Promise<string> {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    throw new Error(
      "Interactive TTY is required to enter the OWNER password securely (passwords cannot be passed via command-line arguments)."
    );
  }

  return new Promise<string>((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    const decoder = new StringDecoder("utf8");
    const chars: string[] = [];
    let inEscapeSeq = false;
    let settled = false;

    stdout.write(label);
    const previousRawMode = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();

    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.removeListener("end", onEnd);
      stdin.removeListener("error", onError);
      stdin.setRawMode(Boolean(previousRawMode));
      stdin.pause();
    };

    const finish = (err: Error | null, result?: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      stdout.write("\n");
      if (err) {
        reject(err);
      } else {
        resolve(result ?? "");
      }
    };

    const onEnd = () => finish(new Error("Bootstrap aborted: stdin closed"));
    const onError = (err: Error) => finish(err);

    const onData = (chunk: Buffer) => {
      const str = decoder.write(chunk);
      for (const ch of Array.from(str)) {
        const code = ch.codePointAt(0) ?? 0;

        if (ch === "\u0003" || ch === "\u0004") {
          finish(new Error("Bootstrap aborted by user"));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          finish(null, chars.join(""));
          return;
        }
        if (ch === "\u001b") {
          inEscapeSeq = true;
          continue;
        }
        if (inEscapeSeq) {
          // Consume ANSI CSI escape sequence until final byte (`@`..`~`).
          if (code >= 0x40 && code <= 0x7e) {
            inEscapeSeq = false;
          }
          continue;
        }
        if (ch === "\u007f" || ch === "\b") {
          chars.pop();
          continue;
        }
        if (code < 0x20) {
          continue;
        }
        chars.push(ch);
      }
    };

    stdin.on("data", onData);
    stdin.once("end", onEnd);
    stdin.once("error", onError);
  });
}

async function defaultCollectCredentials(defaults: {
  email?: string | undefined;
  displayName?: string | undefined;
}): Promise<BootstrapCliCredentials> {
  if (!process.stdin.isTTY) {
    throw new Error(
      "Interactive terminal (TTY) required for --bootstrap-owner so credentials are never exposed in shell history."
    );
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  let email = defaults.email?.trim() ?? "";
  let displayName = defaults.displayName?.trim() ?? "";

  try {
    if (!email) {
      email = (await rl.question("Owner email: ")).trim();
    }
    if (!displayName) {
      displayName = (await rl.question("Owner display name: ")).trim();
    }
  } finally {
    rl.close();
  }

  const password = await promptHiddenPassword(
    `Owner password (min ${MIN_OWNER_PASSWORD_LENGTH} chars, hidden): `
  );
  const confirmPassword = await promptHiddenPassword("Confirm owner password (hidden): ");

  return { email, displayName, password, confirmPassword };
}

interface ParsedCliArgs {
  hasBootstrapFlag: boolean;
  email?: string | undefined;
  displayName?: string | undefined;
}

const SENSITIVE_FLAG_PATTERN = /(?:^-p|pass|pwd|secret|token)/i;

function parseBootstrapArgs(argv: readonly string[]): ParsedCliArgs {
  let hasBootstrapFlag = false;
  let email: string | undefined;
  let displayName: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    const flagNameOnly = arg.split("=")[0] ?? arg;

    // Explicitly reject password/secret CLI flags without echoing raw values to stderr.
    if (SENSITIVE_FLAG_PATTERN.test(flagNameOnly)) {
      throw new Error(
        "Refusing to read password or secret from CLI arguments. Enter the password interactively when prompted."
      );
    }

    if (arg === "--bootstrap-owner") {
      hasBootstrapFlag = true;
      continue;
    }

    if (arg === "--email") {
      const next = argv[++i];
      if (!next || next.startsWith("-")) {
        throw new Error("--email requires a value");
      }
      email = next;
      continue;
    }
    if (arg.startsWith("--email=")) {
      email = arg.slice("--email=".length);
      continue;
    }

    if (arg === "--name") {
      const next = argv[++i];
      if (!next || next.startsWith("-")) {
        throw new Error("--name requires a value");
      }
      displayName = next;
      continue;
    }
    if (arg.startsWith("--name=")) {
      displayName = arg.slice("--name=".length);
      continue;
    }

    // Echo only the flag name (never values after `=`) to avoid leaking accidental secrets.
    throw new Error(`Unrecognized argument: ${flagNameOnly}`);
  }

  return { hasBootstrapFlag, email, displayName };
}

/**
 * Executes the deliberate `--bootstrap-owner` CLI flow.
 * Returns a process exit code (`0` on success, `1` on failure) without ever logging passwords.
 */
export async function runBootstrapOwnerCli(
  argv: readonly string[],
  deps: BootstrapCliDependencies = {}
): Promise<number> {
  const stdout = deps.stdout ?? ((msg: string) => process.stdout.write(`${msg}\n`));
  const stderr = deps.stderr ?? ((msg: string) => process.stderr.write(`${msg}\n`));

  let parsed: ParsedCliArgs;
  try {
    parsed = parseBootstrapArgs(argv);
  } catch (error) {
    stderr(sanitizeErrorMessage(error));
    return 1;
  }

  if (!parsed.hasBootstrapFlag) {
    stderr(
      "Explicit --bootstrap-owner flag is required. Usage: npm run auth:bootstrap-owner (or node dist/server/cli/bootstrap-owner.js --bootstrap-owner)"
    );
    return 1;
  }

  let client: DatabaseClient | null = null;
  try {
    const collect = deps.collectCredentials ?? defaultCollectCredentials;
    const creds = await collect({ email: parsed.email, displayName: parsed.displayName });

    if (creds.password !== creds.confirmPassword) {
      stderr("Password confirmation does not match.");
      return 1;
    }

    if (deps.createDbClient) {
      client = deps.createDbClient();
    } else {
      const dbEnv = loadDatabaseEnv();
      client = createDatabaseClient({
        connectionString: dbEnv.DATABASE_URL,
        max: 1,
        idleTimeoutMillis: dbEnv.DB_IDLE_TIMEOUT_MS,
        connectionTimeoutMillis: dbEnv.DB_CONNECTION_TIMEOUT_MS,
      });
    }

    const owner = await bootstrapOwnerAccount(client, {
      email: creds.email,
      displayName: creds.displayName,
      password: creds.password,
    });

    stdout(`OWNER account created successfully: id=${owner.id}, email=${owner.email}`);
    return 0;
  } catch (error) {
    if (error instanceof OwnerAlreadyExistsError) {
      stderr(error.message);
      return 1;
    }
    stderr(`OWNER bootstrap failed: ${sanitizeErrorMessage(error)}`);
    return 1;
  } finally {
    if (client) {
      await closeDatabaseClient(client);
    }
  }
}

const isDirectEntrypoint =
  typeof process.argv[1] === "string" &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectEntrypoint) {
  void runBootstrapOwnerCli(process.argv.slice(2)).then((exitCode) => {
    process.exit(exitCode);
  });
}
