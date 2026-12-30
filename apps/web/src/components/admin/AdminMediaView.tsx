"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  updateMediaMetadataSchema,
  uploadMediaFieldsSchema,
  type AdminMediaAssetDto,
  type AdminProjectDto,
  type MediaKind,
} from "@portfolio/shared";
import {
  associateAdminProjectMedia,
  deleteAdminMedia,
  fetchAdminMediaList,
  fetchAdminProjectsSummary,
  formatAdminErrorMessage,
  formatUtcDateTime,
  updateAdminMediaMetadata,
  uploadAdminMedia,
} from "@/lib/admin-content-api";
import { formatFileSize } from "@/lib/public-api";
import { useAdminAuth } from "./AdminAuthContext";

type UploadKindChoice = "auto" | "image" | "video" | "document";

interface EditMediaValues {
  altText: string;
  caption: string;
  sortOrder: string;
  projectId: string;
}

function parseSortOrder(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") return 0;
  const num = Number(trimmed);
  return Number.isInteger(num) ? num : Number.NaN;
}

export function AdminMediaView() {
  const { client } = useAdminAuth();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [media, setMedia] = useState<AdminMediaAssetDto[]>([]);
  const [projects, setProjects] = useState<AdminProjectDto[]>([]);

  const [kindFilter, setKindFilter] = useState<"all" | MediaKind>("all");
  const [projectFilter, setProjectFilter] = useState<string>("all");

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadKind, setUploadKind] = useState<UploadKindChoice>("auto");
  const [uploadProjectId, setUploadProjectId] = useState("");
  const [uploadAltText, setUploadAltText] = useState("");
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploadSortOrder, setUploadSortOrder] = useState("0");
  const [isUploading, setIsUploading] = useState(false);
  const uploadingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Edit / delete / reorder state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<EditMediaValues>({
    altText: "",
    caption: "",
    sortOrder: "0",
    projectId: "",
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const [mediaRes, projectsRes] = await Promise.all([
      fetchAdminMediaList(client),
      fetchAdminProjectsSummary(client),
    ]);

    if (
      (!mediaRes.ok && mediaRes.error.status === 401) ||
      (!projectsRes.ok && projectsRes.error.status === 401)
    ) {
      setLoading(false);
      return;
    }

    if (!mediaRes.ok) {
      setLoadError(formatAdminErrorMessage(mediaRes.error, "Unable to load media assets."));
      setLoading(false);
      return;
    }

    setMedia(mediaRes.data.media);
    setProjects(projectsRes.ok ? projectsRes.data.projects : []);
    setLoading(false);
  }, [client]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const projectMap = new Map<string, AdminProjectDto>(projects.map((p) => [p.id, p]));

  const handleUploadSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (uploadingRef.current) return;

    setBanner(null);

    if (!selectedFile) {
      setBanner({ kind: "error", text: "Choose an image, short video, or PDF file to upload." });
      return;
    }

    const fieldsCandidate = {
      ...(uploadKind !== "auto" ? { kind: uploadKind } : {}),
      ...(uploadProjectId ? { projectId: uploadProjectId } : {}),
      ...(uploadAltText.trim() ? { altText: uploadAltText.trim() } : {}),
      ...(uploadCaption.trim() ? { caption: uploadCaption.trim() } : {}),
      sortOrder: parseSortOrder(uploadSortOrder),
    };

    const parsed = uploadMediaFieldsSchema.safeParse(fieldsCandidate);
    if (!parsed.success) {
      setBanner({
        kind: "error",
        text: parsed.error.issues[0]?.message ?? "Please review upload metadata fields.",
      });
      return;
    }

    uploadingRef.current = true;
    setIsUploading(true);

    try {
      const res = await uploadAdminMedia(client, selectedFile, parsed.data);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to upload media file."),
        });
        return;
      }

      setSelectedFile(null);
      setUploadAltText("");
      setUploadCaption("");
      setUploadSortOrder("0");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setBanner({
        kind: "success",
        text: `Uploaded "${res.data.media.originalFilename}" (${res.data.media.kind}).`,
      });
      await loadData();
    } finally {
      uploadingRef.current = false;
      setIsUploading(false);
    }
  };

  const startEditing = (asset: AdminMediaAssetDto) => {
    setBanner(null);
    setConfirmDeleteId(null);
    setEditingId(asset.id);
    setEditValues({
      altText: asset.altText,
      caption: asset.caption,
      sortOrder: String(asset.sortOrder),
      projectId: asset.projectId ?? "",
    });
  };

  const handleSaveMetadata = async (
    event: FormEvent<HTMLFormElement>,
    asset: AdminMediaAssetDto,
  ) => {
    event.preventDefault();
    if (busyId) return;

    const candidate = {
      altText: editValues.altText,
      caption: editValues.caption,
      sortOrder: parseSortOrder(editValues.sortOrder),
      ...(asset.kind !== "cv" ? { projectId: editValues.projectId || null } : {}),
    };

    const parsed = updateMediaMetadataSchema.safeParse(candidate);
    if (!parsed.success) {
      setBanner({
        kind: "error",
        text: parsed.error.issues[0]?.message ?? "Invalid media metadata.",
      });
      return;
    }

    setBanner(null);
    setBusyId(asset.id);

    try {
      const res = await updateAdminMediaMetadata(client, asset.id, parsed.data);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to update media metadata."),
        });
        return;
      }

      setEditingId(null);
      setBanner({
        kind: "success",
        text: `Saved metadata for "${res.data.media.originalFilename}".`,
      });
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAsset = async (asset: AdminMediaAssetDto) => {
    if (busyId) return;
    setBanner(null);
    setBusyId(asset.id);

    try {
      const res = await deleteAdminMedia(client, asset.id);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to delete media asset."),
        });
        return;
      }

      setConfirmDeleteId(null);
      if (editingId === asset.id) setEditingId(null);
      setBanner({ kind: "success", text: `Deleted "${asset.originalFilename}".` });
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const filteredMedia = media.filter((asset) => {
    if (kindFilter !== "all" && asset.kind !== kindFilter) return false;
    if (projectFilter === "unassigned" && asset.projectId !== null) return false;
    if (
      projectFilter !== "all" &&
      projectFilter !== "unassigned" &&
      asset.projectId !== projectFilter
    ) {
      return false;
    }
    return true;
  });

  const canReorderFilteredProject =
    projectFilter !== "all" && projectFilter !== "unassigned" && kindFilter === "all";

  const handleMoveInProject = async (index: number, delta: -1 | 1) => {
    if (!canReorderFilteredProject || busyId) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= filteredMedia.length) return;

    const ids = filteredMedia.map((a) => a.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(targetIndex, 0, moved);

    setBanner(null);
    setBusyId(moved);
    try {
      const res = await associateAdminProjectMedia(client, projectFilter, { mediaIds: ids });
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to reorder project media."),
        });
        return;
      }
      setBanner({ kind: "success", text: "Updated project media order." });
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <h1 className="admin-page__title">Media Manager</h1>
        <p className="admin-page__subtitle">
          Upload local images (JPG/PNG/WebP, up to 10 MB), short demo videos (MP4/WebM, up to 50
          MB), and PDF documents (up to 20 MB). Server-side magic-byte checks enforce file safety.
        </p>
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

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-media-upload-heading">
        <div className="admin-sheet__header">
          <h2 id="admin-media-upload-heading" className="admin-sheet__title">
            Upload media asset
          </h2>
          <p className="admin-sheet__lead">
            For resume PDFs published on /cv, use{" "}
            <Link href="/admin/cv" className="admin-inline-link">
              CV / Resume
            </Link>
            .
          </p>
        </div>

        <form
          className="contact-form"
          onSubmit={handleUploadSubmit}
          noValidate
          aria-busy={isUploading}
        >
          <div className="admin-form-grid">
            <div className="form-field">
              <label htmlFor="media-upload-file" className="form-label">
                Media file <span aria-hidden="true">*</span>
              </label>
              <input
                ref={fileInputRef}
                id="media-upload-file"
                name="file"
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.pdf"
                className="form-input"
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  setSelectedFile(e.target.files?.[0] ?? null);
                  setBanner(null);
                }}
                disabled={isUploading}
              />
              <p className="form-hint">JPG, PNG, WebP, MP4, WebM, or PDF. SVG is rejected.</p>
            </div>

            <div className="form-field">
              <label htmlFor="media-upload-kind" className="form-label">
                Media category
              </label>
              <select
                id="media-upload-kind"
                className="form-input"
                value={uploadKind}
                onChange={(e) => setUploadKind(e.target.value as UploadKindChoice)}
                disabled={isUploading}
              >
                <option value="auto">Auto-detect from file</option>
                <option value="image">Image (JPG / PNG / WebP)</option>
                <option value="video">Short video (MP4 / WebM)</option>
                <option value="document">Document (PDF)</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="media-upload-project" className="form-label">
                Assign to project
              </label>
              <select
                id="media-upload-project"
                className="form-input"
                value={uploadProjectId}
                onChange={(e) => setUploadProjectId(e.target.value)}
                disabled={isUploading}
              >
                <option value="">Unassigned (library / OG image)</option>
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.title} ({proj.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="media-upload-order" className="form-label">
                Sort order
              </label>
              <input
                id="media-upload-order"
                type="number"
                min={0}
                max={10000}
                className="form-input"
                value={uploadSortOrder}
                onChange={(e) => setUploadSortOrder(e.target.value)}
                disabled={isUploading}
              />
            </div>

            <div className="form-field">
              <label htmlFor="media-upload-alt" className="form-label">
                Alt text
              </label>
              <input
                id="media-upload-alt"
                type="text"
                maxLength={300}
                placeholder="Descriptive alt text for screenshots"
                className="form-input"
                value={uploadAltText}
                onChange={(e) => setUploadAltText(e.target.value)}
                disabled={isUploading}
              />
            </div>

            <div className="form-field">
              <label htmlFor="media-upload-caption" className="form-label">
                Caption
              </label>
              <input
                id="media-upload-caption"
                type="text"
                maxLength={500}
                placeholder="Optional display caption"
                className="form-input"
                value={uploadCaption}
                onChange={(e) => setUploadCaption(e.target.value)}
                disabled={isUploading}
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={isUploading || !selectedFile}>
              {isUploading ? "Uploading…" : "Upload media"}
            </button>
          </div>
        </form>
      </section>

      {loading && (
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Loading media library…</p>
        </div>
      )}

      {!loading && loadError && (
        <div className="form-banner form-banner--error admin-alert-row" role="alert">
          <p className="form-banner__text">Error: {loadError}</p>
          <button type="button" className="btn-secondary" onClick={() => void loadData()}>
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && (
        <section
          className="surface-sheet admin-sheet"
          aria-labelledby="admin-media-library-heading"
        >
          <div className="admin-list-toolbar">
            <h2 id="admin-media-library-heading" className="admin-sheet__title">
              Media library ({filteredMedia.length}
              {filteredMedia.length !== media.length ? ` of ${media.length}` : ""})
            </h2>

            <div className="admin-media-filters">
              <div className="admin-filter-group" role="group" aria-label="Filter media by kind">
                {(["all", "image", "video", "document", "cv"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className="admin-filter-btn"
                    aria-pressed={kindFilter === kind}
                    onClick={() => setKindFilter(kind)}
                  >
                    {kind === "all"
                      ? "All"
                      : kind === "cv"
                        ? "CV"
                        : `${kind.charAt(0).toUpperCase()}${kind.slice(1)}s`}
                  </button>
                ))}
              </div>

              <label className="admin-filter-select-label">
                <span className="sr-only">Filter by project</span>
                <select
                  aria-label="Filter media by project"
                  className="form-input admin-filter-select"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                >
                  <option value="all">All projects</option>
                  <option value="unassigned">Unassigned only</option>
                  {projects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {filteredMedia.length === 0 ? (
            <p className="admin-sheet__lead">
              {media.length === 0
                ? "No media assets uploaded yet. Upload your first image, short video, or PDF above."
                : "No media assets match the selected filters."}
            </p>
          ) : (
            <ul className="admin-media-grid">
              {filteredMedia.map((asset, idx) => {
                const isEditing = editingId === asset.id;
                const isConfirmingDelete = confirmDeleteId === asset.id;
                const isBusy = busyId === asset.id;
                const isProtected = asset.isActiveCv || asset.isOgImage;
                const assignedProject = asset.projectId ? projectMap.get(asset.projectId) : null;

                return (
                  <li key={asset.id} className="surface-sheet admin-media-card">
                    <div className="admin-media-card__stage">
                      {asset.kind === "image" ? (
                        <img
                          src={`/media/${asset.id}`}
                          alt={asset.altText || asset.originalFilename}
                          className="admin-media-card__img"
                          loading="lazy"
                        />
                      ) : asset.kind === "video" ? (
                        <video
                          controls
                          preload="metadata"
                          src={`/media/${asset.id}`}
                          className="admin-media-card__video"
                        />
                      ) : (
                        <div className="admin-media-card__doc">
                          <span className="admin-status-badge admin-status-badge--draft">
                            {asset.kind === "cv" ? "CV PDF" : "PDF Document"}
                          </span>
                          <span className="admin-section-list__desc">{asset.originalFilename}</span>
                        </div>
                      )}
                    </div>

                    <div className="admin-media-card__body">
                      <div className="admin-project-row-title">
                        <span className="admin-section-list__name">{asset.originalFilename}</span>
                        {asset.isActiveCv && (
                          <span className="admin-status-badge admin-status-badge--published">
                            Active CV
                          </span>
                        )}
                        {asset.isOgImage && (
                          <span className="admin-status-badge admin-status-badge--featured">
                            OG Image
                          </span>
                        )}
                      </div>

                      <p className="admin-section-list__desc">
                        {asset.kind} · {asset.mimeType} · {formatFileSize(asset.sizeBytes)} · Order{" "}
                        {asset.sortOrder}
                      </p>
                      <p className="admin-section-list__desc">
                        {assignedProject
                          ? `Project: ${assignedProject.title}`
                          : asset.kind === "cv"
                            ? "Managed via CV / Resume"
                            : "Unassigned"}
                        {" · "}
                        {formatUtcDateTime(asset.createdAt)} UTC
                      </p>

                      {isEditing ? (
                        <form
                          className="admin-media-meta-form"
                          onSubmit={(e) => void handleSaveMetadata(e, asset)}
                          noValidate
                        >
                          <div className="form-field">
                            <label htmlFor={`media-alt-${asset.id}`} className="form-label">
                              Alt text
                            </label>
                            <input
                              id={`media-alt-${asset.id}`}
                              type="text"
                              maxLength={300}
                              className="form-input"
                              value={editValues.altText}
                              onChange={(e) =>
                                setEditValues((prev) => ({ ...prev, altText: e.target.value }))
                              }
                              disabled={isBusy}
                            />
                          </div>

                          <div className="form-field">
                            <label htmlFor={`media-cap-${asset.id}`} className="form-label">
                              Caption
                            </label>
                            <input
                              id={`media-cap-${asset.id}`}
                              type="text"
                              maxLength={500}
                              className="form-input"
                              value={editValues.caption}
                              onChange={(e) =>
                                setEditValues((prev) => ({ ...prev, caption: e.target.value }))
                              }
                              disabled={isBusy}
                            />
                          </div>

                          <div className="admin-form-grid">
                            <div className="form-field">
                              <label htmlFor={`media-ord-${asset.id}`} className="form-label">
                                Sort order
                              </label>
                              <input
                                id={`media-ord-${asset.id}`}
                                type="number"
                                min={0}
                                max={10000}
                                className="form-input"
                                value={editValues.sortOrder}
                                onChange={(e) =>
                                  setEditValues((prev) => ({ ...prev, sortOrder: e.target.value }))
                                }
                                disabled={isBusy}
                              />
                            </div>

                            {asset.kind !== "cv" && (
                              <div className="form-field">
                                <label htmlFor={`media-proj-${asset.id}`} className="form-label">
                                  Project
                                </label>
                                <select
                                  id={`media-proj-${asset.id}`}
                                  className="form-input"
                                  value={editValues.projectId}
                                  onChange={(e) =>
                                    setEditValues((prev) => ({
                                      ...prev,
                                      projectId: e.target.value,
                                    }))
                                  }
                                  disabled={isBusy}
                                >
                                  <option value="">Unassigned</option>
                                  {projects.map((proj) => (
                                    <option key={proj.id} value={proj.id}>
                                      {proj.title}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>

                          <div className="admin-item-actions">
                            <button
                              type="submit"
                              className="btn-primary admin-compact-btn"
                              disabled={isBusy}
                            >
                              {isBusy ? "Saving…" : "Save"}
                            </button>
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => setEditingId(null)}
                              disabled={isBusy}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <p className="admin-section-list__desc">
                            Alt: {asset.altText || "—"}
                            {asset.caption ? ` · Caption: ${asset.caption}` : ""}
                          </p>

                          <div className="admin-item-actions">
                            {canReorderFilteredProject && (
                              <>
                                <button
                                  type="button"
                                  className="btn-secondary admin-compact-btn"
                                  onClick={() => void handleMoveInProject(idx, -1)}
                                  disabled={idx === 0 || busyId !== null}
                                  aria-label={`Move ${asset.originalFilename} up`}
                                >
                                  Up
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary admin-compact-btn"
                                  onClick={() => void handleMoveInProject(idx, 1)}
                                  disabled={idx === filteredMedia.length - 1 || busyId !== null}
                                  aria-label={`Move ${asset.originalFilename} down`}
                                >
                                  Down
                                </button>
                              </>
                            )}

                            <a
                              href={`/media/${asset.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary admin-compact-btn"
                            >
                              Preview
                            </a>
                            <a
                              href={`/media/${asset.id}?download=1`}
                              download={asset.originalFilename}
                              className="btn-secondary admin-compact-btn"
                            >
                              Download
                            </a>
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => startEditing(asset)}
                              disabled={busyId !== null}
                            >
                              Edit
                            </button>

                            {isProtected ? (
                              <span className="admin-section-list__status">
                                In use (unassign to delete)
                              </span>
                            ) : isConfirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  className="btn-danger admin-compact-btn"
                                  onClick={() => void handleDeleteAsset(asset)}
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
                                onClick={() => setConfirmDeleteId(asset.id)}
                                disabled={busyId !== null}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
