import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import type { AppDatabase } from "../../db/client.js";
import { InvalidOwnerPasswordError, rotateOwnerTwoFactor } from "./owner-bootstrap.service.js";

const execFileAsync = promisify(execFile);

describe("Owner 2FA rotation CLI & guardrails (unit)", () => {
  const cliPath = path.resolve(process.cwd(), "src/cli/reset-owner-2fa.ts");
  const tsxCli = path.resolve(process.cwd(), "../../node_modules/tsx/dist/cli.mjs");

  it("rejects empty password before opening a database transaction", async () => {
    let transactionCalled = false;
    const fakeDb = {
      transaction: async () => {
        transactionCalled = true;
        throw new Error("Should not open DB transaction on empty password");
      },
    } as unknown as AppDatabase;

    await expect(
      rotateOwnerTwoFactor(
        fakeDb,
        {
          passwordService: { verifyPassword: async () => true },
          totpService: {
            generateEnrollment: () => {
              throw new Error("Should not generate TOTP on empty password");
            },
          },
          recoveryCodesService: {
            generateBatch: () => {
              throw new Error("Should not generate recovery codes on empty password");
            },
          },
        },
        { password: "" },
      ),
    ).rejects.toThrow(InvalidOwnerPasswordError);

    expect(transactionCalled).toBe(false);
  });

  it("CLI refuses insecure --password arguments immediately", async () => {
    let failedAsExpected = false;
    let stderrOutput = "";
    try {
      await execFileAsync(process.execPath, [tsxCli, cliPath, "--password=ShouldNeverBeAccepted"], {
        env: { ...process.env },
      });
    } catch (err: unknown) {
      failedAsExpected = true;
      if (err && typeof err === "object" && "stderr" in err) {
        stderrOutput = String((err as { stderr?: string }).stderr ?? "");
      }
    }

    expect(failedAsExpected).toBe(true);
    expect(stderrOutput).toMatch(/Passing passwords via CLI arguments is prohibited/i);
  });

  it("CLI refuses non-TTY execution so secrets can never be piped to logs or transcripts", async () => {
    let failedAsExpected = false;
    let stderrOutput = "";
    try {
      await execFileAsync(process.execPath, [tsxCli, cliPath], {
        env: { ...process.env },
      });
    } catch (err: unknown) {
      failedAsExpected = true;
      if (err && typeof err === "object" && "stderr" in err) {
        stderrOutput = String((err as { stderr?: string }).stderr ?? "");
      }
    }

    expect(failedAsExpected).toBe(true);
    expect(stderrOutput).toMatch(
      /requires an interactive terminal \(TTY\) for both stdin and stdout/i,
    );
  });
});
