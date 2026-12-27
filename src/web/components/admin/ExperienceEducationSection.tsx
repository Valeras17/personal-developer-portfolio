import { useState, type SyntheticEvent } from "react";
import { AdminApiClient, formatBytes } from "./api-client.js";
import styles from "./AdminCms.module.css";
import type {
  CmsPermission,
  EducationDto,
  EducationEntryType,
  ExperienceDto,
} from "./types.js";

interface ExperienceSectionProps {
  api: AdminApiClient;
  permissions: ReadonlySet<CmsPermission>;
  entries: ExperienceDto[];
  onRefresh: () => Promise<void>;
  onNotify: (kind: "success" | "error", text: string) => void;
}

export function ExperienceSection({
  api,
  permissions,
  entries,
  onRefresh,
  onNotify,
}: ExperienceSectionProps) {
  const canWrite = permissions.has("cms:write");
  const canPublish = permissions.has("cms:publish");
  const canDelete = permissions.has("cms:delete");

  const [selectedId, setSelectedId] = useState<string | null>(entries[0]?.id ?? null);
  const [creatingNew, setCreatingNew] = useState(entries.length === 0);
  const [roleTitle, setRoleTitle] = useState(entries[0]?.roleTitle ?? "");
  const [organization, setOrganization] = useState(entries[0]?.organization ?? "");
  const [location, setLocation] = useState(entries[0]?.location ?? "");
  const [summary, setSummary] = useState(entries[0]?.summary ?? "");
  const [startDate, setStartDate] = useState(entries[0]?.startDate ?? "");
  const [endDate, setEndDate] = useState(entries[0]?.endDate ?? "");
  const [sortOrder, setSortOrder] = useState(String(entries[0]?.sortOrder ?? 0));
  const [busy, setBusy] = useState(false);

  const selectedEntry = creatingNew ? null : (entries.find((e) => e.id === selectedId) ?? null);

  const selectEntry = (entry: ExperienceDto) => {
    setCreatingNew(false);
    setSelectedId(entry.id);
    setRoleTitle(entry.roleTitle);
    setOrganization(entry.organization);
    setLocation(entry.location ?? "");
    setSummary(entry.summary);
    setStartDate(entry.startDate);
    setEndDate(entry.endDate ?? "");
    setSortOrder(String(entry.sortOrder));
  };

  const startNew = () => {
    setCreatingNew(true);
    setSelectedId(null);
    setRoleTitle("");
    setOrganization("");
    setLocation("");
    setSummary("");
    setStartDate("");
    setEndDate("");
    setSortOrder("0");
  };

  const handleSave = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true);
    try {
      const payload = {
        roleTitle,
        organization,
        location: location || null,
        summary,
        startDate,
        endDate: endDate || null,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
      };
      if (creatingNew) {
        const res = await api.requestJson<{ entry: ExperienceDto }>("/api/admin/experience", {
          method: "POST",
          body: payload,
        });
        await onRefresh();
        selectEntry(res.entry);
        onNotify("success", `Created experience draft "${res.entry.roleTitle}".`);
      } else if (selectedEntry) {
        const res = await api.requestJson<{ entry: ExperienceDto }>(
          `/api/admin/experience/${selectedEntry.id}`,
          { method: "PATCH", body: payload }
        );
        await onRefresh();
        selectEntry(res.entry);
        onNotify("success", `Updated "${res.entry.roleTitle}".`);
      }
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to save experience entry.");
    } finally {
      setBusy(false);
    }
  };

  const handlePublishToggle = async () => {
    if (!selectedEntry || !canPublish) return;
    setBusy(true);
    const action = selectedEntry.publicationStatus === "published" ? "unpublish" : "publish";
    try {
      const res = await api.requestJson<{ entry: ExperienceDto }>(
        `/api/admin/experience/${selectedEntry.id}/${action}`,
        { method: "POST" }
      );
      await onRefresh();
      selectEntry(res.entry);
      onNotify("success", action === "publish" ? "Published experience entry." : "Moved to draft.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to update status.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedEntry || !canDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/experience/${selectedEntry.id}`, { method: "DELETE" });
      await onRefresh();
      startNew();
      onNotify("success", "Deleted experience entry.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete experience entry.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="experience-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h1 id="experience-heading" className={styles.sectionTitle}>
            Experience
          </h1>
          <p className={styles.sectionHint}>
            Work history records displayed inside the public About section.
          </p>
        </div>
        {canWrite && (
          <button type="button" className={styles.btnPrimary} onClick={startNew}>
            New experience entry
          </button>
        )}
      </div>

      <div className={styles.splitGrid}>
        <div className={styles.panel}>
          {entries.length === 0 ? (
            <p className={styles.emptyText}>No experience entries yet.</p>
          ) : (
            <ul className={styles.recordList}>
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  className={`${styles.recordRow} ${styles.recordRowInteractive} ${
                    !creatingNew && selectedId === entry.id ? styles.recordRowSelected : ""
                  }`}
                  onClick={() => selectEntry(entry)}
                >
                  <div className={styles.recordPrimary}>
                    <span className={styles.recordTitle}>{entry.roleTitle}</span>
                    <span className={styles.recordSub}>
                      {entry.organization} · {entry.startDate}
                    </span>
                  </div>
                  <span
                    className={`${styles.statusText} ${
                      entry.publicationStatus === "published"
                        ? styles.statusPublished
                        : styles.statusDraft
                    }`}
                  >
                    {entry.publicationStatus === "published" ? "Published" : "Draft"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={styles.panel}>
          <h2 className={styles.subHeading}>
            {creatingNew ? "Create experience draft" : `Edit "${selectedEntry?.roleTitle ?? ""}"`}
          </h2>
          <form className={styles.form} onSubmit={handleSave}>
            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Role title</span>
                <input
                  className={styles.input}
                  required
                  disabled={!canWrite || busy}
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Organization</span>
                <input
                  className={styles.input}
                  required
                  disabled={!canWrite || busy}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                />
              </label>
            </div>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Start date</span>
                <input
                  type="date"
                  className={styles.input}
                  required
                  disabled={!canWrite || busy}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>End date (leave blank if current)</span>
                <input
                  type="date"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </label>
            </div>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Location</span>
                <input
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Sort order</span>
                <input
                  type="number"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </label>
            </div>

            <label className={styles.field}>
              <span className={styles.label}>Summary</span>
              <textarea
                className={styles.textarea}
                required
                disabled={!canWrite || busy}
                rows={4}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </label>

            <div className={styles.actionRow}>
              {canWrite && (
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  {creatingNew ? "Create draft" : "Save changes"}
                </button>
              )}
              {selectedEntry && canPublish && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={busy}
                  onClick={() => void handlePublishToggle()}
                >
                  {selectedEntry.publicationStatus === "published" ? "Unpublish" : "Publish"}
                </button>
              )}
              {selectedEntry && canDelete && (
                <button
                  type="button"
                  className={styles.btnDanger}
                  disabled={busy}
                  onClick={() => void handleDelete()}
                >
                  Delete entry
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}

interface EducationSectionProps {
  api: AdminApiClient;
  permissions: ReadonlySet<CmsPermission>;
  entries: EducationDto[];
  onRefresh: () => Promise<void>;
  onNotify: (kind: "success" | "error", text: string) => void;
  onPreviewMedia: (url: string, title: string, kind: "pdf") => Promise<void>;
}

export function EducationSection({
  api,
  permissions,
  entries,
  onRefresh,
  onNotify,
  onPreviewMedia,
}: EducationSectionProps) {
  const canWrite = permissions.has("cms:write");
  const canPublish = permissions.has("cms:publish");
  const canDelete = permissions.has("cms:delete");
  const canMediaWrite = permissions.has("media:write");
  const canMediaDelete = permissions.has("media:delete");

  const [selectedId, setSelectedId] = useState<string | null>(entries[0]?.id ?? null);
  const [creatingNew, setCreatingNew] = useState(entries.length === 0);
  const [entryType, setEntryType] = useState<EducationEntryType>(entries[0]?.entryType ?? "degree");
  const [title, setTitle] = useState(entries[0]?.title ?? "");
  const [institution, setInstitution] = useState(entries[0]?.institution ?? "");
  const [description, setDescription] = useState(entries[0]?.description ?? "");
  const [startDate, setStartDate] = useState(entries[0]?.startDate ?? "");
  const [endDate, setEndDate] = useState(entries[0]?.endDate ?? "");
  const [credentialUrl, setCredentialUrl] = useState(entries[0]?.credentialUrl ?? "");
  const [sortOrder, setSortOrder] = useState(String(entries[0]?.sortOrder ?? 0));
  const [docTitle, setDocTitle] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedEntry = creatingNew ? null : (entries.find((e) => e.id === selectedId) ?? null);

  const selectEntry = (entry: EducationDto) => {
    setCreatingNew(false);
    setSelectedId(entry.id);
    setEntryType(entry.entryType);
    setTitle(entry.title);
    setInstitution(entry.institution);
    setDescription(entry.description ?? "");
    setStartDate(entry.startDate ?? "");
    setEndDate(entry.endDate ?? "");
    setCredentialUrl(entry.credentialUrl ?? "");
    setSortOrder(String(entry.sortOrder));
  };

  const startNew = () => {
    setCreatingNew(true);
    setSelectedId(null);
    setEntryType("degree");
    setTitle("");
    setInstitution("");
    setDescription("");
    setStartDate("");
    setEndDate("");
    setCredentialUrl("");
    setSortOrder("0");
  };

  const handleSave = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true);
    try {
      const payload = {
        entryType,
        title,
        institution,
        description: description || null,
        startDate: startDate || null,
        endDate: endDate || null,
        credentialUrl: credentialUrl || null,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
      };
      if (creatingNew) {
        const res = await api.requestJson<{ entry: EducationDto }>("/api/admin/education", {
          method: "POST",
          body: payload,
        });
        await onRefresh();
        selectEntry(res.entry);
        onNotify("success", `Created education draft "${res.entry.title}".`);
      } else if (selectedEntry) {
        const res = await api.requestJson<{ entry: EducationDto }>(
          `/api/admin/education/${selectedEntry.id}`,
          { method: "PATCH", body: payload }
        );
        await onRefresh();
        selectEntry(res.entry);
        onNotify("success", `Updated "${res.entry.title}".`);
      }
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to save education entry.");
    } finally {
      setBusy(false);
    }
  };

  const handlePublishToggle = async () => {
    if (!selectedEntry || !canPublish) return;
    setBusy(true);
    const action = selectedEntry.publicationStatus === "published" ? "unpublish" : "publish";
    try {
      const res = await api.requestJson<{ entry: EducationDto }>(
        `/api/admin/education/${selectedEntry.id}/${action}`,
        { method: "POST" }
      );
      await onRefresh();
      selectEntry(res.entry);
      onNotify("success", action === "publish" ? "Published education entry." : "Moved to draft.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to update status.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEntry = async () => {
    if (!selectedEntry || !canDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/education/${selectedEntry.id}`, { method: "DELETE" });
      await onRefresh();
      startNew();
      onNotify("success", "Deleted education entry and attached supporting PDFs.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete education entry.");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSupportingDoc = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedEntry || !docFile || !canMediaWrite) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("educationEntryId", selectedEntry.id);
      fd.append("title", docTitle.trim() || "Supporting document");
      fd.append("file", docFile);
      await api.uploadFormData("/api/admin/media/supporting-documents", "POST", fd);
      setDocTitle("");
      setDocFile(null);
      await onRefresh();
      onNotify("success", "Uploaded supporting document PDF.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Supporting document upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSupportingDoc = async (docId: string) => {
    if (!canMediaDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/media/supporting-documents/${docId}`, { method: "DELETE" });
      await onRefresh();
      onNotify("success", "Removed supporting document PDF.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete document.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="education-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h1 id="education-heading" className={styles.sectionTitle}>
            Education &amp; credentials
          </h1>
          <p className={styles.sectionHint}>
            Degrees, courses, certifications, awards, and view-only supporting PDF documents.
          </p>
        </div>
        {canWrite && (
          <button type="button" className={styles.btnPrimary} onClick={startNew}>
            New education entry
          </button>
        )}
      </div>

      <div className={styles.splitGrid}>
        <div className={styles.panel}>
          {entries.length === 0 ? (
            <p className={styles.emptyText}>No education entries yet.</p>
          ) : (
            <ul className={styles.recordList}>
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  className={`${styles.recordRow} ${styles.recordRowInteractive} ${
                    !creatingNew && selectedId === entry.id ? styles.recordRowSelected : ""
                  }`}
                  onClick={() => selectEntry(entry)}
                >
                  <div className={styles.recordPrimary}>
                    <span className={styles.recordTitle}>{entry.title}</span>
                    <span className={styles.recordSub}>
                      {entry.entryType} · {entry.institution} · {entry.supportingDocuments.length} PDFs
                    </span>
                  </div>
                  <span
                    className={`${styles.statusText} ${
                      entry.publicationStatus === "published"
                        ? styles.statusPublished
                        : styles.statusDraft
                    }`}
                  >
                    {entry.publicationStatus === "published" ? "Published" : "Draft"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={styles.panel}>
          <h2 className={styles.subHeading}>
            {creatingNew ? "Create education draft" : `Edit "${selectedEntry?.title ?? ""}"`}
          </h2>
          <form className={styles.form} onSubmit={handleSave}>
            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Entry type</span>
                <select
                  className={styles.select}
                  disabled={!canWrite || busy}
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as EducationEntryType)}
                >
                  <option value="degree">Degree</option>
                  <option value="course">Course</option>
                  <option value="certification">Certification</option>
                  <option value="award">Award</option>
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Sort order</span>
                <input
                  type="number"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </label>
            </div>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Title</span>
                <input
                  className={styles.input}
                  required
                  disabled={!canWrite || busy}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Institution / issuer</span>
                <input
                  className={styles.input}
                  required
                  disabled={!canWrite || busy}
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                />
              </label>
            </div>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Start date</span>
                <input
                  type="date"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>End date</span>
                <input
                  type="date"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </label>
            </div>

            <label className={styles.field}>
              <span className={styles.label}>Credential URL</span>
              <input
                type="url"
                className={styles.input}
                disabled={!canWrite || busy}
                placeholder="https://..."
                value={credentialUrl}
                onChange={(e) => setCredentialUrl(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Description</span>
              <textarea
                className={styles.textarea}
                disabled={!canWrite || busy}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <div className={styles.actionRow}>
              {canWrite && (
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  {creatingNew ? "Create draft" : "Save changes"}
                </button>
              )}
              {selectedEntry && canPublish && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={busy}
                  onClick={() => void handlePublishToggle()}
                >
                  {selectedEntry.publicationStatus === "published" ? "Unpublish" : "Publish"}
                </button>
              )}
              {selectedEntry && canDelete && (
                <button
                  type="button"
                  className={styles.btnDanger}
                  disabled={busy}
                  onClick={() => void handleDeleteEntry()}
                >
                  Delete entry
                </button>
              )}
            </div>
          </form>

          {selectedEntry && (
            <div className={styles.dividerSection}>
              <h3 className={styles.subHeading}>Supporting documents (view-only PDFs)</h3>
              {selectedEntry.supportingDocuments.length === 0 ? (
                <p className={styles.emptyText}>No supporting PDFs attached yet.</p>
              ) : (
                <ul className={styles.recordList}>
                  {selectedEntry.supportingDocuments.map((doc) => (
                    <li key={doc.id} className={styles.recordRow}>
                      <div className={styles.recordPrimary}>
                        <span className={styles.recordTitle}>{doc.title}</span>
                        <span className={styles.recordSub}>
                          {doc.originalFilename} · {formatBytes(doc.sizeBytes)}
                        </span>
                      </div>
                      <div className={styles.actionRow} style={{ paddingTop: 0 }}>
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          onClick={() =>
                            void onPreviewMedia(
                              `/api/admin/media/supporting-documents/${doc.id}`,
                              doc.title,
                              "pdf"
                            )
                          }
                        >
                          Preview PDF
                        </button>
                        {canMediaDelete && (
                          <button
                            type="button"
                            className={styles.btnDanger}
                            disabled={busy}
                            onClick={() => void handleDeleteSupportingDoc(doc.id)}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {canMediaWrite && (
                <form
                  className={styles.form}
                  style={{ marginTop: "1rem" }}
                  onSubmit={handleUploadSupportingDoc}
                >
                  <div className={styles.fieldGrid}>
                    <label className={styles.field}>
                      <span className={styles.label}>Document title</span>
                      <input
                        className={styles.input}
                        required
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                      />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.label}>PDF file</span>
                      <input
                        type="file"
                        className={styles.input}
                        accept="application/pdf,.pdf"
                        onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                  <div className={styles.actionRow}>
                    <button
                      type="submit"
                      className={styles.btnSecondary}
                      disabled={busy || !docFile}
                    >
                      Upload supporting PDF
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
