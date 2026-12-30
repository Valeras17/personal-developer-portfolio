"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  isNavItemActive,
  PUBLIC_NAV_ITEMS,
  SITE_IDENTITY,
  type PublicNavItem,
} from "@/lib/navigation";
import { Container } from "./Container";

const MOBILE_NAV_PANEL_ID = "mobile-nav-panel";

export interface SiteHeaderProps {
  siteTitle?: string;
  items?: readonly PublicNavItem[];
}

export function SiteHeader({
  siteTitle = SITE_IDENTITY.title,
  items = PUBLIC_NAV_ITEMS,
}: SiteHeaderProps) {
  const pathname = usePathname();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const headerRef = useRef<HTMLElement>(null);
  const toggleButtonRef = useRef<HTMLButtonElement>(null);
  const mobilePanelRef = useRef<HTMLDivElement>(null);

  const closeMobileMenu = useCallback((restoreFocus: boolean) => {
    setIsMobileOpen(false);
    if (restoreFocus) {
      toggleButtonRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 4);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!isMobileOpen) return;

    mobilePanelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileMenu(true);
      }
    };

    const onPointerDown = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        closeMobileMenu(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);

    const mediaQuery =
      typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 768px)") : null;
    const onMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        closeMobileMenu(false);
      }
    };
    mediaQuery?.addEventListener?.("change", onMediaChange);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      mediaQuery?.removeEventListener?.("change", onMediaChange);
    };
  }, [isMobileOpen, closeMobileMenu]);

  return (
    <header ref={headerRef} className="site-header" data-scrolled={isScrolled ? "true" : "false"}>
      <Container>
        <div className="site-header__inner">
          <Link
            href="/"
            className="site-brand"
            onClick={() => {
              if (isMobileOpen) closeMobileMenu(false);
            }}
          >
            <svg
              className="site-brand__mark"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
              focusable="false"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <line x1="10" y1="10" x2="10" y2="21" />
            </svg>
            <span>{siteTitle}</span>
          </Link>

          <nav className="desktop-nav" aria-label="Primary navigation">
            <ul className="desktop-nav__list">
              {items.map((item) => {
                const active = item.implemented && isNavItemActive(pathname, item.href);
                if (!item.implemented) {
                  return (
                    <li key={item.id}>
                      <a
                        role="link"
                        aria-disabled="true"
                        className="nav-link nav-link--disabled"
                        title="Planned in upcoming Phase 5 tasks"
                      >
                        {item.label}
                      </a>
                    </li>
                  );
                }
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="nav-link"
                      aria-current={active ? "page" : undefined}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <button
            ref={toggleButtonRef}
            type="button"
            className="mobile-menu-toggle"
            aria-expanded={isMobileOpen}
            aria-controls={MOBILE_NAV_PANEL_ID}
            aria-label={isMobileOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setIsMobileOpen((prev) => !prev)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              aria-hidden="true"
              focusable="false"
            >
              {isMobileOpen ? (
                <>
                  <line x1="4" y1="4" x2="16" y2="16" />
                  <line x1="16" y1="4" x2="4" y2="16" />
                </>
              ) : (
                <>
                  <line x1="3" y1="5" x2="17" y2="5" />
                  <line x1="3" y1="10" x2="17" y2="10" />
                  <line x1="3" y1="15" x2="17" y2="15" />
                </>
              )}
            </svg>
            <span>{isMobileOpen ? "Close" : "Menu"}</span>
          </button>
        </div>
      </Container>

      <div
        id={MOBILE_NAV_PANEL_ID}
        ref={mobilePanelRef}
        tabIndex={-1}
        className="mobile-nav-panel"
        hidden={!isMobileOpen}
      >
        <Container>
          <nav aria-label="Mobile navigation">
            <ul className="mobile-nav__list">
              {items.map((item) => {
                const active = item.implemented && isNavItemActive(pathname, item.href);
                if (!item.implemented) {
                  return (
                    <li key={item.id}>
                      <a
                        role="link"
                        aria-disabled="true"
                        className="mobile-nav__link mobile-nav__link--disabled"
                      >
                        <span>{item.label}</span>
                        <span className="mobile-nav__status">Planned</span>
                      </a>
                    </li>
                  );
                }
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="mobile-nav__link"
                      aria-current={active ? "page" : undefined}
                      onClick={() => closeMobileMenu(false)}
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </Container>
      </div>
    </header>
  );
}
