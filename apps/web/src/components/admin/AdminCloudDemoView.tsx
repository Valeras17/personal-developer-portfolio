"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  createCloudDemoEntrySchema,
  updateCloudDemoEntrySchema,
  type CloudDemoEntryDto,
  type CloudDemoStatusResponse,
} from "@portfolio/shared";
import {
  createAdminCloudDemoEntry,
  deleteAdminCloudDemoEntry,
  fetchAdminCloudDemoEntries,
  fetchAdminCloudDemoStatus,
  formatAdminErrorMessage,
  formatUtcDateTime,
  updateAdminCloudDemoEntry,
} from "@/lib/admin-content-api";
import { useAdminAuth } from "./AdminAuthContext";

interface EntryFormValues {
  title: string;
  category: string;
  notes: string;
}

type EntryFieldErrors = Partial<Record<keyof EntryFormValues, string>>;

const EMPTY_FORM: EntryFormValues = {
  title: "",
  category: "",
  notes: "",
};

const PAGE_LIMIT = 20;

function mapIssuesToErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): EntryFieldErrors {
  const errors: EntryFieldErrors = {};
  for (const issue of issues) {
    const first = issue.path[0];
    if (first === "title" || first === "category" || first === "notes") {
      if (!errors[first]) errors[first] = issue.message;
    }
  }
  return errors;
}

function mapServerErrors(raw: Record<string, string[]> | undefined): EntryFieldErrors {
  if (!raw) return {};
  const errors: EntryFieldErrors = {};
  for (const key of ["title", "category", "notes"] as const) {
    const msg = raw[key]?.[0];
    if (msg) errors[key] = msg;
  }
  return errors;
}

function statusBadgeLabel(status: CloudDemoStatusResponse["status"]): string {
  switch (status) {
    case "connected":
      return "Connected";
    case "connecting":
      return "Connecting";
    case "disabled":
      return "Disabled";
    case "unavailable":
      return "Unavailable";
  }
}

