"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  createProjectSchema,
  updateMediaMetadataSchema,
  updateProjectSchema,
  type AdminMediaAssetDto,
  type AdminProjectDto,
  type ProjectStatus,
  type PublicMediaMetadataDto,
} from "@portfolio/shared";
import {
  associateAdminProjectMedia,
  createAdminProject,
  deleteAdminMedia,
  deleteAdminProject,
  fetchAdminMediaList,
  fetchAdminProjectsSummary,
  formatAdminErrorMessage,
  formatUtcDateTime,
  updateAdminMediaMetadata,
  updateAdminProject,
  uploadAdminMedia,
} from "@/lib/admin-content-api";
import { formatFileSize } from "@/lib/public-api";
import { useAdminAuth } from "./AdminAuthContext";

interface ProjectFormValues {
  title: string;
  slug: string;
  summary: string;
  purpose: string;
  challenges: string;
  implementation: string;
  technologiesText: string;
  repoUrl: string;
  liveUrl: string;
  status: ProjectStatus;
  featured: boolean;
  sortOrder: string;
}

type ProjectFieldErrors = Partial<
  Record<
    | "title"
    | "slug"
    | "summary"
    | "purpose"
    | "challenges"
    | "implementation"
    | "technologies"
    | "repoUrl"
    | "liveUrl"
    | "sortOrder",
    string
  >
>;

const EMPTY_PROJECT_FORM: ProjectFormValues = {
  title: "",
  slug: "",
  summary: "",
  purpose: "",
  challenges: "",
  implementation: "",
  technologiesText: "",
  repoUrl: "",
  liveUrl: "",
  status: "draft",
  featured: false,
  sortOrder: "0",
};

function projectToFormValues(project: AdminProjectDto): ProjectFormValues {
  return {
    title: project.title,
    slug: project.slug,
    summary: project.summary,
    purpose: project.purpose,
    challenges: project.challenges,
    implementation: project.implementation,
    technologiesText: project.technologies.join(", "),
    repoUrl: project.repoUrl ?? "",
    liveUrl: project.liveUrl ?? "",
    status: project.status,
    featured: project.featured,
    sortOrder: String(project.sortOrder),
  };
}

function slugifyTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function parseTechnologies(raw: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const cleaned = part.trim();
    if (cleaned.length > 0 && !seen.has(cleaned)) {
      seen.add(cleaned);
      list.push(cleaned);
    }
  }
  return list;
}

function parseSortOrder(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") return 0;
  const num = Number(trimmed);
  return Number.isInteger(num) ? num : Number.NaN;
}

function mapZodIssuesToProjectErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): ProjectFieldErrors {
  const errors: ProjectFieldErrors = {};
  const knownKeys = new Set<keyof ProjectFieldErrors>([
    "title",
    "slug",
    "summary",
    "purpose",
    "challenges",
    "implementation",
    "technologies",
    "repoUrl",
    "liveUrl",
    "sortOrder",
  ]);
  for (const issue of issues) {
    const first = issue.path[0];
    if (typeof first === "string" && knownKeys.has(first as keyof ProjectFieldErrors)) {
      const key = first as keyof ProjectFieldErrors;
      if (!errors[key]) errors[key] = issue.message;
    }
  }
  return errors;
}

function mapServerFieldErrors(raw: Record<string, string[]> | undefined): ProjectFieldErrors {
  if (!raw) return {};
  const errors: ProjectFieldErrors = {};
  const keys: Array<keyof ProjectFieldErrors> = [
    "title",
    "slug",
    "summary",
    "purpose",
    "challenges",
    "implementation",
    "technologies",
    "repoUrl",
    "liveUrl",
    "sortOrder",
  ];
  for (const key of keys) {
    const msg = raw[key]?.[0];
    if (msg) errors[key] = msg;
  }
  return errors;
}

