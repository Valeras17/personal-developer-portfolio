/**
 * Extracts a PostgreSQL SQLSTATE code from a pg DatabaseError or a Drizzle-wrapped error.
 */
export function getPgErrorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") {
    return null;
  }

  const direct = (error as { code?: unknown }).code;
  if (typeof direct === "string") {
    return direct;
  }

  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === "object") {
    const causeCode = (cause as { code?: unknown }).code;
    if (typeof causeCode === "string") {
      return causeCode;
    }
  }

  return null;
}

export function isPgUniqueViolation(error: unknown): boolean {
  return getPgErrorCode(error) === "23505";
}

export function isPgForeignKeyViolation(error: unknown): boolean {
  return getPgErrorCode(error) === "23503";
}
