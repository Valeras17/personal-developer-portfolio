import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiFetchResult, PublicProfileResponse } from "@/lib/public-api";

const mocks = vi.hoisted(() => ({
  getCachedPublicProfile: vi.fn<() => Promise<ApiFetchResult<PublicProfileResponse>>>(),
}));

vi.mock("@/lib/public-api", () => ({
  getCachedPublicProfile: mocks.getCachedPublicProfile,
}));

import { ContactForm } from "@/components/contact";
import ContactPage, { generateMetadata as generateContactMetadata } from "./page";

const SAMPLE_PROFILE: PublicProfileResponse = {
  initialized: true,
  profile: {
    fullName: "Elena Vance",
    headline: "Full-Stack Systems Engineer",
    shortSummary: "Designing reliable web systems.",
    location: "Tallinn, Estonia",
    availabilityText: "Open to backend & full-stack roles",
    contactEmail: "elena@example.dev",
    socialLinks: {
      github: "https://github.com/elenavance",
    },
    hasCv: true,
    activeCvMediaId: "11111111-1111-4111-8111-111111111111",
    seo: {
      canonicalBaseUrl: "https://portfolio.example.dev",
      title: "Elena Vance",
      description: "Portfolio",
      siteName: "Elena Vance",
      ogImageMediaId: null,
      socialLinks: {},
    },
  },
};

function fillValidForm() {
  fireEvent.change(screen.getByLabelText(/Name/i), { target: { value: "  Jordan Engineer  " } });
  fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "  Jordan@Example.COM " } });
  fireEvent.change(screen.getByLabelText(/Subject/i), { target: { value: "Backend opportunity" } });
  fireEvent.change(screen.getByLabelText(/Message/i), {
    target: { value: "Hello, I reviewed your architecture and would love to connect." },
  });
}

describe("Contact Page (/contact) and ContactForm", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("renders SSR Contact page with API profile details, missing optional info, and unavailable fallback", async () => {
    const contactMetadata = generateContactMetadata();
    expect(contactMetadata.title).toBe("Contact");
    expect(contactMetadata.alternates).toEqual({ canonical: "http://127.0.0.1:3000/contact" });

    mocks.getCachedPublicProfile.mockResolvedValue({ ok: true, data: SAMPLE_PROFILE });
    const { unmount } = render(await ContactPage());

    expect(screen.getByRole("heading", { level: 1, name: "Contact" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "elena@example.dev" })).toHaveAttribute(
      "href",
      "mailto:elena@example.dev",
    );
    expect(screen.getByText("Tallinn, Estonia")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View resume" })).toHaveAttribute("href", "/cv");
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
    unmount();

    // Missing profile details -> shows restrained empty state, still renders form
    mocks.getCachedPublicProfile.mockResolvedValue({
      ok: true,
      data: { initialized: false, profile: null },
    });
    const { unmount: unmountEmpty } = render(await ContactPage());
    expect(screen.getByText("Direct channels not published yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
    unmountEmpty();

    // API unavailable -> shows unavailable notice without blocking form
    mocks.getCachedPublicProfile.mockResolvedValue({ ok: false, reason: "unavailable" });
    render(await ContactPage());
    expect(
      screen.getByText("Direct contact details are temporarily unavailable"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
  });

  it("validates fields on the client, links aria-invalid/aria-describedby, focuses first error, and keeps honeypot inaccessible", () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const { container } = render(<ContactForm />);

    // Honeypot is hidden from assistive tech and keyboard tab order
    const honeypotInput = container.querySelector<HTMLInputElement>('input[name="website"]');
    expect(honeypotInput).not.toBeNull();
    expect(honeypotInput).toHaveAttribute("tabindex", "-1");
    expect(honeypotInput?.closest("[aria-hidden='true']")).not.toBeNull();

    // Submit empty form
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    const nameInput = screen.getByLabelText(/Name/i);
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveAttribute("aria-describedby", "contact-name-error");
    expect(nameInput).toHaveFocus();

    expect(screen.getByText(/Name must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Please provide a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/Subject must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Message must be at least 10 characters/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("normalizes input, prevents duplicate in-flight submissions, announces success, and resets form only after 201", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<ContactForm />);
    fillValidForm();

    const submitBtn = screen.getByRole("button", { name: "Send message" });
    fireEvent.click(submitBtn);
    // Rapid second submit while in flight must be ignored
    fireEvent.click(submitBtn);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Sending message…" })).toBeDisabled();

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      name: "Jordan Engineer",
      email: "jordan@example.com",
      subject: "Backend opportunity",
      message: "Hello, I reviewed your architecture and would love to connect.",
    });

    resolveFetch(
      new Response(JSON.stringify({ ok: true, message: "Your message has been received." }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Your message has been received.");
    });

    // Fields reset after confirmed success
    expect(screen.getByLabelText(/Name/i)).toHaveValue("");
    expect(screen.getByLabelText(/Email/i)).toHaveValue("");
    expect(screen.getByLabelText(/Subject/i)).toHaveValue("");
    expect(screen.getByLabelText(/Message/i)).toHaveValue("");
  });

  it("maps server validation errors, handles 429 rate-limit and network failures, and preserves user input", async () => {
    // 1. Server 400 VALIDATION_ERROR
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request validation failed.",
            details: {
              fieldErrors: {
                email: ["Email domain rejected by server"],
              },
            },
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    render(<ContactForm />);
    fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByText(/Email domain rejected by server/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Email/i)).toHaveAttribute("aria-invalid", "true");
    // Input preserved on error
    expect(screen.getByLabelText(/Name/i)).toHaveValue("  Jordan Engineer  ");

    // 2. 429 RATE_LIMITED
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "RATE_LIMITED",
            message: "Too many requests.",
            details: { retryAfterSeconds: 600 },
          },
        }),
        { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "600" } },
      ),
    ) as unknown as typeof fetch;

    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Too many messages were sent recently.*10 minutes/i,
      );
    });
    expect(screen.getByLabelText(/Subject/i)).toHaveValue("Backend opportunity");

    // 3. Network failure
    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new Error("ECONNREFUSED internal details")) as unknown as typeof fetch;

    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Unable to reach the server/i);
    });
    expect(screen.getByRole("alert")).not.toHaveTextContent("ECONNREFUSED");
    expect(screen.getByLabelText(/Message/i)).toHaveValue(
      "Hello, I reviewed your architecture and would love to connect.",
    );
  });
});
