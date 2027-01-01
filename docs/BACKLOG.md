# Future Features & Post-MVP Backlog (v1.1 Roadmap)

Items recorded here are **explicitly excluded from the approved MVP** and must not be implemented without a separate user decision.

## Prioritized Post-MVP v1.1 Roadmap

1. **Free Permanent Domain + Cloudflare Named Tunnel:** Connect a free or custom permanent domain via a Cloudflare Named Tunnel (`CLOUDFLARE_TUNNEL_TOKEN` + permanent `PUBLIC_SITE_URL`) for stable public URLs, SEO continuity, and Google Search Console ownership verification.
2. **GitHub Project Importer:** Allow the portfolio owner to import a GitHub repository into an editable draft project in `/admin` using deterministic GitHub REST API, README, metadata, and media fetching, with an optional LLM text structurer. The owner reviews and edits every draft before publishing; demonstration videos can be uploaded separately.
3. **Visitor Analytics & Activity Log:** Privacy-conscious tracking of visitor IP/device/routes/timestamp in `/admin`, including bot filtering and a configurable data retention TTL.
4. **Admin Server / Phone Health Monitor:** Live host telemetry panel in `/admin` reporting CPU, RAM, storage, and battery status for the Realme GT Neo 3 (or standard Linux host).
5. **Multi-Language Internationalization (i18n):** Public portfolio localization across `EN`, `RU`, `HE`, and `KO`, building on the clean separation between UI chrome and stored content.
6. **Single Restricted `Editor` Role:** Add one secondary non-owner account with scoped content-editing permissions (strictly excluding security settings, credentials, infrastructure controls, and user management).
7. **AI Assistant:** Optional Gemini-powered portfolio assistant or content authoring aid for drafting and refining project descriptions inside `/admin`.
8. **Owner Telegram Notifications:** Instant Telegram bot alerts to the Owner for new contact form submissions and optional service health events.

## Explicitly Excluded for Now

- **Blog / Articles:** Excluded by user decision for the current post-MVP roadmap.
- **Automated Backups:** Excluded by user decision for the current post-MVP roadmap.
