import "dotenv/config";
import readline from "node:readline/promises";
import { stdin as inputStream, stdout as outputStream } from "node:process";
import { loadConfig } from "../config/env.js";
import { createDb } from "../db/client.js";
import {
  getOwnerAccountSummary,
  OwnerNotFoundError,
  PasswordService,
  RecoveryCodesService,
  rotateOwnerTwoFactor,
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

function assertInteractiveLocalTty(): void {
  if (!inputStream.isTTY || !outputStream.isTTY) {
    throw new Error(
      "Owner 2FA rotation requires an interactive terminal (TTY) for both stdin and stdout so passwords, TOTP secrets, and recovery codes are never piped to logs, files, or non-interactive transcripts.",
    );
  }
}

async function promptMaskedPassword(label: string): Promise<string> {
  assertInteractiveLocalTty();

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
          cleanup();
          outputStream.write("\n");
          reject(new Error("2FA rotation aborted by operator."));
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
  assertInteractiveLocalTty();

  const config = loadConfig();
  if (!config.DATABASE_URL) {
    throw new Error("DATABASE_URL must be configured before rotating Owner 2FA credentials.");
  }

  // Validate encryption key before opening DB or prompting operator.
  const cipher = new SecretCipherService(config.TOTP_ENCRYPTION_KEY);
  const passwordService = new PasswordService();
  const totpService = new TotpService(cipher, { issuer: config.TOTP_ISSUER });
  const recoveryCodesService = new RecoveryCodesService(config.TOTP_ENCRYPTION_KEY);

  const dbHandle = createDb(config.DATABASE_URL);

  try {
    const summary = await getOwnerAccountSummary(dbHandle.db);
    if (!summary) {
      throw new OwnerNotFoundError();
    }

    outputStream.write("\n====================================================================\n");
    outputStream.write("OWNER 2FA CREDENTIAL ROTATION (TOTP + RECOVERY CODES)\n");
    outputStream.write("====================================================================\n");
    outputStream.write(`Owner ID:     ${summary.id}\n`);
    outputStream.write(`Username:     ${summary.username}\n`);
    outputStream.write(`Email:        ${summary.email}\n`);
    outputStream.write(`TOTP Enabled: ${summary.totpEnabled ? "yes" : "no"}\n\n`);
    outputStream.write("This operation will atomically:\n");
    outputStream.write("  - Preserve the existing Owner ID, username, email, and password.\n");
    outputStream.write("  - Permanently invalidate the previous TOTP secret.\n");
    outputStream.write("  - Permanently delete all previous recovery codes.\n");
    outputStream.write("  - Revoke any active Owner sessions.\n");
    outputStream.write("  - Generate a fresh TOTP secret and 10 fresh recovery codes.\n\n");

    const rl = readline.createInterface({ input: inputStream, output: outputStream });
    let confirmation = "";
    try {
      confirmation = (await rl.question("Type ROTATE to continue: ")).trim();
    } finally {
      rl.close();
    }

    if (confirmation !== "ROTATE") {
      throw new Error("2FA rotation cancelled (confirmation did not match 'ROTATE').");
    }

    const password = await promptMaskedPassword("Current Owner password: ");

    const result = await rotateOwnerTwoFactor(
      dbHandle.db,
      { passwordService, totpService, recoveryCodesService },
      { password },
    );

    outputStream.write("\n====================================================================\n");
    outputStream.write("OWNER 2FA CREDENTIALS ROTATED SUCCESSFULLY\n");
    outputStream.write("====================================================================\n");
    outputStream.write(`Owner ID:         ${result.ownerId}\n`);
    outputStream.write(`Username:         ${result.username}\n`);
    outputStream.write(`Email:            ${result.email}\n`);
    outputStream.write(`Rotated At (UTC): ${result.rotatedAt.toISOString()}\n`);
    outputStream.write(`Revoked Sessions: ${result.revokedSessionCount}\n\n`);

    outputStream.write("1. ENROLL NEW TOTP SECRET IN YOUR AUTHENTICATOR APP (DISPLAYED ONCE):\n");
    outputStream.write(`   Provisioning URI:  ${result.provisioningUri}\n`);
    outputStream.write(`   Manual Base32 Key: ${result.manualTotpSecret}\n\n`);

    outputStream.write(
      "2. SAVE THESE 10 FRESH ONE-TIME RECOVERY CODES OFFLINE (DISPLAYED ONCE):\n",
    );
    for (const code of result.recoveryCodes) {
      outputStream.write(`   - ${code}\n`);
    }
    outputStream.write("\nWARNING: All previous TOTP codes and recovery codes are now INVALID.\n");
    outputStream.write("Remove the old authenticator entry, save these new secrets offline,\n");
    outputStream.write("and run 'clear' immediately after copying them.\n");
    outputStream.write("====================================================================\n");
  } finally {
    await dbHandle.close();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[owner:reset-2fa] Failed:",
    error instanceof Error ? error.message : "Unexpected error during Owner 2FA rotation.",
  );
  process.exit(1);
});
