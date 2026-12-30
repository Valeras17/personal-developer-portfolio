"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { AdminMediaAssetDto } from "@portfolio/shared";
import {
  deleteAdminMedia,
  fetchAdminMediaList,
  fetchAdminProfile,
  formatAdminErrorMessage,
  formatUtcDateTime,
  patchAdminProfile,
  uploadAdminCv,
} from "@/lib/admin-content-api";
import { formatFileSize } from "@/lib/public-api";
import { useAdminAuth } from "./AdminAuthContext";

export function AdminCvView() {
  const { client } = useAdminAuth();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profileInitialized, setProfileInitialized] = useState(false);
  const [activeCvMediaId, setActiveCvMediaId] = useState<string | null>(null);
  const [cvAssets, setCvAssets] = useState<AdminMediaAssetDto[]>([]);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [busyAssetId, setBusyAssetId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadingRef = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const [profileRes, mediaRes] = await Promise.all([
      fetchAdminProfile(client),
      fetchAdminMediaList(client, { kind: "cv" }),
    ]);

    if (
      (!profileRes.ok && profileRes.error.status === 401) ||
      (!mediaRes.ok && mediaRes.error.status === 401)
    ) {
      setLoading(false);
      return;
    }

    if (!profileRes.ok || !mediaRes.ok) {
      const error = !profileRes.ok ? profileRes.error : !mediaRes.ok ? mediaRes.error : null;
      setLoadError(
        error
          ? formatAdminErrorMessage(error, "Unable to load CV / Resume state.")
          : "Unable to load CV / Resume state.",
      );
      setLoading(false);
      return;
    }

    setProfileInitialized(profileRes.data.initialized);
    setActiveCvMediaId(profileRes.data.profile?.activeCvMediaId ?? null);
    setCvAssets(mediaRes.data.media);
    setLoading(false);
  }, [client]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setBanner(null);
  };

  const handleUploadSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (uploadingRef.current || !profileInitialized) return;

    setBanner(null);

    if (!selectedFile) {
      setBanner({ kind: "error", text: "Select a PDF file to upload." });
      return;
    }

    const lowerName = selectedFile.name.toLowerCase();
    if (
      selectedFile.type &&
      selectedFile.type !== "application/pdf" &&
      !lowerName.endsWith(".pdf")
    ) {
      setBanner({ kind: "error", text: "Only PDF resume files (.pdf) are supported." });
      return;
    }

    uploadingRef.current = true;
    setIsUploading(true);

    try {
      const res = await uploadAdminCv(client, selectedFile);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to upload CV PDF."),
        });
        return;
      }

      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setBanner({
        kind: "success",
        text: `Uploaded "${res.data.media.originalFilename}" and assigned it as your active resume.`,
      });
      await loadData();
    } finally {
      uploadingRef.current = false;
      setIsUploading(false);
    }
  };

  const handleSetActiveCv = async (mediaId: string | null) => {
    if (busyAssetId) return;
    setBanner(null);
    setBusyAssetId(mediaId ?? "unassign");

    try {
      const res = await patchAdminProfile(client, { activeCvMediaId: mediaId });
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to update active CV assignment."),
        });
        return;
      }

      setBanner({
        kind: "success",
        text: mediaId
          ? "Updated active CV displayed on /cv."
          : "Removed active CV from public /cv page. The stored file remains archived below.",
      });
      await loadData();
    } finally {
      setBusyAssetId(null);
    }
  };

  const handleDeleteAsset = async (asset: AdminMediaAssetDto) => {
    if (busyAssetId) return;
    setBanner(null);
    setBusyAssetId(asset.id);

    try {
      const res = await deleteAdminMedia(client, asset.id);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to delete CV file."),
        });
        return;
      }

      setConfirmDeleteId(null);
      setBanner({ kind: "success", text: `Deleted archived CV "${asset.originalFilename}".` });
      await loadData();
    } finally {
      setBusyAssetId(null);
    }
  };

  const activeCv = cvAssets.find((asset) => asset.id === activeCvMediaId) ?? null;

  if (loading) {
    return (
      <div className="admin-page">
        <header className="admin-page__header">
          <h1 className="admin-page__title">CV / Resume</h1>
        </header>
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Loading CV / Resume settings…</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="admin-page">
        <header className="admin-page__header">
          <h1 className="admin-page__title">CV / Resume</h1>
        </header>
        <div className="form-banner form-banner--error admin-alert-row" role="alert">
          <p className="form-banner__text">Error: {loadError}</p>
          <button type="button" className="btn-secondary" onClick={() => void loadData()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <h1 className="admin-page__title">CV / Resume</h1>
        <p className="admin-page__subtitle">
          Upload, preview, replace, or unassign the PDF resume published on /cv.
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

      {!profileInitialized && (
        <section className="state-notice state-notice--unavailable" role="status">
          <h2 className="state-notice__title">Initialize your profile first</h2>
          <p className="state-notice__description">
            A portfolio profile record must exist before assigning an active CV.
          </p>
          <div className="action-row">
            <Link href="/admin/profile" className="btn-primary">
              Go to Profile &amp; SEO
            </Link>
          </div>
        </section>
      )}

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-active-cv-heading">
        <h2 id="admin-active-cv-heading" className="admin-sheet__title">
          Active public resume
        </h2>

        {activeCv ? (
          <div className="admin-cv-active">
            <dl className="admin-kv-grid">
              <div className="admin-kv-item">
                <dt>Filename</dt>
                <dd>{activeCv.originalFilename}</dd>
              </div>
              <div className="admin-kv-item">
                <dt>File size</dt>
                <dd>{formatFileSize(activeCv.sizeBytes)}</dd>
              </div>
              <div className="admin-kv-item">
                <dt>Uploaded (UTC)</dt>
                <dd>{formatUtcDateTime(activeCv.createdAt)}</dd>
              </div>
              <div className="admin-kv-item">
                <dt>Public route</dt>
                <dd>
                  <Link href="/cv" className="inline-action-link">
                    View /cv page
                  </Link>
                </dd>
              </div>
            </dl>

            <div className="action-row">
              <a
                href={`/media/${activeCv.id}?download=1`}
                className="btn-primary"
                download={activeCv.originalFilename}
              >
                Download PDF
              </a>
              <a
                href={`/media/${activeCv.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
              >
                Open in browser
              </a>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void handleSetActiveCv(null)}
                disabled={busyAssetId !== null}
              >
                {busyAssetId === "unassign" ? "Removing…" : "Unassign active CV"}
              </button>
            </div>
          </div>
        ) : (
          <p className="admin-sheet__lead">
            No active CV is currently assigned. Visitors on /cv see a restrained empty state until a
            PDF resume is uploaded or activated below.
          </p>
        )}
      </section>

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-upload-cv-heading">
        <h2 id="admin-upload-cv-heading" className="admin-sheet__title">
          Upload new CV (PDF)
        </h2>
        <p className="admin-sheet__lead">
          Uploading a PDF verifies binary magic bytes on the server, stores the file locally, and
          sets it as the active resume immediately.
        </p>

        <form
          className="contact-form"
          onSubmit={handleUploadSubmit}
          noValidate
          aria-busy={isUploading}
        >
          <div className="form-field">
            <label htmlFor="admin-cv-file" className="form-label">
              PDF resume file <span aria-hidden="true">*</span>
            </label>
            <input
              ref={fileInputRef}
              id="admin-cv-file"
              name="file"
              type="file"
              accept="application/pdf,.pdf"
              className="form-input"
              onChange={handleFileChange}
              disabled={!profileInitialized || isUploading}
            />
            <p className="form-hint">PDF documents only. Maximum size enforced by server limits.</p>
          </div>

          <div className="form-actions">
            <button
              type="submit"
              className="btn-primary"
              disabled={!profileInitialized || isUploading || !selectedFile}
            >
              {isUploading ? "Uploading CV…" : "Upload and set active"}
            </button>
          </div>
        </form>
      </section>

      {cvAssets.length > 0 && (
        <section className="surface-sheet admin-sheet" aria-labelledby="admin-cv-history-heading">
          <h2 id="admin-cv-history-heading" className="admin-sheet__title">
            Stored CV files ({cvAssets.length})
          </h2>
          <p className="admin-sheet__lead">
            Active CV files are protected from deletion until unassigned or replaced.
          </p>

          <ul className="admin-section-list">
            {cvAssets.map((asset) => {
              const isActive = asset.id === activeCvMediaId;
              const isConfirming = confirmDeleteId === asset.id;
              const isBusy = busyAssetId === asset.id;

              return (
                <li key={asset.id} className="admin-section-list__item">
                  <div className="admin-section-list__body">
                    <span className="admin-section-list__name">
                      {asset.originalFilename}
                      {isActive ? " (Active)" : ""}
                    </span>
                    <span className="admin-section-list__desc">
                      {formatFileSize(asset.sizeBytes)} · Uploaded{" "}
                      {formatUtcDateTime(asset.createdAt)} UTC
                    </span>
                  </div>

                  <div className="admin-item-actions">
                    <a
                      href={`/media/${asset.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary admin-compact-btn"
                    >
                      Preview
                    </a>

                    {!isActive && (
                      <>
                        <button
                          type="button"
                          className="btn-secondary admin-compact-btn"
                          onClick={() => void handleSetActiveCv(asset.id)}
                          disabled={!profileInitialized || busyAssetId !== null}
                        >
                          {isBusy ? "Activating…" : "Set active"}
                        </button>

                        {isConfirming ? (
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
                            disabled={busyAssetId !== null}
                          >
                            Delete
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
