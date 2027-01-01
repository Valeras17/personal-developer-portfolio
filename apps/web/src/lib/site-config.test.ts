import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getInternalApiUrl, getPublicSiteUrl } from "./site-config";

describe("web site-config", () => {
  const originalPublicSiteUrl = process.env.PUBLIC_SITE_URL;
  const originalPublicSiteUrlFile = process.env.PUBLIC_SITE_URL_FILE;

  afterEach(() => {
    if (originalPublicSiteUrl === undefined) {
      delete process.env.PUBLIC_SITE_URL;
    } else {
      process.env.PUBLIC_SITE_URL = originalPublicSiteUrl;
    }
    if (originalPublicSiteUrlFile === undefined) {
      delete process.env.PUBLIC_SITE_URL_FILE;
    } else {
      process.env.PUBLIC_SITE_URL_FILE = originalPublicSiteUrlFile;
    }
  });

  it("normalizes a valid PUBLIC_SITE_URL to its origin", () => {
    expect(getPublicSiteUrl("https://example-demo.trycloudflare.com/projects")).toBe(
      "https://example-demo.trycloudflare.com",
    );
  });

  it("falls back to loopback default when PUBLIC_SITE_URL is missing, invalid, or uses an unsafe protocol", () => {
    expect(getPublicSiteUrl("")).toBe("http://127.0.0.1:3000");
    expect(getPublicSiteUrl("not-a-url")).toBe("http://127.0.0.1:3000");
    expect(getPublicSiteUrl("javascript:alert(1)")).toBe("http://127.0.0.1:3000");
    expect(getPublicSiteUrl("ftp://files.example.com")).toBe("http://127.0.0.1:3000");
  });

  it("reads runtime PUBLIC_SITE_URL dynamically and uses PUBLIC_SITE_URL_FILE when unset or loopback (BUG-005)", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-site-cfg-"));
    const urlFile = path.join(tmpDir, "tunnel_url.txt");
    try {
      fs.writeFileSync(urlFile, "https://live-tunnel.trycloudflare.com\n", "utf8");

      // Unset PUBLIC_SITE_URL -> uses tunnel URL file
      delete process.env.PUBLIC_SITE_URL;
      process.env.PUBLIC_SITE_URL_FILE = urlFile;
      expect(getPublicSiteUrl()).toBe("https://live-tunnel.trycloudflare.com");

      // Loopback PUBLIC_SITE_URL -> prefers active Quick Tunnel URL file
      process.env.PUBLIC_SITE_URL = "http://127.0.0.1:8081";
      expect(getPublicSiteUrl()).toBe("https://live-tunnel.trycloudflare.com");

      // Non-loopback custom domain always takes precedence over tunnel URL file
      process.env.PUBLIC_SITE_URL = "https://portfolio.example.dev/some/path";
      expect(getPublicSiteUrl()).toBe("https://portfolio.example.dev");

      // Corrupt or missing file falls back cleanly to configured loopback origin
      process.env.PUBLIC_SITE_URL = "http://127.0.0.1:8081";
      fs.writeFileSync(urlFile, "javascript:alert(1)\n", "utf8");
      expect(getPublicSiteUrl()).toBe("http://127.0.0.1:8081");

      process.env.PUBLIC_SITE_URL_FILE = path.join(tmpDir, "does-not-exist.txt");
      expect(getPublicSiteUrl()).toBe("http://127.0.0.1:8081");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("returns default internal API URL when unset", () => {
    expect(getInternalApiUrl(undefined)).toBe("http://127.0.0.1:4000");
  });
});
