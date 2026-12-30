"use client";

import { Container } from "@/components/layout";
import { StateNotice } from "@/components/public";

export default function PublicError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Container as="section" className="page-section">
      <StateNotice
        variant="unavailable"
        title="Unable to load this page"
        description="A temporary issue prevented this page from rendering. Please try again."
      />
      <div className="action-row action-row--spaced">
        <button type="button" className="btn-primary" onClick={() => reset()}>
          Try again
        </button>
      </div>
    </Container>
  );
}
