# View-Only Media Policy and Standard Browser PDF Display

Visitors view portfolio materials directly on the website rather than using it as a file-download repository: the **Primary CV**, **Supporting Documents**, and **Project Assets** (local images and size-capped local `MP4`/`WebM` videos) are displayed inline with no download buttons or direct download functionality, while **Project Presentations** carry an individual `allowDownload` flag (default `false`) enforced on both client and server. Original PDFs (**Primary CV**, **Supporting Documents**, and PDF **Project Presentations**) are displayed using standard browser PDF viewing without building a custom PDF viewer, converting PDFs into HTML, or introducing heavy server-side document conversion.

## Considered Options

- **Public download buttons for CV and media:** Rejected so the portfolio stays a media-rich viewing experience rather than a file repository; project source code remains accessible via external public GitHub links.
- **Custom PDF viewer library or HTML-reconstructed CV:** Rejected to preserve the original layout of externally maintained PDFs and avoid unnecessary viewer maintenance and infrastructure.
- **Server-side office document conversion (e.g., PPTX-to-PDF pipelines):** Rejected as excessive server complexity and resource overhead for the smartphone host.
- **Global download toggle or blanket rule for presentations:** Rejected in favor of a per-presentation `allowDownload` flag (default `false`) so individual presentations can optionally allow download without weakening the default view-only policy.

## Consequences

- Both the frontend UI and backend endpoints must enforce `allowDownload` and parent **Publication Status** (`Draft` items and their nested assets/documents/presentations must never be served publicly).
- Inline PDF presentation relies on standard browser capabilities, meaning native browser chrome and mobile PDF behavior vary by browser rather than being replaced by a custom viewer.
- Local media storage requires strict MIME-type validation, per-file limits, and overall storage quotas evaluated separately from database storage limits, respecting free-tier Cloudflare Tunnel constraints.
- Browser-friendly interactive presentation formats remain subject to technical verification during capability research and must avoid heavy server-side conversion.
