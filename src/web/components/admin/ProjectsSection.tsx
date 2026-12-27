import { useState, type SyntheticEvent } from "react";
import { AdminApiClient, formatBytes, toSlug } from "./api-client.js";
import styles from "./AdminCms.module.css";
import type {
  CmsPermission,
  ProjectCategoryDto,
  ProjectDto,
  PublicationStatus,
  SkillDto,
} from "./types.js";

interface ProjectsSectionProps {
  api: AdminApiClient;
  permissions: ReadonlySet<CmsPermission>;
  projects: ProjectDto[];
  categories: ProjectCategoryDto[];
  skills: SkillDto[];
  onRefresh: () => Promise<void>;
  onNotify: (kind: "success" | "error", text: string) => void;
  onPreviewMedia: (url: string, title: string, kind: "image" | "video" | "pdf") => Promise<void>;
}

interface ProjectFormState {
  title: string;
  slug: string;
  summary: string;
  description: string;
  categoryId: string;
  skillIds: string[];
  githubUrl: string;
  liveDemoUrl: string;
  seoTitle: string;
  seoDescription: string;
  featured: boolean;
  sortOrder: string;
}

const EMPTY_FORM: ProjectFormState = {
  title: "",
  slug: "",
  summary: "",
  description: "",
  categoryId: "",
  skillIds: [],
  githubUrl: "",
  liveDemoUrl: "",
  seoTitle: "",
  seoDescription: "",
  featured: false,
  sortOrder: "0",
};

function projectToForm(project: ProjectDto): ProjectFormState {
  return {
    title: project.title,
    slug: project.slug,
    summary: project.summary,
    description: project.description,
    categoryId: project.categoryId ?? "",
    skillIds: project.skills.map((s) => s.id),
    githubUrl: project.githubUrl ?? "",
    liveDemoUrl: project.liveDemoUrl ?? "",
    seoTitle: project.seoTitle ?? "",
    seoDescription: project.seoDescription ?? "",
    featured: project.featured,
    sortOrder: String(project.sortOrder),
  };
}

