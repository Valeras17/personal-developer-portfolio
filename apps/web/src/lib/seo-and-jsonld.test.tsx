import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PublicAboutDto, PublicProfileDto, PublicProjectDetailDto } from "@portfolio/shared";
import { JsonLdScript } from "@/components/seo";
import {
  buildHomeJsonLd,
  buildProfilePageJsonLd,
  buildProjectDetailJsonLd,
  buildProjectsCollectionJsonLd,
  serializeJsonLd,
} from "./json-ld";
import { buildCanonicalUrl, buildPageMetadata, buildPublicMediaUrl } from "./seo";

const ORIGIN = "https://portfolio.example.dev";

describe("Central SEO configuration and JSON-LD builders", () => {
  it("constructs absolute canonical URLs and validates public media UUIDs", () => {
    expect(buildCanonicalUrl("/", ORIGIN)).toBe("https://portfolio.example.dev/");
    expect(buildCanonicalUrl("/projects/", ORIGIN)).toBe("https://portfolio.example.dev/projects");
    expect(buildCanonicalUrl("about", ORIGIN)).toBe("https://portfolio.example.dev/about");

    expect(buildPublicMediaUrl("11111111-1111-4111-8111-111111111111", ORIGIN)).toBe(
      "https://portfolio.example.dev/media/11111111-1111-4111-8111-111111111111",
    );
    expect(buildPublicMediaUrl("../etc/passwd", ORIGIN)).toBeNull();
    expect(buildPublicMediaUrl(null, ORIGIN)).toBeNull();
  });

  it("builds Open Graph and Twitter metadata with image only when a real image exists", () => {
    const withoutImage = buildPageMetadata({
      title: "Skills",
      description: "Engineering skills.",
      pathname: "/skills",
      overrideOrigin: ORIGIN,
    });
    expect(withoutImage.alternates).toEqual({ canonical: "https://portfolio.example.dev/skills" });
    expect(withoutImage.openGraph).not.toHaveProperty("images");
    expect(withoutImage.twitter).toMatchObject({ card: "summary" });

    const withImage = buildPageMetadata({
      title: "Edge Portfolio",
      description: "Self-hosted portfolio.",
      pathname: "/projects/edge-portfolio",
      ogType: "article",
      publishedTime: "2026-12-30T10:00:00.000Z",
      image: {
        url: "https://portfolio.example.dev/media/11111111-1111-4111-8111-111111111111",
        alt: "Architecture diagram",
        type: "image/png",
      },
      overrideOrigin: ORIGIN,
    });
    expect(withImage.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["https://portfolio.example.dev/media/11111111-1111-4111-8111-111111111111"],
    });
  });

  it("escapes script-breaking HTML characters in serializeJsonLd while preserving valid JSON", () => {
    const malicious = {
      "@context": "https://schema.org",
      "@type": "CreativeWork",
      name: `</script><script>alert("xss")</script> & R&D`,
      description: "Line\u2028Break\u2029Test",
    };

    const serialized = serializeJsonLd(malicious);
    expect(serialized).not.toContain("</script>");
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).not.toContain("&");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(serialized).toContain("\\u0026");

    // Must remain 100% valid RFC 8259 JSON decoding back to exact original values
    expect(JSON.parse(serialized)).toEqual(malicious);

    const { container } = render(<JsonLdScript data={malicious} />);
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script).not.toBeNull();
    expect(JSON.parse(script!.innerHTML)).toEqual(malicious);
  });

  it("emits accurate Schema.org entities grounded in API data without fabricating Person when uninitialized", () => {
    const uninitializedHome = buildHomeJsonLd(null, ORIGIN);
    const uninitGraph = uninitializedHome["@graph"] as Array<Record<string, unknown>>;
    expect(uninitGraph).toHaveLength(1);
    expect(uninitGraph[0]?.["@type"]).toBe("WebSite");
    expect(uninitGraph[0]).not.toHaveProperty("author");

    const profile: PublicProfileDto = {
      fullName: "Elena Vance",
      headline: "Full-Stack Engineer",
      shortSummary: "Builds PostgreSQL and Next.js systems.",
      location: "Tallinn",
      availabilityText: "Open",
      contactEmail: "elena@example.dev",
      socialLinks: { github: "https://github.com/elenavance" },
      hasCv: false,
      activeCvMediaId: null,
      seo: {
        canonicalBaseUrl: ORIGIN,
        title: "Elena Vance",
        description: "Engineering portfolio.",
        siteName: "Elena Vance",
        ogImageMediaId: "11111111-1111-4111-8111-111111111111",
        socialLinks: { github: "https://github.com/elenavance" },
      },
    };

    const initializedHome = buildHomeJsonLd(profile, ORIGIN);
    const homeGraph = initializedHome["@graph"] as Array<Record<string, unknown>>;
    expect(homeGraph.map((n) => n["@type"])).toEqual(["WebSite", "Person"]);
    expect(homeGraph[1]).toMatchObject({
      "@id": "https://portfolio.example.dev/#person",
      name: "Elena Vance",
      jobTitle: "Full-Stack Engineer",
      sameAs: ["https://github.com/elenavance"],
      image: "https://portfolio.example.dev/media/11111111-1111-4111-8111-111111111111",
    });

    const about: PublicAboutDto = {
      fullName: "Elena Vance",
      headline: "Full-Stack Engineer",
      shortSummary: "Builds PostgreSQL and Next.js systems.",
      aboutContent: "Details",
      location: "Tallinn",
      availabilityText: "Open",
      contactEmail: "elena@example.dev",
      socialLinks: { github: "https://github.com/elenavance" },
      hasCv: false,
      activeCvMediaId: null,
    };
    const aboutLd = buildProfilePageJsonLd(about, ORIGIN);
    const aboutGraph = aboutLd["@graph"] as Array<Record<string, unknown>>;
    expect(aboutGraph.map((n) => n["@type"])).toEqual(["ProfilePage", "BreadcrumbList"]);

    const project: PublicProjectDetailDto = {
      id: "p1",
      slug: "edge-portfolio",
      title: "Edge Portfolio",
      summary: "Self-hosted portfolio runtime.",
      purpose: "Purpose",
      challenges: "Challenges",
      implementation: "Implementation",
      technologies: ["Next.js", "PostgreSQL"],
      repoUrl: "https://github.com/elenavance/edge-portfolio",
      liveUrl: "https://portfolio.example.dev",
      featured: true,
      sortOrder: 0,
      publishedAt: "2026-12-30T10:00:00.000Z",
      media: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          kind: "image",
          originalFilename: "cover.png",
          mimeType: "image/png",
          sizeBytes: 12000,
          altText: "Cover",
          caption: "",
          sortOrder: 0,
        },
      ],
    };

    const projectLd = buildProjectDetailJsonLd(project, "Elena Vance", ORIGIN);
    const projectGraph = projectLd["@graph"] as Array<Record<string, unknown>>;
    expect(projectGraph.map((n) => n["@type"])).toEqual(["SoftwareSourceCode", "BreadcrumbList"]);
    expect(projectGraph[0]).toMatchObject({
      codeRepository: "https://github.com/elenavance/edge-portfolio",
      keywords: "Next.js, PostgreSQL",
      image: ["https://portfolio.example.dev/media/22222222-2222-4222-8222-222222222222"],
    });
    expect(JSON.stringify(projectLd)).not.toContain("storageKey");

    const collectionLd = buildProjectsCollectionJsonLd([project], ORIGIN);
    const collectionGraph = collectionLd["@graph"] as Array<Record<string, unknown>>;
    expect(collectionGraph.map((n) => n["@type"])).toEqual(["CollectionPage", "BreadcrumbList"]);
  });
});
