import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { generate } from "otplib";
import {
  makeValidMp4Buffer,
  makeValidPdfBuffer,
  makeValidPngBuffer,
} from "./support/media-fixtures.js";

interface E2eContext {
  username: string;
  email: string;
  password: string;
  manualTotpSecret: string;
  recoveryCodes: string[];
  mediaDir: string;
  baseUrl: string;
}

const CONTEXT_PATH = path.resolve(process.cwd(), ".local-data", "e2e-runtime", "context.json");
const SCREENSHOTS_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_SCREENSHOTS_DIR || path.join(".local-data", "qa-screenshots", "stage-8b"),
);

function loadE2eContext(): E2eContext {
  return JSON.parse(fs.readFileSync(CONTEXT_PATH, "utf8")) as E2eContext;
}

function listFilesRecursive(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

async function loginWithTotp(page: Page, ctx: E2eContext): Promise<void> {
  await page.goto("/admin/login");
  await page.getByLabel(/Username or email/i).fill(ctx.username);
  await page.getByLabel(/Password/i).fill(ctx.password);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("button", { name: "Authenticator code" })).toBeVisible();
  const code = await generate({ secret: ctx.manualTotpSecret });
  await page.getByLabel(/Authenticator code/i).fill(code);
  await page.getByRole("button", { name: "Verify and sign in" }).click();

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText(`Signed in as ${ctx.username}`)).toBeVisible();
}

