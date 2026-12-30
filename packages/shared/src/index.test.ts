import { describe, expect, it } from "vitest";
import {
  contactSubmissionSchema,
  createProjectSchema,
  healthResponseSchema,
  updateSeoSchema,
} from "./index.js";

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

  it("accepts and trims valid contact submissions and rejects unexpected fields", () => {
    const parsed = contactSubmissionSchema.parse({
      name: "  Alex Engineer  ",
      email: "Alex@Example.com",
      subject: "Full-Stack Role",
      message: "Hello, I reviewed your portfolio and would like to discuss a backend position.",
    });
    expect(parsed.name).toBe("Alex Engineer");
    expect(parsed.email).toBe("alex@example.com");

    expect(
      contactSubmissionSchema.safeParse({
        name: "Alex Engineer",
        email: "alex@example.com",
        subject: "Full-Stack Role",
        message: "Hello, I reviewed your portfolio and would like to discuss a backend position.",
        unexpectedField: true,
      }).success,
    ).toBe(false);
  });

  it("normalizes project slugs and rejects unsafe URLs or HTML in SEO fields", () => {
    const project = createProjectSchema.parse({
      slug: "  My-Project-1 ",
      title: "My Project",
      summary: "Production full-stack project summary.",
      technologies: ["React", "React", "PostgreSQL"],
    });
    expect(project.slug).toBe("my-project-1");
    expect(project.technologies).toEqual(["React", "PostgreSQL"]);

    expect(
      updateSeoSchema.safeParse({ socialLinks: { github: "javascript:alert(1)" } }).success,
    ).toBe(false);
    expect(updateSeoSchema.safeParse({ seoTitle: "<b>Unsafe</b>" }).success).toBe(false);
  });
});
