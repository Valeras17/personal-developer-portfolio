import { Container } from "@/components/layout";

export default function HomePage() {
  return (
    <Container as="section" className="blueprint-intro">
      <h1 className="blueprint-intro__title">Personal Developer Portfolio</h1>
      <p className="blueprint-intro__summary">
        Shared Architectural Blueprint Light design system, responsive application shell, and
        accessible navigation foundation ready for Phase 5 public pages.
      </p>

      <div className="blueprint-grid" aria-label="Design system foundation summary">
        <div className="blueprint-spec">
          <h2 className="blueprint-spec__title">Typography system</h2>
          <p className="blueprint-spec__text">
            Space Grotesk display headings paired with IBM Plex Sans body copy and tabular numeric
            alignment.
          </p>
        </div>

        <div className="blueprint-spec">
          <h2 className="blueprint-spec__title">Responsive architecture</h2>
          <p className="blueprint-spec__text">
            Mobile-first layout container with consistent 8px grid spacing from 360px phones to
            1440px wide displays.
          </p>
        </div>

        <div className="blueprint-spec">
          <h2 className="blueprint-spec__title">Accessibility baseline</h2>
          <p className="blueprint-spec__text">
            WCAG AA contrast tokens, semantic landmarks, skip navigation, keyboard focus rings, and
            reduced-motion support.
          </p>
        </div>
      </div>
    </Container>
  );
}
