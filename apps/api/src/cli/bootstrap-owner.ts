import "dotenv/config";
import readline from "node:readline/promises";
import { stdin as inputStream, stdout as outputStream } from "node:process";
import { loadConfig } from "../config/env.js";
import { createDb } from "../db/client.js";
import {
  bootstrapOwner,
  hasExistingOwner,
  OwnerAlreadyExistsError,
  PasswordService,
  RecoveryCodesService,
  SecretCipherService,
  TotpService,
} from "../modules/auth/index.js";

function rejectInsecureCliArguments(argv: string[]): void {
  for (const arg of argv) {
    if (
      arg === "--password" ||
      arg === "-p" ||
      arg.startsWith("--password=") ||
      arg.startsWith("-p=")
    ) {
      throw new Error(
        "Passing passwords via CLI arguments is prohibited (risk of shell history/process exposure). Run interactively without password flags.",
      );
    }
  }
}

async function promptText(rl: readline.Interface, label: string): Promise<string> {
  const answer = await rl.question(label);
  return answer.trim();
}

async function promptMaskedPassword(label: string): Promise<string> {
  if (!inputStream.isTTY) {
    throw new Error(
      "Owner bootstrap requires an interactive terminal (TTY) to enter the password securely without echoing.",
    );
  }

  outputStream.write(label);
  inputStream.setRawMode(true);
  inputStream.resume();
  inputStream.setEncoding("utf8");

  return new Promise<string>((resolve, reject) => {
    let buffer = "";

    const cleanup = () => {
      inputStream.setRawMode(false);
      inputStream.pause();
      inputStream.removeListener("data", onData);
    };

    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") {
          // Ctrl+C
          cleanup();
          outputStream.write("\n");
          reject(new Error("Bootstrap aborted by operator."));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          cleanup();
          outputStream.write("\n");
          resolve(buffer);
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (buffer.length > 0) {
            buffer = buffer.slice(0, -1);
          }
          continue;
        }
        buffer += ch;
      }
    };

    inputStream.on("data", onData);
  });
}

async function main(): Promise<void> {
  rejectInsecureCliArguments(process.argv.slice(2));

  const config = loadConfig();
  if (!config.DATABASE_URL) {
    throw new Error("DATABASE_URL must be configured before running owner bootstrap.");
  }

  // Validate encryption key before opening DB or prompting operator.
  const cipher = new SecretCipherService(config.TOTP_ENCRYPTION_KEY);
  const passwordService = new PasswordService();
  const totpService = new TotpService(cipher, { issuer: config.TOTP_ISSUER });
  const recoveryCodesService = new RecoveryCodesService(config.TOTP_ENCRYPTION_KEY);

  const dbHandle = createDb(config.DATABASE_URL);

  try {
    if (await hasExistingOwner(dbHandle.db)) {
      throw new OwnerAlreadyExistsError();
    }

    const rl = readline.createInterface({ input: inputStream, output: outputStream });
    let username = "";
    let email = "";
    try {
      username = await promptText(rl, "Owner username (3-64 chars, letters/digits/._-): ");
      email = await promptText(rl, "Owner email: ");
    } finally {
      rl.close();
    }

    const password = await promptMaskedPassword(
      "Owner password (min 12 chars, upper+lower+digit+symbol): ",
    );
    const confirmation = await promptMaskedPassword("Confirm owner password: ");

    if (password !== confirmation) {
      throw new Error("Password confirmation does not match.");
    }

    const result = await bootstrapOwner(
      dbHandle.db,
      { passwordService, totpService, recoveryCodesService },
      { username, email, password },
    );

    outputStream.write("\n====================================================================\n");
    outputStream.write("OWNER ACCOUNT CREATED SUCCESSFULLY\n");
    outputStream.write("====================================================================\n");
    outputStream.write(`Owner ID:  ${result.ownerId}\n`);
    outputStream.write(`Username:  ${result.username}\n`);
    outputStream.write(`Email:     ${result.email}\n\n`);

    outputStream.write("1. CONFIGURE YOUR TOTP AUTHENTICATOR APP (DISPLAYED ONCE):\n");
    outputStream.write(`   Provisioning URI: ${result.provisioningUri}\n`);
    outputStream.write(`   Manual Base32 Key: ${result.manualTotpSecret}\n\n`);

    outputStream.write("2. SAVE THESE ONE-TIME RECOVERY CODES OFFLINE (DISPLAYED ONCE):\n");
    for (const code of result.recoveryCodes) {
      outputStream.write(`   - ${code}\n`);
    }
    outputStream.write("\nWARNING: These recovery codes and TOTP setup key will NEVER be shown\n");
    outputStream.write("again. Store them securely in a password manager or offline vault.\n");
    outputStream.write("====================================================================\n");
  } finally {
    await dbHandle.close();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[owner:bootstrap] Failed:",
    error instanceof Error ? error.message : "Unexpected error during owner bootstrap.",
  );
  process.exit(1);
});
