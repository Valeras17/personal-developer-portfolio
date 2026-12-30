import Link from "next/link";
import { PUBLIC_NAV_ITEMS, SITE_IDENTITY, type PublicNavItem } from "@/lib/navigation";
import { Container } from "./Container";

export interface SiteFooterProps {
  siteTitle?: string;
  shortDescription?: string;
  items?: readonly PublicNavItem[];
}

export function SiteFooter({
  siteTitle = SITE_IDENTITY.title,
  shortDescription = SITE_IDENTITY.shortDescription,
  items = PUBLIC_NAV_ITEMS,
}: SiteFooterProps) {
  return (
    <footer className="site-footer">
      <Container>
        <div className="site-footer__inner">
          <div className="site-footer__identity">
            <p className="site-footer__title">{siteTitle}</p>
            <p className="site-footer__summary">{shortDescription}</p>
          </div>

          <div className="site-footer__actions">
            <nav aria-label="Footer navigation">
              <ul className="footer-nav__list">
                {items.map((item) => (
                  <li key={item.id}>
                    {item.implemented ? (
                      <Link href={item.href} className="footer-nav__link">
                        {item.label}
                      </Link>
                    ) : (
                      <a
                        role="link"
                        aria-disabled="true"
                        className="footer-nav__link footer-nav__link--disabled"
                        title="Planned in upcoming Phase 5 tasks"
                      >
                        {item.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>

            <a href="#top" className="footer-top-link">
              <span aria-hidden="true">↑</span>
              <span>Back to top</span>
            </a>
          </div>
        </div>
      </Container>
    </footer>
  );
}