export function AdminProjectsView() {
  const { client } = useAdminAuth();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [projects, setProjects] = useState<AdminProjectDto[]>([]);
  const [unassignedMedia, setUnassignedMedia] = useState<AdminMediaAssetDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | ProjectStatus>("all");

  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<ProjectFormValues>(EMPTY_PROJECT_FORM);
  const [fieldErrors, setFieldErrors] = useState<ProjectFieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

  // Per-project media controls (active when editing an existing project)
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadAltText, setUploadAltText] = useState("");
  const [uploadCaption, setUploadCaption] = useState("");
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const uploadingMediaRef = useRef(false);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [attachMediaId, setAttachMediaId] = useState("");
  const [busyMediaId, setBusyMediaId] = useState<string | null>(null);
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<string | null>(null);
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [editingMediaAlt, setEditingMediaAlt] = useState("");
  const [editingMediaCaption, setEditingMediaCaption] = useState("");

  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const [projectsRes, mediaRes] = await Promise.all([
      fetchAdminProjectsSummary(client),
      fetchAdminMediaList(client),
    ]);

    if (
      (!projectsRes.ok && projectsRes.error.status === 401) ||
      (!mediaRes.ok && mediaRes.error.status === 401)
    ) {
      setLoading(false);
      return;
    }

    if (!projectsRes.ok) {
      setLoadError(formatAdminErrorMessage(projectsRes.error, "Unable to load projects."));
      setLoading(false);
      return;
    }

    setProjects(projectsRes.data.projects);
    if (mediaRes.ok) {
      setUnassignedMedia(
        mediaRes.data.media.filter((asset) => asset.projectId === null && asset.kind !== "cv"),
      );
    } else {
      setUnassignedMedia([]);
    }
    setLoading(false);
  }, [client]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const editingProject = editingProjectId
    ? (projects.find((p) => p.id === editingProjectId) ?? null)
    : null;

  const startCreateProject = () => {
    setBanner(null);
    setEditingProjectId(null);
    setFormValues({
      ...EMPTY_PROJECT_FORM,
      sortOrder: String(projects.length),
    });
    setFieldErrors({});
    setConfirmDeleteProjectId(null);
    setEditingMediaId(null);
    setConfirmDeleteMediaId(null);
  };

  const startEditProject = (project: AdminProjectDto) => {
    setBanner(null);
    setEditingProjectId(project.id);
    setFormValues(projectToFormValues(project));
    setFieldErrors({});
    setConfirmDeleteProjectId(null);
    setEditingMediaId(null);
    setConfirmDeleteMediaId(null);
    setAttachMediaId("");
  };

  const updateField = <K extends keyof ProjectFormValues>(key: K, value: ProjectFormValues[K]) => {
    setFormValues((prev) => ({ ...prev, [key]: value }));
    const errKey = key === "technologiesText" ? "technologies" : key;
    if (errKey in fieldErrors) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[errKey as keyof ProjectFieldErrors];
        return next;
      });
    }
  };

  const handleProjectSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) return;

    setBanner(null);

    const candidate = {
      title: formValues.title,
      slug: formValues.slug,
      summary: formValues.summary,
      purpose: formValues.purpose,
      challenges: formValues.challenges,
      implementation: formValues.implementation,
      technologies: parseTechnologies(formValues.technologiesText),
      repoUrl: formValues.repoUrl.trim() ? formValues.repoUrl.trim() : null,
      liveUrl: formValues.liveUrl.trim() ? formValues.liveUrl.trim() : null,
      status: formValues.status,
      featured: formValues.featured,
      sortOrder: parseSortOrder(formValues.sortOrder),
    };

    const schema = editingProjectId ? updateProjectSchema : createProjectSchema;
    const parsed = schema.safeParse(candidate);
    if (!parsed.success) {
      setFieldErrors(mapZodIssuesToProjectErrors(parsed.error.issues));
      setBanner({
        kind: "error",
        text: "Please fix the highlighted project fields before saving.",
      });
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setFieldErrors({});

    try {
      const res = editingProjectId
        ? await updateAdminProject(client, editingProjectId, parsed.data)
        : await createAdminProject(client, parsed.data as Parameters<typeof createAdminProject>[1]);

      if (!res.ok) {
        if (res.error.status === 401) return;
        if (res.error.status === 409 && res.error.code === "DUPLICATE_SLUG") {
          setFieldErrors({ slug: res.error.message });
          setBanner({ kind: "error", text: res.error.message });
          return;
        }
        if (res.error.status === 400 && res.error.fieldErrors) {
          setFieldErrors(mapServerFieldErrors(res.error.fieldErrors));
          setBanner({
            kind: "error",
            text: "Please fix the validation errors reported by the server.",
          });
          return;
        }
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to save project."),
        });
        return;
      }

      const saved = res.data.project;
      setEditingProjectId(saved.id);
      setFormValues(projectToFormValues(saved));
      setBanner({
        kind: "success",
        text: editingProjectId
          ? `Saved changes to "${saved.title}".`
          : `Created project "${saved.title}". You can now attach images, short videos, or PDFs below.`,
      });
      await loadData();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleQuickPatch = async (
    project: AdminProjectDto,
    patch: { status?: ProjectStatus; featured?: boolean },
    successText: string,
  ) => {
    if (busyProjectId) return;
    setBanner(null);
    setBusyProjectId(project.id);

    try {
      const res = await updateAdminProject(client, project.id, patch);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to update project."),
        });
        return;
      }

      if (editingProjectId === project.id) {
        setFormValues(projectToFormValues(res.data.project));
      }
      setBanner({ kind: "success", text: successText });
      await loadData();
    } finally {
      setBusyProjectId(null);
    }
  };

  const handleDeleteProject = async (project: AdminProjectDto) => {
    if (busyProjectId) return;
    setBanner(null);
    setBusyProjectId(project.id);

    try {
      const res = await deleteAdminProject(client, project.id);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to delete project."),
        });
        return;
      }

      setConfirmDeleteProjectId(null);
      if (editingProjectId === project.id) {
        setEditingProjectId(null);
        setFormValues(EMPTY_PROJECT_FORM);
      }
      setBanner({ kind: "success", text: `Deleted project "${project.title}".` });
      await loadData();
    } finally {
      setBusyProjectId(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Attached Project Media Operations
  // ---------------------------------------------------------------------------

  const handleProjectMediaUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingProject || uploadingMediaRef.current) return;

    setBanner(null);
    if (!uploadFile) {
      setBanner({ kind: "error", text: "Choose an image, video, or PDF file to upload." });
      return;
    }

    uploadingMediaRef.current = true;
    setIsUploadingMedia(true);

    try {
      const res = await uploadAdminMedia(client, uploadFile, {
        projectId: editingProject.id,
        altText: uploadAltText.trim() || undefined,
        caption: uploadCaption.trim() || undefined,
        sortOrder: editingProject.media.length,
      });

      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to upload media to project."),
        });
        return;
      }

      setUploadFile(null);
      setUploadAltText("");
      setUploadCaption("");
      if (uploadInputRef.current) uploadInputRef.current.value = "";
      setBanner({
        kind: "success",
        text: `Uploaded "${res.data.media.originalFilename}" and attached it to "${editingProject.title}".`,
      });
      await loadData();
    } finally {
      uploadingMediaRef.current = false;
      setIsUploadingMedia(false);
    }
  };

  const handleAttachExistingMedia = async () => {
    if (!editingProject || !attachMediaId || busyMediaId) return;

    setBanner(null);
    setBusyMediaId(attachMediaId);

    try {
      const nextIds = [...editingProject.media.map((m) => m.id), attachMediaId];
      const res = await associateAdminProjectMedia(client, editingProject.id, {
        mediaIds: nextIds,
      });
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to attach media asset."),
        });
        return;
      }

      setAttachMediaId("");
      setBanner({ kind: "success", text: "Attached media asset to project." });
      await loadData();
    } finally {
      setBusyMediaId(null);
    }
  };

  const handleMoveProjectMedia = async (index: number, delta: -1 | 1) => {
    if (!editingProject || busyMediaId) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= editingProject.media.length) return;

    const ids = editingProject.media.map((m) => m.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(targetIndex, 0, moved);

    setBanner(null);
    setBusyMediaId(moved);

    try {
      const res = await associateAdminProjectMedia(client, editingProject.id, { mediaIds: ids });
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
      setBusyMediaId(null);
    }
  };

  const handleDetachProjectMedia = async (mediaItem: PublicMediaMetadataDto) => {
    if (!editingProject || busyMediaId) return;
    setBanner(null);
    setBusyMediaId(mediaItem.id);

    try {
      const nextIds = editingProject.media
        .filter((item) => item.id !== mediaItem.id)
        .map((item) => item.id);
      const res = await associateAdminProjectMedia(client, editingProject.id, {
        mediaIds: nextIds,
      });
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to detach media asset."),
        });
        return;
      }

      setBanner({
        kind: "success",
        text: `Detached "${mediaItem.originalFilename}" from project (file remains in Media Manager).`,
      });
      await loadData();
    } finally {
      setBusyMediaId(null);
    }
  };

  const handleSaveMediaAltCaption = async (mediaId: string) => {
    if (busyMediaId) return;
    const parsed = updateMediaMetadataSchema.safeParse({
      altText: editingMediaAlt,
      caption: editingMediaCaption,
    });
    if (!parsed.success) {
      setBanner({
        kind: "error",
        text: parsed.error.issues[0]?.message ?? "Invalid alt text or caption.",
      });
      return;
    }

    setBanner(null);
    setBusyMediaId(mediaId);
    try {
      const res = await updateAdminMediaMetadata(client, mediaId, parsed.data);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to update media metadata."),
        });
        return;
      }

      setEditingMediaId(null);
      setBanner({ kind: "success", text: "Updated media alt text and caption." });
      await loadData();
    } finally {
      setBusyMediaId(null);
    }
  };

  const handleDeleteProjectMedia = async (mediaItem: PublicMediaMetadataDto) => {
    if (busyMediaId) return;
    setBanner(null);
    setBusyMediaId(mediaItem.id);

    try {
      const res = await deleteAdminMedia(client, mediaItem.id);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to delete media asset."),
        });
        return;
      }

      setConfirmDeleteMediaId(null);
      setBanner({ kind: "success", text: `Deleted "${mediaItem.originalFilename}".` });
      await loadData();
    } finally {
      setBusyMediaId(null);
    }
  };

  const visibleProjects =
    statusFilter === "all" ? projects : projects.filter((p) => p.status === statusFilter);
  const publishedCount = projects.filter((p) => p.status === "published").length;
  const draftCount = projects.length - publishedCount;

  return (
    <div className="admin-page">
      <header className="admin-page__header admin-page__header--row">
        <div className="admin-page__header-copy">
          <h1 className="admin-page__title">Projects</h1>
          <p className="admin-page__subtitle">
            Create, edit, publish, feature, and manage media for your portfolio projects.
          </p>
        </div>

        <button type="button" className="btn-primary" onClick={startCreateProject}>
          New project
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

      {loading && (
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Loading projects…</p>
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
        <>
          <section
            className="surface-sheet admin-sheet"
            aria-labelledby="admin-projects-list-heading"
          >
            <div className="admin-list-toolbar">
              <h2 id="admin-projects-list-heading" className="admin-sheet__title">
                All projects ({projects.length})
              </h2>

              <div
                className="admin-filter-group"
                role="group"
                aria-label="Filter projects by status"
              >
                <button
                  type="button"
                  className="admin-filter-btn"
                  aria-pressed={statusFilter === "all"}
                  onClick={() => setStatusFilter("all")}
                >
                  All ({projects.length})
                </button>
                <button
                  type="button"
                  className="admin-filter-btn"
                  aria-pressed={statusFilter === "published"}
                  onClick={() => setStatusFilter("published")}
                >
                  Published ({publishedCount})
                </button>
                <button
                  type="button"
                  className="admin-filter-btn"
                  aria-pressed={statusFilter === "draft"}
                  onClick={() => setStatusFilter("draft")}
                >
                  Draft ({draftCount})
                </button>
              </div>
            </div>

            {visibleProjects.length === 0 ? (
              <p className="admin-sheet__lead">
                {projects.length === 0
                  ? "No projects created yet. Use the form below to create your first draft or published project."
                  : "No projects match the selected status filter."}
              </p>
            ) : (
              <ul className="admin-section-list">
                {visibleProjects.map((project) => {
                  const isBusy = busyProjectId === project.id;
                  const isConfirming = confirmDeleteProjectId === project.id;
                  const isSelected = editingProjectId === project.id;

                  return (
                    <li
                      key={project.id}
                      className={`admin-section-list__item${isSelected ? " admin-section-list__item--active" : ""}`}
                    >
                      <div className="admin-section-list__body">
                        <div className="admin-project-row-title">
                          <span className="admin-section-list__name">{project.title}</span>
                          <span
                            className={`admin-status-badge admin-status-badge--${project.status}`}
                          >
                            {project.status === "published" ? "Published" : "Draft"}
                          </span>
                          {project.featured && (
                            <span className="admin-status-badge admin-status-badge--featured">
                              Featured
                            </span>
                          )}
                        </div>
                        <span className="admin-section-list__desc">
                          /{project.slug} · Order {project.sortOrder} · {project.media.length}{" "}
                          {project.media.length === 1 ? "media file" : "media files"}
                          {project.technologies.length > 0
                            ? ` · ${project.technologies.slice(0, 4).join(", ")}`
                            : ""}
                        </span>
                      </div>

                      <div className="admin-item-actions">
                        {project.status === "published" && (
                          <Link
                            href={`/projects/${project.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-secondary admin-compact-btn"
                          >
                            View
                          </Link>
                        )}
                        <button
                          type="button"
                          className="btn-secondary admin-compact-btn"
                          onClick={() => startEditProject(project)}
                          disabled={isBusy}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn-secondary admin-compact-btn"
                          onClick={() =>
                            void handleQuickPatch(
                              project,
                              { status: project.status === "published" ? "draft" : "published" },
                              project.status === "published"
                                ? `Moved "${project.title}" to draft.`
                                : `Published "${project.title}".`,
                            )
                          }
                          disabled={busyProjectId !== null}
                        >
                          {project.status === "published" ? "Unpublish" : "Publish"}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary admin-compact-btn"
                          onClick={() =>
                            void handleQuickPatch(
                              project,
                              { featured: !project.featured },
                              project.featured
                                ? `Removed "${project.title}" from featured projects.`
                                : `Marked "${project.title}" as featured.`,
                            )
                          }
                          disabled={busyProjectId !== null}
                        >
                          {project.featured ? "Unfeature" : "Feature"}
                        </button>

                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              className="btn-danger admin-compact-btn"
                              onClick={() => void handleDeleteProject(project)}
                              disabled={isBusy}
                            >
                              {isBusy ? "Deleting…" : "Confirm delete"}
                            </button>
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => setConfirmDeleteProjectId(null)}
                              disabled={isBusy}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary admin-compact-btn"
                            onClick={() => setConfirmDeleteProjectId(project.id)}
                            disabled={busyProjectId !== null}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section
            className="surface-sheet admin-sheet"
            aria-labelledby="admin-project-editor-heading"
          >
            <div className="admin-sheet__header">
              <h2 id="admin-project-editor-heading" className="admin-sheet__title">
                {editingProject ? `Edit project: ${editingProject.title}` : "Create new project"}
              </h2>
              <p className="admin-sheet__lead">
                {editingProject
                  ? `Last updated ${formatUtcDateTime(editingProject.updatedAt)} UTC.`
                  : "Draft projects stay hidden from public visitors until published."}
              </p>
            </div>

            <form
              className="contact-form"
              onSubmit={handleProjectSubmit}
              noValidate
              aria-busy={isSaving}
            >
              <div className="admin-form-grid">
                <div className="form-field">
                  <label htmlFor="project-title" className="form-label">
                    Title <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="project-title"
                    name="title"
                    type="text"
                    required
                    maxLength={180}
                    className="form-input"
                    value={formValues.title}
                    onChange={(e) => updateField("title", e.target.value)}
                    aria-invalid={fieldErrors.title ? "true" : "false"}
                    aria-describedby={fieldErrors.title ? "project-title-error" : undefined}
                    disabled={isSaving}
                  />
                  {fieldErrors.title && (
                    <p id="project-title-error" className="form-error" role="alert">
                      Error: {fieldErrors.title}
                    </p>
                  )}
                </div>

                <div className="form-field">
                  <div className="admin-label-row">
                    <label htmlFor="project-slug" className="form-label">
                      URL slug <span aria-hidden="true">*</span>
                    </label>
                    <button
                      type="button"
                      className="admin-inline-btn"
                      onClick={() => updateField("slug", slugifyTitle(formValues.title))}
                      disabled={isSaving || !formValues.title.trim()}
                    >
                      Generate from title
                    </button>
                  </div>
                  <input
                    id="project-slug"
                    name="slug"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="edge-portfolio-runtime"
                    className="form-input"
                    value={formValues.slug}
                    onChange={(e) => updateField("slug", e.target.value)}
                    aria-invalid={fieldErrors.slug ? "true" : "false"}
                    aria-describedby={
                      fieldErrors.slug
                        ? "project-slug-hint project-slug-error"
                        : "project-slug-hint"
                    }
                    disabled={isSaving}
                  />
                  <p id="project-slug-hint" className="form-hint">
                    Lowercase letters, numbers, and single hyphens (e.g., my-api-service).
                  </p>
                  {fieldErrors.slug && (
                    <p id="project-slug-error" className="form-error" role="alert">
                      Error: {fieldErrors.slug}
                    </p>
                  )}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="project-summary" className="form-label">
                  Summary <span aria-hidden="true">*</span>
                </label>
                <textarea
                  id="project-summary"
                  name="summary"
                  required
                  rows={3}
                  maxLength={1000}
                  className="form-textarea admin-textarea--compact"
                  value={formValues.summary}
                  onChange={(e) => updateField("summary", e.target.value)}
                  aria-invalid={fieldErrors.summary ? "true" : "false"}
                  aria-describedby={fieldErrors.summary ? "project-summary-error" : undefined}
                  disabled={isSaving}
                />
                {fieldErrors.summary && (
                  <p id="project-summary-error" className="form-error" role="alert">
                    Error: {fieldErrors.summary}
                  </p>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="project-technologies" className="form-label">
                  Technologies
                </label>
                <input
                  id="project-technologies"
                  name="technologies"
                  type="text"
                  placeholder="Next.js, TypeScript, Express 5, PostgreSQL"
                  className="form-input"
                  value={formValues.technologiesText}
                  onChange={(e) => updateField("technologiesText", e.target.value)}
                  aria-invalid={fieldErrors.technologies ? "true" : "false"}
                  aria-describedby={
                    fieldErrors.technologies
                      ? "project-tech-hint project-tech-error"
                      : "project-tech-hint"
                  }
                  disabled={isSaving}
                />
                <p id="project-tech-hint" className="form-hint">
                  Comma-separated list (up to 30 unique technologies). Used for filtering on
                  /projects.
                </p>
                {fieldErrors.technologies && (
                  <p id="project-tech-error" className="form-error" role="alert">
                    Error: {fieldErrors.technologies}
                  </p>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="project-purpose" className="form-label">
                  Purpose
                </label>
                <textarea
                  id="project-purpose"
                  name="purpose"
                  rows={3}
                  maxLength={10000}
                  className="form-textarea admin-textarea--compact"
                  value={formValues.purpose}
                  onChange={(e) => updateField("purpose", e.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="form-field">
                <label htmlFor="project-challenges" className="form-label">
                  Engineering challenges
                </label>
                <textarea
                  id="project-challenges"
                  name="challenges"
                  rows={3}
                  maxLength={10000}
                  className="form-textarea admin-textarea--compact"
                  value={formValues.challenges}
                  onChange={(e) => updateField("challenges", e.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="form-field">
                <label htmlFor="project-implementation" className="form-label">
                  Implementation details
                </label>
                <textarea
                  id="project-implementation"
                  name="implementation"
                  rows={4}
                  maxLength={20000}
                  className="form-textarea"
                  value={formValues.implementation}
                  onChange={(e) => updateField("implementation", e.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="admin-form-grid">
                <div className="form-field">
                  <label htmlFor="project-repo-url" className="form-label">
                    Repository URL
                  </label>
                  <input
                    id="project-repo-url"
                    name="repoUrl"
                    type="url"
                    maxLength={512}
                    placeholder="https://github.com/owner/repo"
                    className="form-input"
                    value={formValues.repoUrl}
                    onChange={(e) => updateField("repoUrl", e.target.value)}
                    aria-invalid={fieldErrors.repoUrl ? "true" : "false"}
                    aria-describedby={fieldErrors.repoUrl ? "project-repo-error" : undefined}
                    disabled={isSaving}
                  />
                  {fieldErrors.repoUrl && (
                    <p id="project-repo-error" className="form-error" role="alert">
                      Error: {fieldErrors.repoUrl}
                    </p>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="project-live-url" className="form-label">
                    Live demo URL
                  </label>
                  <input
                    id="project-live-url"
                    name="liveUrl"
                    type="url"
                    maxLength={512}
                    placeholder="https://demo.example.dev"
                    className="form-input"
                    value={formValues.liveUrl}
                    onChange={(e) => updateField("liveUrl", e.target.value)}
                    aria-invalid={fieldErrors.liveUrl ? "true" : "false"}
                    aria-describedby={fieldErrors.liveUrl ? "project-live-error" : undefined}
                    disabled={isSaving}
                  />
                  {fieldErrors.liveUrl && (
                    <p id="project-live-error" className="form-error" role="alert">
                      Error: {fieldErrors.liveUrl}
                    </p>
                  )}
                </div>
              </div>

              <div className="admin-form-grid admin-form-grid--three">
                <div className="form-field">
                  <label htmlFor="project-status" className="form-label">
                    Visibility status
                  </label>
                  <select
                    id="project-status"
                    name="status"
                    className="form-input"
                    value={formValues.status}
                    onChange={(e) => updateField("status", e.target.value as ProjectStatus)}
                    disabled={isSaving}
                  >
                    <option value="draft">Draft (hidden from public)</option>
                    <option value="published">Published (visible on /projects)</option>
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="project-sort-order" className="form-label">
                    Sort order
                  </label>
                  <input
                    id="project-sort-order"
                    name="sortOrder"
                    type="number"
                    min={0}
                    max={10000}
                    className="form-input"
                    value={formValues.sortOrder}
                    onChange={(e) => updateField("sortOrder", e.target.value)}
                    aria-invalid={fieldErrors.sortOrder ? "true" : "false"}
                    disabled={isSaving}
                  />
                  {fieldErrors.sortOrder && (
                    <p className="form-error" role="alert">
                      Error: {fieldErrors.sortOrder}
                    </p>
                  )}
                </div>

                <div className="form-field admin-checkbox-field">
                  <label className="admin-checkbox-label">
                    <input
                      type="checkbox"
                      checked={formValues.featured}
                      onChange={(e) => updateField("featured", e.target.checked)}
                      disabled={isSaving}
                    />
                    <span>Feature on Home page</span>
                  </label>
                </div>
              </div>

              <div className="form-actions">
                <button type="submit" className="btn-primary" disabled={isSaving}>
                  {isSaving
                    ? "Saving project…"
                    : editingProject
                      ? "Save project changes"
                      : "Create project"}
                </button>
                {editingProject && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={startCreateProject}
                    disabled={isSaving}
                  >
                    New project
                  </button>
                )}
              </div>
            </form>
          </section>

          {editingProject && (
            <section
              className="surface-sheet admin-sheet"
              aria-labelledby="admin-project-media-heading"
            >
              <div className="admin-sheet__header">
                <h2 id="admin-project-media-heading" className="admin-sheet__title">
                  Project media ({editingProject.media.length})
                </h2>
                <p className="admin-sheet__lead">
                  Upload screenshots (JPG/PNG/WebP), short demo videos (MP4/WebM), or PDF documents
                  directly to &ldquo;{editingProject.title}&rdquo;, edit alt text, and control
                  display order.
                </p>
              </div>

              <form
                className="admin-inline-upload"
                onSubmit={handleProjectMediaUpload}
                noValidate
                aria-busy={isUploadingMedia}
              >
                <div className="admin-form-grid">
                  <div className="form-field">
                    <label htmlFor="project-media-file" className="form-label">
                      Upload media file
                    </label>
                    <input
                      ref={uploadInputRef}
                      id="project-media-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.pdf"
                      className="form-input"
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setUploadFile(e.target.files?.[0] ?? null)
                      }
                      disabled={isUploadingMedia}
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="project-media-alt" className="form-label">
                      Alt text
                    </label>
                    <input
                      id="project-media-alt"
                      type="text"
                      maxLength={300}
                      placeholder="Describe screenshot for accessibility"
                      className="form-input"
                      value={uploadAltText}
                      onChange={(e) => setUploadAltText(e.target.value)}
                      disabled={isUploadingMedia}
                    />
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="project-media-caption" className="form-label">
                    Caption
                  </label>
                  <input
                    id="project-media-caption"
                    type="text"
                    maxLength={500}
                    placeholder="Optional caption shown beneath media"
                    className="form-input"
                    value={uploadCaption}
                    onChange={(e) => setUploadCaption(e.target.value)}
                    disabled={isUploadingMedia}
                  />
                </div>

                <div className="form-actions">
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={isUploadingMedia || !uploadFile}
                  >
                    {isUploadingMedia ? "Uploading media…" : "Upload to project"}
                  </button>
                </div>
              </form>

              {unassignedMedia.length > 0 && (
                <div className="admin-attach-row">
                  <div className="form-field admin-attach-row__select">
                    <label htmlFor="project-attach-existing" className="form-label">
                      Attach unassigned library asset
                    </label>
                    <select
                      id="project-attach-existing"
                      className="form-input"
                      value={attachMediaId}
                      onChange={(e) => setAttachMediaId(e.target.value)}
                      disabled={busyMediaId !== null}
                    >
                      <option value="">Select an unassigned media file…</option>
                      {unassignedMedia.map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.originalFilename} ({asset.kind}, {formatFileSize(asset.sizeBytes)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleAttachExistingMedia()}
                    disabled={!attachMediaId || busyMediaId !== null}
                  >
                    Attach asset
                  </button>
                </div>
              )}

              {editingProject.media.length === 0 ? (
                <p className="admin-sheet__lead">
                  No media attached to this project yet. Upload a screenshot, short demo video, or
                  PDF above.
                </p>
              ) : (
                <ul className="admin-media-list">
                  {editingProject.media.map((item, idx) => {
                    const isEditingMeta = editingMediaId === item.id;
                    const isConfirmingDel = confirmDeleteMediaId === item.id;
                    const isBusy = busyMediaId === item.id;

                    return (
                      <li key={item.id} className="admin-media-row">
                        <div className="admin-media-row__preview">
                          {item.kind === "image" ? (
                            <img
                              src={`/media/${item.id}`}
                              alt={item.altText || item.originalFilename}
                              className="admin-media-thumb"
                              loading="lazy"
                            />
                          ) : item.kind === "video" ? (
                            <video
                              controls
                              preload="metadata"
                              src={`/media/${item.id}`}
                              className="admin-media-thumb"
                            />
                          ) : (
                            <div className="admin-media-doc-preview">
                              <span>PDF</span>
                            </div>
                          )}
                        </div>

                        <div className="admin-media-row__details">
                          <span className="admin-section-list__name">{item.originalFilename}</span>
                          <span className="admin-section-list__desc">
                            {item.kind} · {item.mimeType} · {formatFileSize(item.sizeBytes)} · Order{" "}
                            {idx}
                          </span>

                          {isEditingMeta ? (
                            <div className="admin-media-meta-form">
                              <input
                                type="text"
                                aria-label={`Alt text for ${item.originalFilename}`}
                                maxLength={300}
                                placeholder="Alt text"
                                className="form-input"
                                value={editingMediaAlt}
                                onChange={(e) => setEditingMediaAlt(e.target.value)}
                                disabled={isBusy}
                              />
                              <input
                                type="text"
                                aria-label={`Caption for ${item.originalFilename}`}
                                maxLength={500}
                                placeholder="Caption"
                                className="form-input"
                                value={editingMediaCaption}
                                onChange={(e) => setEditingMediaCaption(e.target.value)}
                                disabled={isBusy}
                              />
                              <div className="admin-item-actions">
                                <button
                                  type="button"
                                  className="btn-primary admin-compact-btn"
                                  onClick={() => void handleSaveMediaAltCaption(item.id)}
                                  disabled={isBusy}
                                >
                                  {isBusy ? "Saving…" : "Save metadata"}
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary admin-compact-btn"
                                  onClick={() => setEditingMediaId(null)}
                                  disabled={isBusy}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <span className="admin-section-list__desc">
                              Alt: {item.altText || "—"}
                              {item.caption ? ` · Caption: ${item.caption}` : ""}
                            </span>
                          )}

                          <div className="admin-item-actions">
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => void handleMoveProjectMedia(idx, -1)}
                              disabled={idx === 0 || busyMediaId !== null}
                              aria-label={`Move ${item.originalFilename} up`}
                            >
                              Up
                            </button>
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => void handleMoveProjectMedia(idx, 1)}
                              disabled={
                                idx === editingProject.media.length - 1 || busyMediaId !== null
                              }
                              aria-label={`Move ${item.originalFilename} down`}
                            >
                              Down
                            </button>
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => {
                                setEditingMediaId(item.id);
                                setEditingMediaAlt(item.altText);
                                setEditingMediaCaption(item.caption);
                                setConfirmDeleteMediaId(null);
                              }}
                              disabled={busyMediaId !== null}
                            >
                              Edit alt
                            </button>
                            <a
                              href={`/media/${item.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary admin-compact-btn"
                            >
                              Preview
                            </a>
                            <button
                              type="button"
                              className="btn-secondary admin-compact-btn"
                              onClick={() => void handleDetachProjectMedia(item)}
                              disabled={busyMediaId !== null}
                            >
                              Detach
                            </button>

                            {isConfirmingDel ? (
                              <>
                                <button
                                  type="button"
                                  className="btn-danger admin-compact-btn"
                                  onClick={() => void handleDeleteProjectMedia(item)}
                                  disabled={isBusy}
                                >
                                  {isBusy ? "Deleting…" : "Confirm delete"}
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary admin-compact-btn"
                                  onClick={() => setConfirmDeleteMediaId(null)}
                                  disabled={isBusy}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn-secondary admin-compact-btn"
                                onClick={() => setConfirmDeleteMediaId(item.id)}
                                disabled={busyMediaId !== null}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
