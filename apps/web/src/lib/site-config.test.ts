import { describe, expect, it } from "vitest";
import { getInternalApiUrl, getPublicSiteUrl } from "./site-config";

describe("web site-config", () => {
  it("normalizes a valid PUBLIC_SITE_URL to its origin", () => {
    expect(getPublicSiteUrl("https://example-demo.trycloudflare.com/projects")).toBe(
      "https://example-demo.trycloudflare.com",
    );
  });

  it("falls back to loopback default when PUBLIC_SITE_URL is missing, invalid, or uses an unsafe protocol", () => {
    expect(getPublicSiteUrl(undefined)).toBe("http://127.0.0.1:3000");
    expect(getPublicSiteUrl("not-a-url")).toBe("http://127.0.0.1:3000");
    expect(getPublicSiteUrl("javascript:alert(1)")).toBe("http://127.0.0.1:3000");
    expect(getPublicSiteUrl("ftp://files.example.com")).toBe("http://127.0.0.1:3000");
  });

  it("returns default internal API URL when unset", () => {
    expect(getInternalApiUrl(undefined)).toBe("http://127.0.0.1:4000");
  });
});