test.describe.serial("Personal Developer Portfolio — Full-Stack E2E", () => {
  test("1. Auth boundary, 2-step TOTP login, logout, and single-use recovery code", async ({
    page,
  }) => {
    const ctx = loadE2eContext();

    // Unauthenticated /admin redirects to /admin/login
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Administrator sign in" }),
    ).toBeVisible();

    // Invalid credentials show error alert
    await page.getByLabel(/Username or email/i).fill(ctx.username);
    await page.getByLabel(/Password/i).fill("WrongPassword!123");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText(
      /Invalid username, email, or password/i,
    );

    // Valid TOTP two-step login
    await loginWithTotp(page, ctx);

    // Logout blocks /admin again
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);

    // Login using single-use recovery code
    const recoveryCode = ctx.recoveryCodes[0]!;
    await page.getByLabel(/Username or email/i).fill(ctx.email);
    await page.getByLabel(/Password/i).fill(ctx.password);
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByRole("button", { name: "Recovery code" }).click();
    await page.getByLabel(/Recovery code/i).fill(recoveryCode);
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText(`Signed in as ${ctx.username}`)).toBeVisible();

    // Sign out and verify consumed recovery code is rejected on reuse
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/login/);

    await page.getByLabel(/Username or email/i).fill(ctx.email);
    await page.getByLabel(/Password/i).fill(ctx.password);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Recovery code" }).click();
    await page.getByLabel(/Recovery code/i).fill(recoveryCode);
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText(/invalid/i);
  });

  test("2. Admin CRUD: Profile, SEO, Skills, CV, Projects, Media uploads, Orphan cleanup, Cloud Demo", async ({
    page,
    request,
  }) => {
    const ctx = loadE2eContext();
    await loginWithTotp(page, ctx);

    // Profile & About
    await page.goto("/admin/profile");
    await page.getByLabel(/^Full name/i).fill("Alex Morgan");
    await page.getByLabel(/^Public contact email/i).fill("alex@portfolio.test");
    await page
      .getByLabel(/^Professional headline/i)
      .fill("Full-Stack TypeScript & Systems Engineer");
    await page
      .getByLabel(/^Short summary/i)
      .fill("Building resilient web platforms with Next.js, Express, and PostgreSQL.");
    await page
      .getByLabel(/^About biography/i)
      .fill(
        "Focused on modular monolith architecture, predictable data models, and fast accessible web interfaces.\n\nDeployed end-to-end on self-hosted Linux and ARM64 hardware.",
      );
    await page.getByLabel(/^Location/i).fill("Tel Aviv / Remote");
    await page.getByLabel(/^Availability/i).fill("Available for full-stack roles");
    await page.getByLabel(/GitHub URL/i).fill("https://github.com/Valeras17");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("status").filter({ hasText: /saved/i })).toBeVisible();

    // Default SEO
    await page
      .getByLabel(/^Default SEO title/i)
      .fill("Alex Morgan — Full-Stack Developer Portfolio");
    await page
      .getByLabel(/^Default SEO description/i)
      .fill(
        "Engineering portfolio featuring Next.js 16, Express 5, PostgreSQL 18, and local media streaming.",
      );
    await page.getByRole("button", { name: "Save SEO settings" }).click();
    await expect(page.getByRole("status").filter({ hasText: /saved/i })).toBeVisible();

    // Skills CRUD
    await page.goto("/admin/skills");
    await page.getByLabel(/^Category/i).fill("Frontend");
    await page.getByLabel(/^Skill name/i).fill("Next.js 16");
    await page.getByLabel(/^Proficiency/i).fill("Advanced");
    await page.getByRole("button", { name: "Add skill" }).click();
    await expect(page.getByText("Next.js 16", { exact: true })).toBeVisible();

    await page.getByLabel(/^Category/i).fill("Backend");
    await page.getByLabel(/^Skill name/i).fill("PostgreSQL 18");
    await page.getByLabel(/^Proficiency/i).fill("Production");
    await page.getByRole("button", { name: "Add skill" }).click();
    await expect(page.getByText("PostgreSQL 18", { exact: true })).toBeVisible();

    await page.getByLabel(/^Category/i).fill("Tooling");
    await page.getByLabel(/^Skill name/i).fill("Temporary Skill");
    await page.getByRole("button", { name: "Add skill" }).click();
    await expect(page.getByText("Temporary Skill", { exact: true })).toBeVisible();

    const tempSkillRow = page.locator("li", { hasText: "Temporary Skill" });
    await tempSkillRow.getByRole("button", { name: "Delete" }).click();
    await tempSkillRow.getByRole("button", { name: "Confirm delete" }).click();
    await expect(page.getByText("Temporary Skill", { exact: true })).not.toBeVisible();

    // CV PDF Upload
    await page.goto("/admin/cv");
    await page.locator('input[type="file"]').setInputFiles({
      name: "Alex_Morgan_CV.pdf",
      mimeType: "application/pdf",
      buffer: makeValidPdfBuffer("Alex Morgan - Resume / CV"),
    });
    await page.getByRole("button", { name: /Upload/i }).click();
    await expect(page.getByText("Alex_Morgan_CV.pdf").first()).toBeVisible();

    // Projects CRUD: Create Draft project and verify 404 isolation
    await page.goto("/admin/projects");
    await page.getByLabel(/^Title/i).fill("Internal Draft v2");
    await page.getByLabel(/^URL slug/i).fill("internal-draft-v2");
    await page.getByLabel(/^Summary/i).fill("Private draft project that must stay hidden.");
    await page.getByLabel(/Visibility status/i).selectOption("draft");
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(
      page.getByRole("heading", { name: /Edit project: Internal Draft v2/i }),
    ).toBeVisible();

    const draftCheck = await request.get("/projects/internal-draft-v2");
    expect(draftCheck.status()).toBe(404);

    // Create Published + Featured project with PNG, MP4, and PDF media
    await page.getByRole("button", { name: "New project" }).first().click();
    await page.getByLabel(/^Title/i).fill("Self-Hosted ARM64 Cloud");
    await page.getByLabel(/^URL slug/i).fill("self-hosted-arm64-cloud");
    await page
      .getByLabel(/^Summary/i)
      .fill("Full-stack portfolio runtime deployed on Android Termux behind Cloudflare Tunnel.");
    await page.getByLabel(/^Technologies/i).fill("Next.js, TypeScript, Express 5, PostgreSQL");
    await page
      .getByLabel(/^Purpose/i)
      .fill("Demonstrate end-to-end engineering ownership on real constrained hardware.");
    await page
      .getByLabel(/Engineering challenges/i)
      .fill("ARM64 native module compatibility, SELinux hard-link limits, and HTTP Range seeking.");
    await page
      .getByLabel(/Implementation details/i)
      .fill(
        "Pure-JS Next.js standalone build paired with native Termux Express dependencies and Nginx.",
      );
    await page
      .getByLabel(/Repository URL/i)
      .fill("https://github.com/Valeras17/personal-developer-portfolio");
    await page.getByLabel(/Visibility status/i).selectOption("published");
    await page.getByLabel(/Feature on Home page/i).check();
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(
      page.getByRole("heading", { name: /Edit project: Self-Hosted ARM64 Cloud/i }),
    ).toBeVisible();

    // Upload PNG screenshot
    await page.locator("#project-media-file").setInputFiles({
      name: "architecture-sheet.png",
      mimeType: "image/png",
      buffer: makeValidPngBuffer(640, 360),
    });
    await page.locator("#project-media-alt").fill("Architecture blueprint diagram");
    await page.locator("#project-media-caption").fill("Single-origin Nginx reverse proxy topology");
    await page.getByRole("button", { name: "Upload to project" }).click();
    await expect(page.getByText("architecture-sheet.png").first()).toBeVisible();

    // Upload MP4 demo video
    await page.locator("#project-media-file").setInputFiles({
      name: "demo-clip.mp4",
      mimeType: "video/mp4",
      buffer: makeValidMp4Buffer(16_384),
    });
    await page.locator("#project-media-alt").fill("Runtime walkthrough video");
    await page.locator("#project-media-caption").fill("HTTP 206 byte-range video streaming test");
    await page.getByRole("button", { name: "Upload to project" }).click();
    await expect(page.getByText("demo-clip.mp4").first()).toBeVisible();

    // Upload PDF presentation
    await page.locator("#project-media-file").setInputFiles({
      name: "architecture-deck.pdf",
      mimeType: "application/pdf",
      buffer: makeValidPdfBuffer("Self-Hosted ARM64 Architecture Deck"),
    });
    await page.locator("#project-media-alt").fill("Architecture deck PDF");
    await page.locator("#project-media-caption").fill("Technical architecture overview (PDF)");
    await page.getByRole("button", { name: "Upload to project" }).click();
    await expect(page.getByText("architecture-deck.pdf").first()).toBeVisible();

    // BUG-002 E2E regression: temporary project with PNG + MP4 deleted removes physical files from disk
    const filesBeforeTemp = new Set(listFilesRecursive(ctx.mediaDir));
    await page.getByRole("button", { name: "New project" }).first().click();
    await page.getByLabel(/^Title/i).fill("Temp Orphan Check");
    await page.getByLabel(/^URL slug/i).fill("temp-orphan-check");
    await page.getByLabel(/^Summary/i).fill("Temporary project verifying physical file cleanup.");
    await page.getByLabel(/Visibility status/i).selectOption("draft");
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(
      page.getByRole("heading", { name: /Edit project: Temp Orphan Check/i }),
    ).toBeVisible();

    await page.locator("#project-media-file").setInputFiles({
      name: "orphan-img.png",
      mimeType: "image/png",
      buffer: makeValidPngBuffer(120, 80),
    });
    await page.getByRole("button", { name: "Upload to project" }).click();
    await expect(page.getByText("orphan-img.png").first()).toBeVisible();

    await page.locator("#project-media-file").setInputFiles({
      name: "orphan-vid.mp4",
      mimeType: "video/mp4",
      buffer: makeValidMp4Buffer(4096),
    });
    await page.getByRole("button", { name: "Upload to project" }).click();
    await expect(page.getByText("orphan-vid.mp4").first()).toBeVisible();

    const filesAfterTempUpload = listFilesRecursive(ctx.mediaDir);
    const tempProjectFiles = filesAfterTempUpload.filter(
      (filePath) => !filesBeforeTemp.has(filePath),
    );
    expect(tempProjectFiles).toHaveLength(2);

    const tempRow = page.locator("li", { hasText: "Temp Orphan Check" });
    await tempRow.getByRole("button", { name: "Delete" }).click();
    await tempRow.getByRole("button", { name: "Confirm delete" }).click();
    await expect(tempRow).toHaveCount(0);

    for (const filePath of tempProjectFiles) {
      expect(fs.existsSync(filePath)).toBe(false);
    }

    // Cloud Demo graceful disabled status check
    await page.goto("/admin/cloud-demo");
    await expect(
      page.getByRole("heading", { level: 1, name: /Cloud Database Demo/i }),
    ).toBeVisible();
    await expect(page.getByText(/not configured|disabled/i).first()).toBeVisible();
  });

  test("3. Public pages, filter, lightbox, 404, /cv download, HTTP 206 video Range, sitemap & robots", async ({
    page,
    request,
  }) => {
    // Home
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Alex Morgan" })).toBeVisible();
    await expect(page.getByText("Self-Hosted ARM64 Cloud")).toBeVisible();

    // About & Skills
    await page.goto("/about");
    await expect(page.getByRole("heading", { level: 1, name: /About Alex Morgan/i })).toBeVisible();
    await page.goto("/skills");
    await expect(page.getByText("Next.js 16")).toBeVisible();
    await expect(page.getByText("PostgreSQL 18")).toBeVisible();

    // Projects Gallery + filter
    await page.goto("/projects");
    await page.getByRole("button", { name: "PostgreSQL" }).click();
    await expect(page).toHaveURL(/\?technology=PostgreSQL/);
    await expect(page.getByText("Self-Hosted ARM64 Cloud")).toBeVisible();
    await page.getByRole("button", { name: /All \(/i }).click();
    await expect(page.getByText("Self-Hosted ARM64 Cloud")).toBeVisible();

    // Project Detail + image lightbox keyboard handling
    await page.goto("/projects/self-hosted-arm64-cloud");
    await expect(
      page.getByRole("heading", { level: 1, name: "Self-Hosted ARM64 Cloud" }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Enlarge image:/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();

    // Verify video HTTP 206 Partial Content Range response
    const videoSrc = await page.locator("video source").getAttribute("src");
    expect(videoSrc).toMatch(/^\/media\//);
    const rangeRes = await request.get(videoSrc!, {
      headers: { Range: "bytes=0-255" },
    });
    expect(rangeRes.status()).toBe(206);
    expect(rangeRes.headers()["accept-ranges"]).toBe("bytes");
    expect(rangeRes.headers()["content-range"]).toMatch(/^bytes 0-255\//);
    const rangeBody = await rangeRes.body();
    expect(rangeBody.byteLength).toBe(256);

    // Unknown slug returns HTTP 404
    const notFoundRes = await request.get("/projects/unknown-nonexistent-slug");
    expect(notFoundRes.status()).toBe(404);

    // /cv renders iframe + Download PDF + Open in new tab
    await page.goto("/cv");
    await expect(page.locator("iframe")).toBeVisible();
    const downloadLink = page.getByRole("link", { name: "Download PDF" });
    await expect(downloadLink).toBeVisible();
    const downloadHref = await downloadLink.getAttribute("href");
    expect(downloadHref).toMatch(/^\/media\/.+\?download=1$/);
    await expect(page.getByRole("link", { name: "Open in new tab" })).toBeVisible();

    const pdfDownloadRes = await request.get(downloadHref!);
    expect(pdfDownloadRes.status()).toBe(200);
    expect(pdfDownloadRes.headers()["content-type"]).toContain("application/pdf");
    expect(pdfDownloadRes.headers()["content-disposition"]).toContain("attachment");

    // /sitemap.xml and /robots.txt
    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).toContain("/projects/self-hosted-arm64-cloud");
    expect(sitemapText).toContain("/cv");
    expect(sitemapText).not.toContain("internal-draft-v2");
    expect(sitemapText).not.toContain("/admin");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain("Disallow: /admin");
    expect(robotsText).toContain("Disallow: /api");
  });

  test("4. Contact form validation, submission, and /admin/messages triage", async ({ page }) => {
    const ctx = loadE2eContext();

    await page.goto("/contact");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator("main").getByRole("alert").first()).toContainText(
      /fix the highlighted form errors/i,
    );

    await page.getByLabel(/^Name/i).fill("Sam Recruiter");
    await page.getByLabel(/^Email/i).fill("sam@recruiter.test");
    await page.getByLabel(/^Subject/i).fill("Full-Stack Interview Request");
    await page
      .getByLabel(/^Message/i)
      .fill("Hello Alex, we reviewed your portfolio and would like to schedule an interview.");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("status")).toContainText(/received/i);

    await loginWithTotp(page, ctx);
    await page.goto("/admin/messages");
    const inboxList = page.getByRole("region", { name: "Message list" });
    await expect(inboxList.getByText("Full-Stack Interview Request")).toBeVisible();
    await inboxList.getByText("Full-Stack Interview Request").click();
    await page.getByRole("button", { name: "Mark as read" }).click();
    await expect(page.getByRole("button", { name: "Mark as unread" })).toBeVisible();

    await page.getByRole("button", { name: "Delete message" }).click();
    await page.getByRole("button", { name: "Confirm delete" }).click();
    await expect(page.getByText("Full-Stack Interview Request", { exact: true })).toHaveCount(0);
  });

  test("5. Desktop (1440x900) and Mobile (390x844) responsive checks & screenshots", async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

    const routes: Array<{ path: string; name: string }> = [
      { path: "/", name: "home" },
      { path: "/projects", name: "projects" },
      { path: "/projects/self-hosted-arm64-cloud", name: "project-detail" },
      { path: "/cv", name: "cv" },
      { path: "/contact", name: "contact" },
    ];

    // Desktop pass
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const route of routes) {
      await page.goto(route.path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Desktop horizontal overflow on ${route.path}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, `desktop-${route.name}.png`),
        fullPage: true,
      });
    }

    // Mobile pass + mobile navigation drawer keyboard UX
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const menuToggle = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menuToggle).toBeVisible();
    await menuToggle.click();
    await expect(page.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(menuToggle).toHaveAttribute("aria-expanded", "false");
    await expect(menuToggle).toBeFocused();

    for (const route of routes) {
      await page.goto(route.path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Mobile horizontal overflow on ${route.path}`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, `mobile-${route.name}.png`),
        fullPage: true,
      });
    }
  });
});
