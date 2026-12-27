# Personal Developer Portfolio

The domain language for a personal developer portfolio website and its administrative content management system.

## Language

### Administration & Lifecycle

**Owner**:
The sole authenticated administrator of the portfolio CMS in v1 who creates, edits, publishes, and manages all content and incoming messages.
_Avoid_: Admin user, superadmin, editor

**Publication Status**:
The public visibility state (`Draft` or `Published`) of standalone collection records: **Project**, **Education Entry**, and **Experience Entry**. Nested materials inherit their parent record's visibility rather than carrying an independent status.
_Avoid_: Status, visibility flag, state

### Portfolio Content

**Project**:
A portfolio work item with its own public detail page, governed by a **Publication Status**, classified by `0..1` **Project Category**, linked to `0..N` **Skills**, optionally referencing external public GitHub and live demonstration links, and owning `0..N` **Project Assets** and `0..N` **Project Presentations**.
_Avoid_: Case study, portfolio item, work

**Project Category**:
An optional primary classification (`0..1` per **Project**) representing the project's main direction or type and used to filter the `Projects` catalog. Auxiliary lookup entity without its own **Publication Status** in v1.
_Avoid_: Project tag, topic, stack label

**Skill**:
A specific technology, tool, or technical competency displayed inside the `About` section and linked many-to-many (`0..N`) to **Projects** to describe the technology stack used. Auxiliary lookup entity without its own **Publication Status** in v1.
_Avoid_: Technology tag, badge, category

**Project Asset**:
A visual media item (screenshot, photograph, architecture diagram, or short `MP4`/`WebM` video) belonging to a **Project** (`0..N` per project), inheriting its parent's **Publication Status** and always served for in-browser viewing without download functionality.
_Avoid_: Media file, attachment, resource

**Project Presentation**:
An optional PDF presentation attached to a **Project** (`0..N` per project in v1) with its own title, inherited **Publication Status**, and an individual `allowDownload` flag (default `false`, enforced on both client and server) controlling whether visitors may download the original uploaded PDF file.
_Avoid_: Deck, slide file, document

**Experience Entry**:
A standalone work or professional experience record displayed inside the `About` section and governed by a **Publication Status**.
_Avoid_: Job item, career record

**Education Entry**:
A universal record in the `Education` section classified by an **Education Entry Type** (`Degree`, `Course`, `Certification`, or `Award`) and governed by a **Publication Status**, allowing standalone certifications and awards to exist without being tied to a university or course.
_Avoid_: Academic record, degree entry, achievement item

**Education Entry Type**:
The category of an **Education Entry**: `Degree`, `Course`, `Certification`, or `Award`.
_Avoid_: Education kind, credential category

**Supporting Document**:
A PDF document (such as a diploma, course certificate, or award certificate) attached to an **Education Entry** (`0..N` documents per entry), inheriting its parent's **Publication Status** and viewed directly in the browser without download UI.
_Avoid_: Attachment, education file, certificate file

**Primary CV**:
The single current resume PDF managed directly by the **Owner** in v1 and displayed on the `CV` page using standard browser PDF viewing without download UI (or a clean empty state if none is uploaded).
_Avoid_: Resume catalog, CV collection, HTML resume

### Contact & Inbox

**Contact Message**:
An incoming inquiry submitted by a visitor through the public `Contact` form, stored locally in the CMS inbox, and tracked by a **Message Status**.
_Avoid_: Lead, email, ticket

**Message Status**:
The workflow state of a **Contact Message** in the CMS inbox: `New` (unviewed), `Read` (viewed, not yet answered), `Replied` (manually marked by the **Owner** after replying outside the CMS), or `Archived` (removed from the active inbox).
_Avoid_: Status, inbox state
