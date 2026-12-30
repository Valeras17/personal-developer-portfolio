import type { ContactSubmissionInput } from "@portfolio/shared";

export type ContactFieldName = "name" | "email" | "subject" | "message";
export type ContactFieldErrors = Partial<Record<ContactFieldName, string>>;

export type ContactSubmitResult =
  | { ok: true; message: string }
  | { ok: false; kind: "validation"; message: string; fieldErrors: ContactFieldErrors }
  | { ok: false; kind: "rate_limited"; message: string; retryAfterSeconds?: number }
  | { ok: false; kind: "error"; message: string };

interface ApiErrorPayload {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: {
      fieldErrors?: Record<string, unknown>;
      retryAfterSeconds?: unknown;
    };
  };
}

function extractFieldErrors(raw: Record<string, unknown> | undefined): ContactFieldErrors {
  if (!raw || typeof raw !== "object") return {};
  const result: ContactFieldErrors = {};
  const fields: ContactFieldName[] = ["name", "email", "subject", "message"];
  for (const field of fields) {
    const entry = raw[field];
    if (Array.isArray(entry) && typeof entry[0] === "string" && entry[0].trim().length > 0) {
      result[field] = entry[0].trim();
    }
  }
  return result;
}

export async function submitContactMessage(
  payload: ContactSubmissionInput,
  fetchImpl: typeof fetch = fetch,
): Promise<ContactSubmitResult> {
  try {
    const response = await fetchImpl("/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (response.status === 201 || response.status === 202) {
      let message = "Your message has been received.";
      try {
        const body = (await response.json()) as { message?: unknown };
        if (typeof body.message === "string" && body.message.trim().length > 0) {
          message = body.message.trim();
        }
      } catch {
        // Keep safe default confirmation text.
      }
      return { ok: true, message };
    }

    let errorBody: ApiErrorPayload | null = null;
    try {
      errorBody = (await response.json()) as ApiErrorPayload;
    } catch {
      errorBody = null;
    }

    if (response.status === 400 && errorBody?.error?.code === "VALIDATION_ERROR") {
      const fieldErrors = extractFieldErrors(errorBody.error.details?.fieldErrors);
      return {
        ok: false,
        kind: "validation",
        message: "Please review the highlighted fields and try again.",
        fieldErrors,
      };
    }

    if (response.status === 429) {
      const retryFromBody = errorBody?.error?.details?.retryAfterSeconds;
      const retryHeader = response.headers.get("retry-after");
      const parsedHeader = retryHeader ? Number.parseInt(retryHeader, 10) : Number.NaN;
      const retryAfterSeconds =
        typeof retryFromBody === "number" && retryFromBody > 0
          ? retryFromBody
          : Number.isFinite(parsedHeader) && parsedHeader > 0
            ? parsedHeader
            : undefined;

      const waitNote =
        retryAfterSeconds && retryAfterSeconds >= 60
          ? ` Please wait about ${Math.ceil(retryAfterSeconds / 60)} minute${Math.ceil(retryAfterSeconds / 60) === 1 ? "" : "s"} before trying again.`
          : " Please wait a moment before trying again.";

      return {
        ok: false,
        kind: "rate_limited",
        message: `Too many messages were sent recently.${waitNote}`,
        retryAfterSeconds,
      };
    }

    return {
      ok: false,
      kind: "error",
      message: "Unable to send your message right now. Please try again shortly.",
    };
  } catch {
    return {
      ok: false,
      kind: "error",
      message: "Unable to reach the server. Please check your connection and try again.",
    };
  }
}
