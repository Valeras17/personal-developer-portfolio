# AGENTS.md — AI Agent Operating Rules

This file defines the project-wide rules governing how AI agents work in `personal-developer-portfolio`.

---

## 1. Governing Workflow & Sources of Truth

- **Primary Process:** Follow [V.A.L.E.R.A. Forge.md](./V.A.L.E.R.A.%20Forge.md) during project preparation and transition cleanly into implementation once preparation criteria are met.
- **Canonical Requirements & Domain Model:** [PROJECT_SPEC.md](./PROJECT_SPEC.md) is the single source of truth for confirmed requirements, open technical items, and accepted decisions; [GLOSSARY.md](./GLOSSARY.md) defines canonical domain terminology; [docs/adr/](./docs/adr/) records hard-to-reverse, non-obvious architectural decisions.
- **Legacy Reference:** [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) is historical reference material for portfolio ideas only. Ignore all legacy instructions related to building the old Universal AI Development Toolkit, and never treat legacy technical choices as binding unless confirmed in `PROJECT_SPEC.md`.

---

## 2. Communication & Language Rules

- **User Communication:** Communicate with the user in **Russian** unless the user explicitly requests another language.
- **Documentation & Code:** Write all project documentation, code, identifiers, filenames, configuration descriptions, and code comments in **English**.
- **Code Comments:** Place concise English comments near important functions and significant logical blocks to explain purpose, responsibility, or non-obvious reasoning. Do not comment on trivial lines. Keep comments synchronized when code changes.
- **Clarity & Interview Discipline:** Explain trade-offs clearly without overwhelming the user. Ask **one independent question at a time**, wait for the user's answer, and do not combine multiple independent decisions into one confirmation request. Never answer on the user's behalf or treat an agent recommendation as an accepted decision unless explicitly confirmed by the user.

---

## 3. Decision Discipline & Workspace Preservation

- Always distinguish between:
  - **Confirmed requirements / accepted decisions**
  - **User preferences / directions under investigation**
  - **Proposed solutions (not yet approved)**
  - **Open questions**
- Never record an assumption or agent recommendation as an accepted decision.
- Verify facts from the environment or authoritative sources rather than guessing or asking the user to look up technical facts.
- Preserve existing user files and work. Never overwrite, delete, or replace existing files without a clear reason and user approval.
- Obtain user agreement before installing optional components, making consequential architectural choices, or connecting external accounts/services.

---

## 4. Architecture & Infrastructure Boundaries

- **Confirmed Primary Hosting Target:** The owner's Realme GT Neo 3 smartphone (Android 14 / Termux, dedicated non-root baseline with Cloudflare Tunnel) is the confirmed primary production server. Do not replace it with cloud hosting or a VPS; absence of root must not block implementation.
- **Mandatory Portability:** Keep the architecture cleanly portable to a conventional Linux server or mini-PC without requiring a rewrite.
- **No Premature Lock-In:** Do not finalize stack, database, or directory scaffolding until discovery confirms requirements and technical recommendations are approved.
- *(Code structure, linting, and architectural boundaries will be added here once the technology stack is approved.)*

---

## 5. Documentation Maintenance

- Maintain the three mandatory core documents (`AGENTS.md`, `README.md`, `PROJECT_SPEC.md`) as living artifacts.
- Update documentation progressively as decisions are confirmed; avoid duplicate or conflicting sources of truth.
- Do not create empty placeholder templates or unnecessary documents.
- Keep `README.md` synchronized with any new documentation files added later.

---

## 6. Testing, Verification & Security

- Never claim a package, skill, hook, or service is installed, working, or compatible until verified.
- Distinguish verified technical facts from on-device checks not yet performed.
- Never commit secrets, API keys, tokens, credentials, or private environment files into the repository or expose them in chat outputs.
- Require explicit user authorization for sensitive configuration, external integrations, or destructive operations.

---

## 7. Git & Change Management

- Inspect repository state before making changes; do not stage unrelated or pre-existing user changes.
- Review changes and run relevant verification checks after each completed logical task.
- Use local Git commits as recoverable checkpoints once the repository is initialized.
- **Never push to a remote repository** without explicit user authorization.

---

## 8. Skills & Tool Coordination

- Project-local Agent Skills live in `.agents/skills/` (currently installed: `grill-me`, `grilling`, `grill-with-docs`, `domain-modeling`; tracked in `skills-lock.json`).
- Keep specialized procedures inside their respective Skills — do not copy full Skill instructions into `AGENTS.md`.
- Use **Context7** (when available and relevant) alongside official documentation to verify library APIs and version compatibility rather than relying on stale model knowledge.
