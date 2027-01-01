# Future Features & Post-MVP Backlog

Items recorded here are **explicitly excluded from the approved MVP** and must not be implemented without a separate user decision.

1. **Custom Domain & Persistent Cloudflare Named Tunnel:** Connect a personal domain via a named Cloudflare Tunnel (`CLOUDFLARE_TUNNEL_TOKEN` + `PUBLIC_SITE_URL`) to provide a permanent public URL and enable Google Search Console ownership verification and indexing.
2. **Google Gemini API Integration:** Optional AI-powered portfolio assistant or authoring aid for drafting/refining project descriptions in the admin panel.
3. **Additional Administrator / Editor Roles (RBAC):** Multi-user support beyond the single Owner account.
4. **Internationalization (i18n):** Multi-language public portfolio (e.g., English + additional locale) building on the clean separation of content data.
5. **Migration to a Dedicated Linux Server:** Move the portable Docker/systemd deployment from Realme GT Neo 3 / Termux to a stronger Linux VPS or home server.
6. **Expanded Content & Media Capabilities:** Rich markdown/MDX editor enhancements, blog/articles section, automated image transcoding pipeline, or optional object storage adapter.
7. **Microservices Extraction:** Only if a future feature independently justifies process separation.
8. **Automated Backup Subsystem:** Scheduled encrypted database + media off-device snapshots.
9. **GitHub Project Import:** Allow the portfolio owner to provide a GitHub repository URL and automatically generate a project draft by extracting available information from the repository, README, metadata, technologies, documentation, links, and available visual assets. The owner reviews and edits the generated draft before publishing; demonstration videos can be uploaded separately when needed.