export function AdminCloudDemoView() {
  const { client } = useAdminAuth();

  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudDemoStatusResponse | null>(null);

  const [loadingEntries, setLoadingEntries] = useState(false);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [entries, setEntries] = useState<CloudDemoEntryDto[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [categoryInput, setCategoryInput] = useState("");
  const [appliedCategory, setAppliedCategory] = useState("");

  const [createForm, setCreateForm] = useState<EntryFormValues>(EMPTY_FORM);
  const [createErrors, setCreateErrors] = useState<EntryFieldErrors>({});
  const [isCreating, setIsCreating] = useState(false);
  const creatingRef = useRef(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EntryFormValues>(EMPTY_FORM);
  const [editErrors, setEditErrors] = useState<EntryFieldErrors>({});
  const [isUpdating, setIsUpdating] = useState(false);
  const updatingRef = useRef(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadEntries = useCallback(
    async (targetPage: number, targetCategory: string) => {
      setLoadingEntries(true);
      setEntriesError(null);

      const res = await fetchAdminCloudDemoEntries(client, {
        page: targetPage,
        limit: PAGE_LIMIT,
        category: targetCategory || undefined,
      });

      if (!res.ok) {
        if (res.error.status === 401) {
          setLoadingEntries(false);
          return;
        }
        if (
          res.error.status === 503 &&
          (res.error.code === "CLOUD_DEMO_DISABLED" || res.error.code === "CLOUD_DEMO_UNAVAILABLE")
        ) {
          setEntries([]);
          setTotalCount(0);
          setTotalPages(0);
          setEntriesError(res.error.message);
          setLoadingEntries(false);
          return;
        }
        setEntriesError(
          formatAdminErrorMessage(res.error, "Unable to load MongoDB Atlas entries."),
        );
        setLoadingEntries(false);
        return;
      }

      setEntries(res.data.entries);
      setTotalCount(res.data.pagination.total);
      setTotalPages(res.data.pagination.totalPages);
      setLoadingEntries(false);
    },
    [client],
  );

  const refreshAll = useCallback(
    async (targetPage: number = page, targetCategory: string = appliedCategory) => {
      setLoadingStatus(true);
      setStatusError(null);

      const statusRes = await fetchAdminCloudDemoStatus(client);
      if (!statusRes.ok) {
        if (statusRes.error.status === 401) {
          setLoadingStatus(false);
          return;
        }
        setStatusError(
          formatAdminErrorMessage(statusRes.error, "Unable to check MongoDB Atlas status."),
        );
        setLoadingStatus(false);
        return;
      }

      setCloudStatus(statusRes.data);
      setLoadingStatus(false);

      if (statusRes.data.available && statusRes.data.status === "connected") {
        await loadEntries(targetPage, targetCategory);
      } else {
        setEntries([]);
        setTotalCount(0);
        setTotalPages(0);
        setEntriesError(null);
      }
    },
    [client, page, appliedCategory, loadEntries],
  );

  useEffect(() => {
    void refreshAll(page, appliedCategory);
  }, [page, appliedCategory, refreshAll]);

  const handleApplyCategoryFilter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setAppliedCategory(categoryInput.trim());
  };

  const handleClearCategoryFilter = () => {
    setCategoryInput("");
    setPage(1);
    setAppliedCategory("");
  };

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingRef.current || !cloudStatus?.available) return;

    setBanner(null);

    const parsed = createCloudDemoEntrySchema.safeParse(createForm);
    if (!parsed.success) {
      setCreateErrors(mapIssuesToErrors(parsed.error.issues));
      setBanner({ kind: "error", text: "Please fix the highlighted entry fields." });
      return;
    }

    creatingRef.current = true;
    setIsCreating(true);
    setCreateErrors({});

    try {
      const res = await createAdminCloudDemoEntry(client, parsed.data);
      if (!res.ok) {
        if (res.error.status === 401) return;
        if (res.error.status === 400 && res.error.fieldErrors) {
          setCreateErrors(mapServerErrors(res.error.fieldErrors));
          setBanner({ kind: "error", text: "Please review the highlighted fields." });
          return;
        }
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to create MongoDB Atlas entry."),
        });
        if (res.error.status === 503) {
          await refreshAll(page, appliedCategory);
        }
        return;
      }

      setCreateForm(EMPTY_FORM);
      setBanner({
        kind: "success",
        text: `Created MongoDB Atlas entry "${res.data.entry.title}".`,
      });
      setPage(1);
      await loadEntries(1, appliedCategory);
    } finally {
      creatingRef.current = false;
      setIsCreating(false);
    }
  };

  const startEditing = (entry: CloudDemoEntryDto) => {
    setBanner(null);
    setConfirmDeleteId(null);
    setEditingId(entry.id);
    setEditErrors({});
    setEditForm({
      title: entry.title,
      category: entry.category,
      notes: entry.notes,
    });
  };

  const handleEditSubmit = async (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault();
    if (updatingRef.current) return;

    setBanner(null);

    const parsed = updateCloudDemoEntrySchema.safeParse(editForm);
    if (!parsed.success) {
      setEditErrors(mapIssuesToErrors(parsed.error.issues));
      setBanner({ kind: "error", text: "Please fix the highlighted entry fields." });
      return;
    }

    updatingRef.current = true;
    setIsUpdating(true);
    setEditErrors({});

    try {
      const res = await updateAdminCloudDemoEntry(client, id, parsed.data);
      if (!res.ok) {
        if (res.error.status === 401) return;
        if (res.error.status === 400 && res.error.fieldErrors) {
          setEditErrors(mapServerErrors(res.error.fieldErrors));
          setBanner({ kind: "error", text: "Please fix the validation errors." });
          return;
        }
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to update entry."),
        });
        if (res.error.status === 503) {
          await refreshAll(page, appliedCategory);
        }
        return;
      }

      setEditingId(null);
      setBanner({ kind: "success", text: `Updated entry "${res.data.entry.title}".` });
      await loadEntries(page, appliedCategory);
    } finally {
      updatingRef.current = false;
      setIsUpdating(false);
    }
  };

  const handleDelete = async (entry: CloudDemoEntryDto) => {
    if (busyId) return;
    setBanner(null);
    setBusyId(entry.id);

    try {
      const res = await deleteAdminCloudDemoEntry(client, entry.id);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to delete entry."),
        });
        if (res.error.status === 503) {
          await refreshAll(page, appliedCategory);
        }
        return;
      }

      setConfirmDeleteId(null);
      if (editingId === entry.id) setEditingId(null);
      setBanner({ kind: "success", text: `Deleted entry "${entry.title}".` });
      const nextPage = entries.length === 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      await loadEntries(nextPage, appliedCategory);
    } finally {
      setBusyId(null);
    }
  };

  const isConnected = Boolean(cloudStatus?.available && cloudStatus.status === "connected");

  return (
    <div className="admin-page">
      <header className="admin-page__header admin-page__header--row">
        <div className="admin-page__header-copy">
          <h1 className="admin-page__title">Cloud Database Demo (MongoDB Atlas)</h1>
          <p className="admin-page__subtitle">
            Isolated administrative CRUD demonstration targeting MongoDB Atlas collection{" "}
            <code>portfolio_cloud_demo_entries</code>. Core PostgreSQL portfolio features remain
            unaffected when Atlas is disabled or unreachable.
          </p>
        </div>

        <button
          type="button"
          className="btn-secondary"
          onClick={() => void refreshAll(page, appliedCategory)}
          disabled={loadingStatus || loadingEntries}
        >
          {loadingStatus ? "Checking…" : "Check connection"}
        </button>
      </header>

      {banner && (
        <div
          className={`form-banner form-banner--${banner.kind}`}
          role={banner.kind === "error" ? "alert" : "status"}
          aria-live={banner.kind === "error" ? "assertive" : "polite"}
        >
          <p className="form-banner__text">
            {banner.kind === "error" ? "Error: " : ""}
            {banner.text}
          </p>
        </div>
      )}

      {loadingStatus && !cloudStatus && (
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Checking MongoDB Atlas connection…</p>
        </div>
      )}

      {statusError && (
        <div className="form-banner form-banner--error admin-alert-row" role="alert">
          <p className="form-banner__text">Error: {statusError}</p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void refreshAll(page, appliedCategory)}
          >
            Retry
          </button>
        </div>
      )}

      {cloudStatus && (
        <section className="surface-sheet admin-sheet" aria-labelledby="admin-cloud-status-heading">
          <div className="admin-list-toolbar">
            <div className="admin-project-row-title">
              <h2 id="admin-cloud-status-heading" className="admin-sheet__title">
                Connection status
              </h2>
              <span
                className={`admin-status-badge ${isConnected ? "admin-status-badge--published" : "admin-status-badge--warning"}`}
              >
                {statusBadgeLabel(cloudStatus.status)}
              </span>
            </div>
            <span className="admin-section-list__desc">
              Checked {formatUtcDateTime(cloudStatus.checkedAt)} UTC
            </span>
          </div>

          <p className="admin-sheet__lead">{cloudStatus.message}</p>

          {!isConnected && (
            <div className="state-notice state-notice--unavailable" role="status">
              <h3 className="state-notice__title">
                {cloudStatus.status === "disabled"
                  ? "MongoDB Atlas is not configured"
                  : "MongoDB Atlas is temporarily unavailable"}
              </h3>
              <p className="state-notice__description">
                {cloudStatus.status === "disabled"
                  ? "Set MONGODB_URI in the server environment to enable live MongoDB Atlas CRUD operations. No fallback writes are made to PostgreSQL."
                  : "The server could not reach MongoDB Atlas. Core PostgreSQL portfolio features continue operating normally; use Check connection once Atlas is reachable."}
              </p>
            </div>
          )}
        </section>
      )}

      {isConnected && (
        <>
          <section
            className="surface-sheet admin-sheet"
            aria-labelledby="admin-cloud-create-heading"
          >
            <h2 id="admin-cloud-create-heading" className="admin-sheet__title">
              Create Atlas demo entry
            </h2>

            <form
              className="contact-form"
              onSubmit={handleCreateSubmit}
              noValidate
              aria-busy={isCreating}
            >
              <div className="admin-form-grid">
                <div className="form-field">
                  <label htmlFor="cloud-title" className="form-label">
                    Title <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="cloud-title"
                    name="title"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="Atlas connectivity verification"
                    className="form-input"
                    value={createForm.title}
                    onChange={(e) => {
                      setCreateForm((prev) => ({ ...prev, title: e.target.value }));
                      if (createErrors.title) {
                        setCreateErrors((prev) => ({ ...prev, title: undefined }));
                      }
                    }}
                    aria-invalid={createErrors.title ? "true" : "false"}
                    aria-describedby={createErrors.title ? "cloud-title-error" : undefined}
                    disabled={isCreating}
                  />
                  {createErrors.title && (
                    <p id="cloud-title-error" className="form-error" role="alert">
                      Error: {createErrors.title}
                    </p>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="cloud-category" className="form-label">
                    Category <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="cloud-category"
                    name="category"
                    type="text"
                    required
                    maxLength={60}
                    placeholder="diagnostics, note, release…"
                    className="form-input"
                    value={createForm.category}
                    onChange={(e) => {
                      setCreateForm((prev) => ({ ...prev, category: e.target.value }));
                      if (createErrors.category) {
                        setCreateErrors((prev) => ({ ...prev, category: undefined }));
                      }
                    }}
                    aria-invalid={createErrors.category ? "true" : "false"}
                    aria-describedby={createErrors.category ? "cloud-category-error" : undefined}
                    disabled={isCreating}
                  />
                  {createErrors.category && (
                    <p id="cloud-category-error" className="form-error" role="alert">
                      Error: {createErrors.category}
                    </p>
                  )}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="cloud-notes" className="form-label">
                  Notes <span aria-hidden="true">*</span>
                </label>
                <textarea
                  id="cloud-notes"
                  name="notes"
                  required
                  rows={3}
                  maxLength={2000}
                  className="form-textarea admin-textarea--compact"
                  value={createForm.notes}
                  onChange={(e) => {
                    setCreateForm((prev) => ({ ...prev, notes: e.target.value }));
                    if (createErrors.notes) {
                      setCreateErrors((prev) => ({ ...prev, notes: undefined }));
                    }
                  }}
                  aria-invalid={createErrors.notes ? "true" : "false"}
                  aria-describedby={createErrors.notes ? "cloud-notes-error" : undefined}
                  disabled={isCreating}
                />
                {createErrors.notes && (
                  <p id="cloud-notes-error" className="form-error" role="alert">
                    Error: {createErrors.notes}
                  </p>
                )}
              </div>

              <div className="form-actions">
                <button type="submit" className="btn-primary" disabled={isCreating}>
                  {isCreating ? "Saving entry…" : "Create entry"}
                </button>
              </div>
            </form>
          </section>

          <section
            className="surface-sheet admin-sheet"
            aria-labelledby="admin-cloud-entries-heading"
          >
            <div className="admin-list-toolbar">
              <h2 id="admin-cloud-entries-heading" className="admin-sheet__title">
                Stored Atlas entries ({totalCount})
              </h2>

              <form className="admin-cloud-filter" onSubmit={handleApplyCategoryFilter}>
                <label htmlFor="cloud-filter-category" className="sr-only">
                  Filter by exact category
                </label>
                <input
                  id="cloud-filter-category"
                  type="text"
                  maxLength={60}
                  placeholder="Exact category…"
                  className="form-input admin-filter-select"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                />
                <button type="submit" className="btn-secondary admin-compact-btn">
                  Filter
                </button>
                {appliedCategory && (
                  <button
                    type="button"
                    className="btn-secondary admin-compact-btn"
                    onClick={handleClearCategoryFilter}
                  >
                    Clear
                  </button>
                )}
              </form>
            </div>

            {loadingEntries && (
              <p className="admin-sheet__lead" role="status">
                Loading Atlas entries…
              </p>
            )}

            {!loadingEntries && entriesError && (
              <div className="form-banner form-banner--error admin-alert-row" role="alert">
                <p className="form-banner__text">Error: {entriesError}</p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void loadEntries(page, appliedCategory)}
                >
                  Retry
                </button>
              </div>
            )}

            {!loadingEntries && !entriesError && entries.length === 0 && (
              <p className="admin-sheet__lead">
                {appliedCategory
                  ? `No MongoDB Atlas entries found in category "${appliedCategory}".`
                  : "No MongoDB Atlas entries stored yet. Create your first entry above to verify live persistence."}
              </p>
            )}

            {!loadingEntries && !entriesError && entries.length > 0 && (
              <>
                <ul className="admin-section-list">
                  {entries.map((entry) => {
                    const isEditing = editingId === entry.id;
                    const isConfirming = confirmDeleteId === entry.id;
                    const isBusy = busyId === entry.id;

                    if (isEditing) {
                      return (
                        <li key={entry.id} className="admin-skill-edit-row">
                          <form
                            className="contact-form"
                            onSubmit={(e) => void handleEditSubmit(e, entry.id)}
                            noValidate
                            aria-busy={isUpdating}
                          >
                            <div className="admin-form-grid">
                              <div className="form-field">
                                <label
                                  htmlFor={`edit-cloud-title-${entry.id}`}
                                  className="form-label"
                                >
                                  Title
                                </label>
                                <input
                                  id={`edit-cloud-title-${entry.id}`}
                                  type="text"
                                  required
                                  maxLength={120}
                                  className="form-input"
                                  value={editForm.title}
                                  onChange={(e) =>
                                    setEditForm((prev) => ({ ...prev, title: e.target.value }))
                                  }
                                  aria-invalid={editErrors.title ? "true" : "false"}
                                  disabled={isUpdating}
                                />
                                {editErrors.title && (
                                  <p className="form-error" role="alert">
                                    Error: {editErrors.title}
                                  </p>
                                )}
                              </div>

                              <div className="form-field">
                                <label
                                  htmlFor={`edit-cloud-cat-${entry.id}`}
                                  className="form-label"
                                >
                                  Category
                                </label>
                                <input
                                  id={`edit-cloud-cat-${entry.id}`}
                                  type="text"
                                  required
                                  maxLength={60}
                                  className="form-input"
                                  value={editForm.category}
                                  onChange={(e) =>
                                    setEditForm((prev) => ({ ...prev, category: e.target.value }))
                                  }
                                  aria-invalid={editErrors.category ? "true" : "false"}
                                  disabled={isUpdating}
                                />
                                {editErrors.category && (
                                  <p className="form-error" role="alert">
                                    Error: {editErrors.category}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="form-field">
                              <label
                                htmlFor={`edit-cloud-notes-${entry.id}`}
                                className="form-label"
                              >
                                Notes
                              </label>
                              <textarea
                                id={`edit-cloud-notes-${entry.id}`}
                                rows={3}
                                required
                                maxLength={2000}
                                className="form-textarea admin-textarea--compact"
                                value={editForm.notes}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, notes: e.target.value }))
                                }
                                aria-invalid={editErrors.notes ? "true" : "false"}
                                disabled={isUpdating}
                              />
                              {editErrors.notes && (
                                <p className="form-error" role="alert">
                                  Error: {editErrors.notes}
                                </p>
                              )}
                            </div>

                            <div className="form-actions">
                              <button type="submit" className="btn-primary" disabled={isUpdating}>
                                {isUpdating ? "Saving…" : "Save changes"}
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => setEditingId(null)}
                                disabled={isUpdating}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        </li>
                      );
                    }

                    return (
                      <li key={entry.id} className="admin-section-list__item">
                        <div className="admin-section-list__body">
                          <div className="admin-project-row-title">
                            <span className="admin-section-list__name">{entry.title}</span>
                            <span className="admin-status-badge admin-status-badge--draft">
                              {entry.category}
                            </span>
                          </div>
                          <p className="admin-cloud-notes">{entry.notes}</p>
                          <span className="admin-section-list__desc">
                            Updated {formatUtcDateTime(entry.updatedAt)} UTC
                          </span>
                        </div>

                        <div className="admin-item-actions">
                          <button
                            type="button"
                            className="btn-secondary admin-compact-btn"
                            onClick={() => startEditing(entry)}
                            disabled={busyId !== null}
                          >
                            Edit
                          </button>

                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                className="btn-danger admin-compact-btn"
                                onClick={() => void handleDelete(entry)}
                                disabled={isBusy}
                              >
                                {isBusy ? "Deleting…" : "Confirm delete"}
                              </button>
                              <button
                                type="button"
                                className="btn-secondary admin-compact-btn"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={isBusy}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => {
                                setEditingId(null);
                                setConfirmDeleteId(entry.id);
                              }}
                              disabled={busyId !== null}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {totalPages > 1 && (
                  <nav className="admin-pagination" aria-label="Cloud demo pagination">
                    <button
                      type="button"
                      className="btn-secondary admin-compact-btn"
                      disabled={page <= 1 || loadingEntries}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <span className="admin-section-list__desc">
                      Page {page} of {totalPages}
                    </span>
                    <button
                      type="button"
                      className="btn-secondary admin-compact-btn"
                      disabled={page >= totalPages || loadingEntries}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </button>
                  </nav>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
