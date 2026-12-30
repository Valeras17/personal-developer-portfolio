import { Container } from "@/components/layout";

export default function PublicLoading() {
  return (
    <Container as="section" className="page-loading" aria-busy="true">
      <div className="loading-line loading-line--title" aria-hidden="true" />
      <div className="loading-line loading-line--text" aria-hidden="true" />
      <div className="loading-line loading-line--short" aria-hidden="true" />
      <p className="loading-status" role="status" aria-live="polite">
        Loading portfolio content…
      </p>
    </Container>
  );
}
