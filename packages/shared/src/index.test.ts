import { describe, expect, it } from "vitest";
import { contactSubmissionSchema, healthResponseSchema } from "./index.js";

describe("@portfolio/shared schemas", () => {
  it("validates a well-formed health response", () => {
    const parsed = healthResponseSchema.parse({
      status: "ok",
      service: "portfolio-api",
      timestamp: new Date().toISOString(),
      environment: "test",
      dependencies: {
        postgres: "configured",
        mongodbAtlas: "not_configured",
      },
    });
    expect(parsed.status).toBe("ok");
  });

  it("rejects invalid contact submissions", () => {
    const result = contactSubmissionSchema.safeParse({
      name: "A",
      email: "not-an-email",
      subject: "Hi",
      message: "short",
    });
    expect(result.success).toBe(false);
  });

  it("accepts and trims valid contact submissions", () => {
    const parsed = contactSubmissionSchema.parse({
      name: "  Alex Engineer  ",
      email: "alex@example.com",
      subject: "Full-Stack Role",
      message: "Hello, I reviewed your portfolio and would like to discuss a backend position.",
    });
    expect(parsed.name).toBe("Alex Engineer");
  });
});
