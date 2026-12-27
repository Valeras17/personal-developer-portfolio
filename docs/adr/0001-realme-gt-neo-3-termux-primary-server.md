# Dedicated Non-Root Realme GT Neo 3 (Termux) as Primary Production Server

The portfolio's primary production server is the **Owner**'s dedicated, autonomous Realme GT Neo 3 smartphone (Android 14 / native Termux packages and processes) connected to home Wi-Fi and power, storing and running the complete production application, PostgreSQL database, uploaded media/PDFs, local rotating logs, and all persistent data independently of the Windows development PC. Public access is provided through the existing Cloudflare Tunnel (hiding the home IP address without purchasing a paid domain), all core services operate without root and without Docker or external database/storage dependencies, startup and recovery must allow resuming after a phone restart without the PC, and the application remains cleanly portable to a conventional Linux server or mini-PC without a rewrite.

## Considered Options

- **Cloud hosting or VPS replacement:** Rejected as the primary hosting model because the dedicated smartphone is the intended production server; cloud or external services may only be evaluated as fallbacks if a specific component is proven incompatible with the device.
- **Requiring root access on Android 14:** Rejected because bootloader unlocking on Realme UI 5.0 carries firmware restrictions and brick risk, whereas non-root Termux supports native server runtimes; absence of root must not block implementation.
- **Direct router port-forwarding:** Rejected because it exposes the home IP address and depends on ISP public IP support.
- **External backup, uptime monitoring, and notification services in v1:** Rejected as unnecessary operational overhead for an educational portfolio project; replaced by structured local server and application logging with rotation.

## Consequences

- Runtime components, databases, and process management must work natively in non-root Termux without requiring Docker, root, external databases/storage, or a running Windows PC.
- The Windows PC is strictly a development and build environment; all deployed production artifacts must execute autonomously on the phone, and startup/recovery scripts must resume services after a phone restart without PC involvement.
- Public base URLs must remain cleanly configurable via environment settings so free hostname options can be attached without requiring a paid domain.
- Existing phone installations (including Cloudflare Tunnel) must remain untouched until changes are explicitly approved, without re-running unnecessary performance benchmarks on already-verified hardware.
- Standard native configuration and clean architectural boundaries remain mandatory so future migration to a Linux server or mini-PC requires no Docker dependency and no application rewrite.
