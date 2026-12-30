import type { SocialLinksInput } from "@portfolio/shared";

const SOCIAL_LABELS: ReadonlyArray<{ key: keyof SocialLinksInput; label: string }> = [
  { key: "github", label: "GitHub" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "x", label: "X" },
  { key: "website", label: "Website" },
];

export interface SocialLinksListProps {
  links: SocialLinksInput | undefined;
  ariaLabel?: string;
}

export function SocialLinksList({
  links,
  ariaLabel = "External profile links",
}: SocialLinksListProps) {
  if (!links) return null;

  const entries = SOCIAL_LABELS.filter(({ key }) => {
    const url = links[key];
    return typeof url === "string" && url.trim().length > 0;
  });

  if (entries.length === 0) return null;

  return (
    <ul className="social-links" aria-label={ariaLabel}>
      {entries.map(({ key, label }) => {
        const href = links[key]!;
        return (
          <li key={key}>
            <a href={href} target="_blank" rel="noopener noreferrer" className="inline-action-link">
              <span>{label}</span>
              <span aria-hidden="true">↗</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
