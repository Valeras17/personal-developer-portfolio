import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PublicError from "@/app/(public)/error";
import { PageLoading, SocialLinksList, StateNotice } from "./index";

describe("Reusable public UI state & resilience components", () => {
  it("renders StateNotice with appropriate ARIA roles for empty vs unavailable states", () => {
    const { rerender } = render(
      <StateNotice variant="empty" title="Nothing yet" description="No items published." />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Nothing yet");

    rerender(
      <StateNotice
        variant="unavailable"
        compact
        title="Service offline"
        description="Try again soon."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Service offline");
  });

  it("renders SocialLinksList only for non-empty URLs with safe target/rel attributes", () => {
    const { container, rerender } = render(<SocialLinksList links={{}} />);
    expect(container.firstChild).toBeNull();

    rerender(
      <SocialLinksList
        links={{
          github: "https://github.com/example",
          website: "https://example.dev",
        }}
      />,
    );
    const github = screen.getByRole("link", { name: "GitHub" });
    expect(github).toHaveAttribute("href", "https://github.com/example");
    expect(github).toHaveAttribute("target", "_blank");
    expect(github).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Website" })).toHaveAttribute(
      "href",
      "https://example.dev",
    );
    expect(screen.queryByRole("link", { name: "LinkedIn" })).not.toBeInTheDocument();
  });

  it("renders PageLoading with aria-busy and live status announcement", () => {
    const { container } = render(<PageLoading />);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading portfolio content…");
  });

  it("renders PublicError without leaking raw error messages and triggers reset on Try again", () => {
    const reset = vi.fn();
    render(
      <PublicError error={new Error("SENSITIVE_DATABASE_CONNECTION_STRING_LEAK")} reset={reset} />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load this page");
    expect(screen.queryByText(/SENSITIVE_DATABASE/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
