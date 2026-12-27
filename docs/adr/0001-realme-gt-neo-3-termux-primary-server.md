# Dedicated Non-Root Realme GT Neo 3 (Termux) as Primary Production Server

The portfolio's primary production server is the **Owner**'s dedicated Realme GT Neo 3 smartphone (Android 14 / Termux) connected to home Wi-Fi and power, exposed to the internet through the existing Cloudflare Tunnel so the home IP address remains hidden without purchasing a paid domain. All core services must operate without root access (root remains optional for future power or system enhancements), logging stays local with rotation and size limits instead of using external backup or monitoring services in v1, and the application architecture must remain cleanly portable to a conventional Linux server or mini-PC without a rewrite.

## Considered Options

- **Cloud hosting or VPS replacement:** Rejected as the primary hosting model because the dedicated smartphone is the intended production server; cloud or external services may only be evaluated as fallbacks if a specific component is proven incompatible with the device.
- **Requiring root access on Android 14:** Rejected because bootloader unlocking on Realme UI 5.0 carries firmware restrictions and brick risk, whereas non-root Termux supports native server runtimes; absence of root must not block implementation.
- **Direct router port-forwarding:** Rejected because it exposes the home IP address and depends on ISP public IP support.
- **External backup, uptime monitoring, and notification services in v1:** Rejected as unnecessary operational overhead for an educational portfolio project; replaced by structured local server and application logging with rotation.

## Consequences

- Runtime components, databases, and process management selected in later stages must work natively in non-root Termux without depending on Docker on the phone.
- Public base URLs must remain cleanly configurable via environment settings so free hostname options can be attached without requiring a paid domain.
- Existing phone installations (including Cloudflare Tunnel) must be inventoried read-only before recommending any environment changes, without re-running unnecessary performance benchmarks on already-verified hardware.
- Standard configuration and clean architectural boundaries remain mandatory so future migration to a Linux server or mini-PC requires no application rewrite.
