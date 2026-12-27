import { useState, type SyntheticEvent } from "react";
import { AdminApiClient, toSlug } from "./api-client.js";
import styles from "./AdminCms.module.css";
import type { CmsPermission, ProjectCategoryDto, SkillDto } from "./types.js";

interface TaxonomySectionProps {
  api: AdminApiClient;
  permissions: ReadonlySet<CmsPermission>;
  categories: ProjectCategoryDto[];
  skills: SkillDto[];
  onRefresh: () => Promise<void>;
  onNotify: (kind: "success" | "error", text: string) => void;
}

export function TaxonomySection({
  api,
  permissions,
  categories,
  skills,
  onRefresh,
  onNotify,
}: TaxonomySectionProps) {
  const canWrite = permissions.has("cms:write");
  const canDelete = permissions.has("cms:delete");

  const [catName, setCatName] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [editingCatId, setEditingCatId] = useState<string | null>(null);

  const [skillName, setSkillName] = useState("");
  const [skillSlug, setSkillSlug] = useState("");
  const [skillGroup, setSkillGroup] = useState("");
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const resetCategoryForm = () => {
    setEditingCatId(null);
    setCatName("");
    setCatSlug("");
    setCatDesc("");
  };

  const resetSkillForm = () => {
    setEditingSkillId(null);
    setSkillName("");
    setSkillSlug("");
    setSkillGroup("");
  };

  const handleSaveCategory = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true);
    try {
      const payload = {
        name: catName,
        slug: catSlug || toSlug(catName),
        description: catDesc || null,
      };
      if (editingCatId) {
        await api.requestJson(`/api/admin/project-categories/${editingCatId}`, {
          method: "PATCH",
          body: payload,
        });
        onNotify("success", `Updated category "${catName}".`);
      } else {
        await api.requestJson("/api/admin/project-categories", {
          method: "POST",
          body: payload,
        });
        onNotify("success", `Created category "${catName}".`);
      }
      resetCategoryForm();
      await onRefresh();
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to save category.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (id: string, name: string) => {
    if (!canDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/project-categories/${id}`, { method: "DELETE" });
      if (editingCatId === id) resetCategoryForm();
      await onRefresh();
      onNotify("success", `Deleted category "${name}". Linked projects remain intact.`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete category.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSkill = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true);
    try {
      const payload = {
        name: skillName,
        slug: skillSlug || toSlug(skillName),
        groupName: skillGroup || null,
      };
      if (editingSkillId) {
        await api.requestJson(`/api/admin/skills/${editingSkillId}`, {
          method: "PATCH",
          body: payload,
        });
        onNotify("success", `Updated skill "${skillName}".`);
      } else {
        await api.requestJson("/api/admin/skills", {
          method: "POST",
          body: payload,
        });
        onNotify("success", `Created skill "${skillName}".`);
      }
      resetSkillForm();
      await onRefresh();
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to save skill.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSkill = async (id: string, name: string) => {
    if (!canDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/skills/${id}`, { method: "DELETE" });
      if (editingSkillId === id) resetSkillForm();
      await onRefresh();
      onNotify("success", `Deleted skill "${name}".`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete skill.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="taxonomy-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h1 id="taxonomy-heading" className={styles.sectionTitle}>
            Categories &amp; skills
          </h1>
          <p className={styles.sectionHint}>
            Auxiliary lookup records used to classify projects and present technical competencies.
          </p>
        </div>
      </div>

      <div className={styles.twoCol}>
        <div className={styles.panel}>
          <h2 className={styles.subHeading}>Project categories</h2>
          {canWrite && (
            <form className={styles.form} onSubmit={handleSaveCategory}>
              <div className={styles.fieldGrid}>
                <label className={styles.field}>
                  <span className={styles.label}>Name</span>
                  <input
                    className={styles.input}
                    required
                    disabled={busy}
                    value={catName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCatName(val);
                      if (!editingCatId && !catSlug) setCatSlug(toSlug(val));
                    }}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Slug</span>
                  <input
                    className={styles.input}
                    required
                    disabled={busy}
                    value={catSlug}
                    onChange={(e) => setCatSlug(e.target.value)}
                  />
                </label>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>Description</span>
                <input
                  className={styles.input}
                  disabled={busy}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                />
              </label>
              <div className={styles.actionRow}>
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  {editingCatId ? "Update category" : "Add category"}
                </button>
                {editingCatId && (
                  <button type="button" className={styles.btnSecondary} onClick={resetCategoryForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}

          <div className={styles.dividerSection}>
            {categories.length === 0 ? (
              <p className={styles.emptyText}>No categories defined yet.</p>
            ) : (
              <ul className={styles.recordList}>
                {categories.map((cat) => (
                  <li key={cat.id} className={styles.recordRow}>
                    <div className={styles.recordPrimary}>
                      <span className={styles.recordTitle}>{cat.name}</span>
                      <span className={styles.recordSub}>/{cat.slug}</span>
                    </div>
                    <div className={styles.actionRow} style={{ paddingTop: 0 }}>
                      {canWrite && (
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          onClick={() => {
                            setEditingCatId(cat.id);
                            setCatName(cat.name);
                            setCatSlug(cat.slug);
                            setCatDesc(cat.description ?? "");
                          }}
                        >
                          Edit
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className={styles.btnDanger}
                          disabled={busy}
                          onClick={() => void handleDeleteCategory(cat.id, cat.name)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className={styles.panel}>
          <h2 className={styles.subHeading}>Skills</h2>
          {canWrite && (
            <form className={styles.form} onSubmit={handleSaveSkill}>
              <div className={styles.fieldGrid}>
                <label className={styles.field}>
                  <span className={styles.label}>Name</span>
                  <input
                    className={styles.input}
                    required
                    disabled={busy}
                    value={skillName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSkillName(val);
                      if (!editingSkillId && !skillSlug) setSkillSlug(toSlug(val));
                    }}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Slug</span>
                  <input
                    className={styles.input}
                    required
                    disabled={busy}
                    value={skillSlug}
                    onChange={(e) => setSkillSlug(e.target.value)}
                  />
                </label>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>Group name</span>
                <input
                  className={styles.input}
                  disabled={busy}
                  placeholder="Backend, Frontend, Infrastructure"
                  value={skillGroup}
                  onChange={(e) => setSkillGroup(e.target.value)}
                />
              </label>
              <div className={styles.actionRow}>
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  {editingSkillId ? "Update skill" : "Add skill"}
                </button>
                {editingSkillId && (
                  <button type="button" className={styles.btnSecondary} onClick={resetSkillForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}

          <div className={styles.dividerSection}>
            {skills.length === 0 ? (
              <p className={styles.emptyText}>No skills defined yet.</p>
            ) : (
              <ul className={styles.recordList}>
                {skills.map((skill) => (
                  <li key={skill.id} className={styles.recordRow}>
                    <div className={styles.recordPrimary}>
                      <span className={styles.recordTitle}>{skill.name}</span>
                      <span className={styles.recordSub}>
                        {skill.groupName ? `${skill.groupName} · ` : ""}/{skill.slug}
                      </span>
                    </div>
                    <div className={styles.actionRow} style={{ paddingTop: 0 }}>
                      {canWrite && (
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          onClick={() => {
                            setEditingSkillId(skill.id);
                            setSkillName(skill.name);
                            setSkillSlug(skill.slug);
                            setSkillGroup(skill.groupName ?? "");
                          }}
                        >
                          Edit
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className={styles.btnDanger}
                          disabled={busy}
                          onClick={() => void handleDeleteSkill(skill.id, skill.name)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