export function ProjectsSection({
  api,
  permissions,
  projects,
  categories,
  skills,
  onRefresh,
  onNotify,
  onPreviewMedia,
}: ProjectsSectionProps) {
  const canWrite = permissions.has("cms:write");
  const canPublish = permissions.has("cms:publish");
  const canDelete = permissions.has("cms:delete");
  const canMediaWrite = permissions.has("media:write");
  const canMediaDelete = permissions.has("media:delete");

  const [filter, setFilter] = useState<"all" | PublicationStatus>("all");
  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id ?? null);
  const [creatingNew, setCreatingNew] = useState(projects.length === 0);
  const [form, setForm] = useState<ProjectFormState>(
    projects[0] ? projectToForm(projects[0]) : EMPTY_FORM
  );
  const [busy, setBusy] = useState(false);

  // Media upload local state
  const [assetKind, setAssetKind] = useState<"image" | "video">("image");
  const [assetTitle, setAssetTitle] = useState("");
  const [assetAlt, setAssetAlt] = useState("");
  const [assetIsCover, setAssetIsCover] = useState(false);
  const [assetFile, setAssetFile] = useState<File | null>(null);

  const [presTitle, setPresTitle] = useState("");
  const [presAllowDownload, setPresAllowDownload] = useState(false);
  const [presFile, setPresFile] = useState<File | null>(null);

  const filteredProjects = projects.filter((p) =>
    filter === "all" ? true : p.publicationStatus === filter
  );
  const selectedProject = creatingNew
    ? null
    : (projects.find((p) => p.id === selectedId) ?? null);

  const selectProject = (project: ProjectDto) => {
    setCreatingNew(false);
    setSelectedId(project.id);
    setForm(projectToForm(project));
  };

  const startNewProject = () => {
    setCreatingNew(true);
    setSelectedId(null);
    setForm(EMPTY_FORM);
  };

  const toggleSkill = (skillId: string) => {
    setForm((prev) => ({
      ...prev,
      skillIds: prev.skillIds.includes(skillId)
        ? prev.skillIds.filter((id) => id !== skillId)
        : [...prev.skillIds, skillId],
    }));
  };

  const handleSave = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true);
    try {
      const payload = {
        title: form.title,
        slug: form.slug || toSlug(form.title),
        summary: form.summary,
        description: form.description,
        categoryId: form.categoryId || null,
        skillIds: form.skillIds,
        githubUrl: form.githubUrl || null,
        liveDemoUrl: form.liveDemoUrl || null,
        seoTitle: form.seoTitle || null,
        seoDescription: form.seoDescription || null,
        featured: form.featured,
        sortOrder: Number.parseInt(form.sortOrder, 10) || 0,
      };

      if (creatingNew) {
        const created = await api.requestJson<{ project: ProjectDto }>("/api/admin/projects", {
          method: "POST",
          body: payload,
        });
        await onRefresh();
        selectProject(created.project);
        onNotify("success", `Created draft project "${created.project.title}".`);
      } else if (selectedProject) {
        const updated = await api.requestJson<{ project: ProjectDto }>(
          `/api/admin/projects/${selectedProject.id}`,
          { method: "PATCH", body: payload }
        );
        await onRefresh();
        selectProject(updated.project);
        onNotify("success", `Saved changes to "${updated.project.title}".`);
      }
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to save project.");
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePublish = async () => {
    if (!selectedProject || !canPublish) return;
    setBusy(true);
    const action = selectedProject.publicationStatus === "published" ? "unpublish" : "publish";
    try {
      const res = await api.requestJson<{ project: ProjectDto }>(
        `/api/admin/projects/${selectedProject.id}/${action}`,
        { method: "POST" }
      );
      await onRefresh();
      selectProject(res.project);
      onNotify(
        "success",
        action === "publish"
          ? `Published "${res.project.title}".`
          : `Moved "${res.project.title}" back to draft.`
      );
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Publication update failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!selectedProject || !canDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/projects/${selectedProject.id}`, { method: "DELETE" });
      await onRefresh();
      startNewProject();
      onNotify("success", `Deleted "${selectedProject.title}" and cleaned up attached media.`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete project.");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadAsset = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedProject || !assetFile || !canMediaWrite) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("projectId", selectedProject.id);
      fd.append("kind", assetKind);
      if (assetTitle.trim()) fd.append("title", assetTitle.trim());
      if (assetAlt.trim()) fd.append("altText", assetAlt.trim());
      fd.append("isCover", assetIsCover ? "true" : "false");
      fd.append("file", assetFile);

      await api.uploadFormData("/api/admin/media/project-assets", "POST", fd);
      setAssetTitle("");
      setAssetAlt("");
      setAssetIsCover(false);
      setAssetFile(null);
      await onRefresh();
      onNotify("success", "Uploaded project asset.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Asset upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    if (!canMediaDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/media/project-assets/${assetId}`, { method: "DELETE" });
      await onRefresh();
      onNotify("success", "Removed project asset.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete asset.");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadPresentation = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedProject || !presFile || !canMediaWrite) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("projectId", selectedProject.id);
      fd.append("title", presTitle.trim() || "Project presentation");
      fd.append("allowDownload", presAllowDownload ? "true" : "false");
      fd.append("file", presFile);

      await api.uploadFormData("/api/admin/media/project-presentations", "POST", fd);
      setPresTitle("");
      setPresAllowDownload(false);
      setPresFile(null);
      await onRefresh();
      onNotify("success", "Uploaded PDF presentation.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Presentation upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePresentationDownload = async (presId: string, nextAllow: boolean) => {
    if (!canMediaWrite) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/media/project-presentations/${presId}`, {
        method: "PATCH",
        body: { allowDownload: nextAllow },
      });
      await onRefresh();
      onNotify(
        "success",
        nextAllow ? "Enabled PDF download for presentation." : "Set presentation to view-only."
      );
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to update download policy.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePresentation = async (presId: string) => {
    if (!canMediaDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/media/project-presentations/${presId}`, {
        method: "DELETE",
      });
      await onRefresh();
      onNotify("success", "Removed PDF presentation.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete presentation.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="projects-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h1 id="projects-heading" className={styles.sectionTitle}>
            Projects
          </h1>
          <p className={styles.sectionHint}>
            Manage portfolio projects, publication status, media assets, and PDF presentations.
          </p>
        </div>
        {canWrite && (
          <button type="button" className={styles.btnPrimary} onClick={startNewProject}>
            New project
          </button>
        )}
      </div>

      <div className={styles.splitGrid}>
        <div className={styles.panel}>
          <div className={styles.listToolbar}>
            <div className={styles.segmented} role="tablist" aria-label="Filter projects by status">
              {(["all", "published", "draft"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={filter === status}
                  className={`${styles.segmentedItem} ${
                    filter === status ? styles.segmentedItemActive : ""
                  }`}
                  onClick={() => setFilter(status)}
                >
                  {status === "all" ? "All" : status === "published" ? "Published" : "Draft"}
                </button>
              ))}
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <p className={styles.emptyText}>No projects match the selected filter.</p>
          ) : (
            <ul className={styles.recordList}>
              {filteredProjects.map((project) => (
                <li
                  key={project.id}
                  className={`${styles.recordRow} ${styles.recordRowInteractive} ${
                    !creatingNew && selectedId === project.id ? styles.recordRowSelected : ""
                  }`}
                  onClick={() => selectProject(project)}
                >
                  <div className={styles.recordPrimary}>
                    <span className={styles.recordTitle}>{project.title}</span>
                    <span className={styles.recordSub}>
                      /{project.slug} · {project.assets.length} assets ·{" "}
                      {project.presentations.length} PDFs
                    </span>
                  </div>
                  <span
                    className={`${styles.statusText} ${
                      project.publicationStatus === "published"
                        ? styles.statusPublished
                        : styles.statusDraft
                    }`}
                  >
                    {project.publicationStatus === "published" ? "Published" : "Draft"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={styles.panel}>
          <h2 className={styles.subHeading}>
            {creatingNew ? "Create draft project" : `Edit "${selectedProject?.title ?? ""}"`}
          </h2>

          <form className={styles.form} onSubmit={handleSave}>
            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Title</span>
                <input
                  className={styles.input}
                  required
                  disabled={!canWrite || busy}
                  value={form.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      title: nextTitle,
                      slug: creatingNew && !prev.slug ? toSlug(nextTitle) : prev.slug,
                    }));
                  }}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>URL slug</span>
                <input
                  className={styles.input}
                  required
                  disabled={!canWrite || busy}
                  placeholder="orbital-engine"
                  value={form.slug}
                  onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                />
              </label>
            </div>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Project category</span>
                <select
                  className={styles.select}
                  disabled={!canWrite || busy}
                  value={form.categoryId}
                  onChange={(e) => setForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                >
                  <option value="">None</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Sort order</span>
                <input
                  type="number"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={form.sortOrder}
                  onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
                />
              </label>
            </div>

            <label className={styles.field}>
              <span className={styles.label}>Summary</span>
              <textarea
                className={styles.textarea}
                required
                disabled={!canWrite || busy}
                rows={2}
                value={form.summary}
                onChange={(e) => setForm((prev) => ({ ...prev, summary: e.target.value }))}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Description</span>
              <textarea
                className={styles.textarea}
                required
                disabled={!canWrite || busy}
                rows={5}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              />
            </label>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>GitHub repository URL</span>
                <input
                  type="url"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  placeholder="https://github.com/..."
                  value={form.githubUrl}
                  onChange={(e) => setForm((prev) => ({ ...prev, githubUrl: e.target.value }))}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Live demo URL</span>
                <input
                  type="url"
                  className={styles.input}
                  disabled={!canWrite || busy}
                  placeholder="https://..."
                  value={form.liveDemoUrl}
                  onChange={(e) => setForm((prev) => ({ ...prev, liveDemoUrl: e.target.value }))}
                />
              </label>
            </div>

            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>SEO title override</span>
                <input
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={form.seoTitle}
                  onChange={(e) => setForm((prev) => ({ ...prev, seoTitle: e.target.value }))}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>SEO description override</span>
                <input
                  className={styles.input}
                  disabled={!canWrite || busy}
                  value={form.seoDescription}
                  onChange={(e) => setForm((prev) => ({ ...prev, seoDescription: e.target.value }))}
                />
              </label>
            </div>

            {skills.length > 0 && (
              <fieldset className={styles.field} style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className={styles.label} style={{ marginBottom: "0.375rem" }}>
                  Linked skills
                </legend>
                <div className={styles.checkboxRow}>
                  {skills.map((skill) => (
                    <label key={skill.id} className={styles.checkboxLabel}>
                      <input
                        type="checkbox"
                        disabled={!canWrite || busy}
                        checked={form.skillIds.includes(skill.id)}
                        onChange={() => toggleSkill(skill.id)}
                      />
                      <span>{skill.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                disabled={!canWrite || busy}
                checked={form.featured}
                onChange={(e) => setForm((prev) => ({ ...prev, featured: e.target.checked }))}
              />
              <span>Feature on home page</span>
            </label>

            <div className={styles.actionRow}>
              {canWrite && (
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  {creatingNew ? "Create draft" : "Save changes"}
                </button>
              )}
              {selectedProject && canPublish && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={busy}
                  onClick={handleTogglePublish}
                >
                  {selectedProject.publicationStatus === "published" ? "Unpublish" : "Publish"}
                </button>
              )}
              {selectedProject && canDelete && (
                <button
                  type="button"
                  className={styles.btnDanger}
                  disabled={busy}
                  onClick={handleDeleteProject}
                >
                  Delete project
                </button>
              )}
            </div>
          </form>

          {selectedProject && (
            <>
              <div className={styles.dividerSection}>
                <h3 className={styles.subHeading}>Project assets (view-only images & videos)</h3>
                {selectedProject.assets.length === 0 ? (
                  <p className={styles.emptyText}>No assets attached yet.</p>
                ) : (
                  <ul className={styles.recordList}>
                    {selectedProject.assets.map((asset) => (
                      <li key={asset.id} className={styles.recordRow}>
                        <div className={styles.recordPrimary}>
                          <span className={styles.recordTitle}>
                            {asset.title || asset.originalFilename}
                            {asset.isCover ? " (Cover)" : ""}
                          </span>
                          <span className={styles.recordSub}>
                            {asset.kind} · {asset.mimeType} · {formatBytes(asset.sizeBytes)}
                          </span>
                        </div>
                        <div className={styles.actionRow} style={{ paddingTop: 0 }}>
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            onClick={() =>
                              void onPreviewMedia(
                                `/api/admin/media/project-assets/${asset.id}`,
                                asset.title || asset.originalFilename,
                                asset.kind
                              )
                            }
                          >
                            Preview
                          </button>
                          {canMediaDelete && (
                            <button
                              type="button"
                              className={styles.btnDanger}
                              disabled={busy}
                              onClick={() => void handleDeleteAsset(asset.id)}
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
                  <form className={styles.form} style={{ marginTop: "1rem" }} onSubmit={handleUploadAsset}>
                    <div className={styles.fieldGrid}>
                      <label className={styles.field}>
                        <span className={styles.label}>Asset type</span>
                        <select
                          className={styles.select}
                          value={assetKind}
                          onChange={(e) => setAssetKind(e.target.value as "image" | "video")}
                        >
                          <option value="image">Image (JPEG, PNG, WebP)</option>
                          <option value="video">Short video (MP4, WebM)</option>
                        </select>
                      </label>

                      <label className={styles.field}>
                        <span className={styles.label}>File</span>
                        <input
                          type="file"
                          className={styles.input}
                          accept={assetKind === "image" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/webm"}
                          onChange={(e) => setAssetFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>

                    <div className={styles.fieldGrid}>
                      <label className={styles.field}>
                        <span className={styles.label}>Caption / title</span>
                        <input
                          className={styles.input}
                          value={assetTitle}
                          onChange={(e) => setAssetTitle(e.target.value)}
                        />
                      </label>

                      <label className={styles.field}>
                        <span className={styles.label}>Alt text</span>
                        <input
                          className={styles.input}
                          value={assetAlt}
                          onChange={(e) => setAssetAlt(e.target.value)}
                        />
                      </label>
                    </div>

                    <label className={styles.checkboxLabel}>
                      <input
                        type="checkbox"
                        checked={assetIsCover}
                        onChange={(e) => setAssetIsCover(e.target.checked)}
                      />
                      <span>Use as project cover asset</span>
                    </label>

                    <div className={styles.actionRow}>
                      <button
                        type="submit"
                        className={styles.btnSecondary}
                        disabled={busy || !assetFile}
                      >
                        Upload asset
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className={styles.dividerSection}>
                <h3 className={styles.subHeading}>Project presentations (PDF only)</h3>
                {selectedProject.presentations.length === 0 ? (
                  <p className={styles.emptyText}>No PDF presentations attached yet.</p>
                ) : (
                  <ul className={styles.recordList}>
                    {selectedProject.presentations.map((pres) => (
                      <li key={pres.id} className={styles.recordRow}>
                        <div className={styles.recordPrimary}>
                          <span className={styles.recordTitle}>{pres.title}</span>
                          <span className={styles.recordSub}>
                            {pres.originalFilename} · {formatBytes(pres.sizeBytes)} ·{" "}
                            {pres.allowDownload ? "Download enabled" : "View-only"}
                          </span>
                        </div>
                        <div className={styles.actionRow} style={{ paddingTop: 0 }}>
                          {canMediaWrite && (
                            <label className={styles.checkboxLabel}>
                              <input
                                type="checkbox"
                                checked={pres.allowDownload}
                                disabled={busy}
                                onChange={(e) =>
                                  void handleTogglePresentationDownload(pres.id, e.target.checked)
                                }
                              />
                              <span>Allow download</span>
                            </label>
                          )}
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            onClick={() =>
                              void onPreviewMedia(
                                `/api/admin/media/project-presentations/${pres.id}`,
                                pres.title,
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
                              onClick={() => void handleDeletePresentation(pres.id)}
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
                    onSubmit={handleUploadPresentation}
                  >
                    <div className={styles.fieldGrid}>
                      <label className={styles.field}>
                        <span className={styles.label}>Presentation title</span>
                        <input
                          className={styles.input}
                          required
                          value={presTitle}
                          onChange={(e) => setPresTitle(e.target.value)}
                        />
                      </label>

                      <label className={styles.field}>
                        <span className={styles.label}>PDF file</span>
                        <input
                          type="file"
                          className={styles.input}
                          accept="application/pdf,.pdf"
                          onChange={(e) => setPresFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>

                    <label className={styles.checkboxLabel}>
                      <input
                        type="checkbox"
                        checked={presAllowDownload}
                        onChange={(e) => setPresAllowDownload(e.target.checked)}
                      />
                      <span>Allow visitors to download original PDF (default view-only)</span>
                    </label>

                    <div className={styles.actionRow}>
                      <button
                        type="submit"
                        className={styles.btnSecondary}
                        disabled={busy || !presFile}
                      >
                        Upload PDF presentation
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
