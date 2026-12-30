"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createSkillSchema, updateSkillSchema, type SkillDto } from "@portfolio/shared";
import {
  createAdminSkill,
  deleteAdminSkill,
  fetchAdminSkills,
  formatAdminErrorMessage,
  reorderAdminSkills,
  updateAdminSkill,
  type AdminSkillCategoryGroup,
} from "@/lib/admin-content-api";
import { useAdminAuth } from "./AdminAuthContext";

interface SkillFormValues {
  category: string;
  name: string;
  proficiency: string;
  sortOrder: string;
}

type SkillFieldErrors = Partial<Record<keyof SkillFormValues, string>>;

const EMPTY_FORM: SkillFormValues = {
  category: "",
  name: "",
  proficiency: "",
  sortOrder: "0",
};

function mapIssuesToErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): SkillFieldErrors {
  const errors: SkillFieldErrors = {};
  for (const issue of issues) {
    const first = issue.path[0];
    if (
      first === "category" ||
      first === "name" ||
      first === "proficiency" ||
      first === "sortOrder"
    ) {
      if (!errors[first]) errors[first] = issue.message;
    }
  }
  return errors;
}

function mapServerErrors(raw: Record<string, string[]> | undefined): SkillFieldErrors {
  if (!raw) return {};
  const errors: SkillFieldErrors = {};
  for (const key of ["category", "name", "proficiency", "sortOrder"] as const) {
    const msg = raw[key]?.[0];
    if (msg) errors[key] = msg;
  }
  return errors;
}

function parseSortOrderInput(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") return 0;
  const num = Number(trimmed);
  return Number.isInteger(num) ? num : Number.NaN;
}

export function AdminSkillsView() {
  const { client } = useAdminAuth();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categories, setCategories] = useState<AdminSkillCategoryGroup[]>([]);
  const [totalSkills, setTotalSkills] = useState(0);

  const [createForm, setCreateForm] = useState<SkillFormValues>(EMPTY_FORM);
  const [createErrors, setCreateErrors] = useState<SkillFieldErrors>({});
  const [isCreating, setIsCreating] = useState(false);
  const creatingRef = useRef(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<SkillFormValues>(EMPTY_FORM);
  const [editErrors, setEditErrors] = useState<SkillFieldErrors>({});
  const [isUpdating, setIsUpdating] = useState(false);
  const updatingRef = useRef(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadSkills = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const res = await fetchAdminSkills(client);
    if (!res.ok) {
      if (res.error.status === 401) {
        setLoading(false);
        return;
      }
      setLoadError(formatAdminErrorMessage(res.error, "Unable to load skills."));
      setLoading(false);
      return;
    }

    setCategories(res.data.categories);
    setTotalSkills(res.data.skills.length);
    setLoading(false);
  }, [client]);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingRef.current) return;

    setBanner(null);

    const candidate = {
      category: createForm.category,
      name: createForm.name,
      proficiency: createForm.proficiency,
      sortOrder: parseSortOrderInput(createForm.sortOrder),
    };

    const parsed = createSkillSchema.safeParse(candidate);
    if (!parsed.success) {
      setCreateErrors(mapIssuesToErrors(parsed.error.issues));
      setBanner({ kind: "error", text: "Please fix the highlighted skill fields." });
      return;
    }

    creatingRef.current = true;
    setIsCreating(true);
    setCreateErrors({});

    try {
      const res = await createAdminSkill(client, parsed.data);
      if (!res.ok) {
        if (res.error.status === 401) return;
        if (res.error.status === 400 && res.error.fieldErrors) {
          setCreateErrors(mapServerErrors(res.error.fieldErrors));
          setBanner({ kind: "error", text: "Please review the highlighted fields." });
          return;
        }
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to add skill."),
        });
        return;
      }

      setCreateForm({
        category: parsed.data.category,
        name: "",
        proficiency: "",
        sortOrder: String(parsed.data.sortOrder + 1),
      });
      setBanner({
        kind: "success",
        text: `Added skill "${res.data.skill.name}" in ${res.data.skill.category}.`,
      });
      await loadSkills();
    } finally {
      creatingRef.current = false;
      setIsCreating(false);
    }
  };

  const startEditing = (skill: SkillDto) => {
    setBanner(null);
    setConfirmDeleteId(null);
    setEditingId(skill.id);
    setEditErrors({});
    setEditForm({
      category: skill.category,
      name: skill.name,
      proficiency: skill.proficiency,
      sortOrder: String(skill.sortOrder),
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditErrors({});
  };

  const handleEditSubmit = async (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault();
    if (updatingRef.current) return;

    setBanner(null);

    const candidate = {
      category: editForm.category,
      name: editForm.name,
      proficiency: editForm.proficiency,
      sortOrder: parseSortOrderInput(editForm.sortOrder),
    };

    const parsed = updateSkillSchema.safeParse(candidate);
    if (!parsed.success) {
      setEditErrors(mapIssuesToErrors(parsed.error.issues));
      setBanner({ kind: "error", text: "Please fix the highlighted skill fields." });
      return;
    }

    updatingRef.current = true;
    setIsUpdating(true);
    setEditErrors({});

    try {
      const res = await updateAdminSkill(client, id, parsed.data);
      if (!res.ok) {
        if (res.error.status === 401) return;
        if (res.error.status === 400 && res.error.fieldErrors) {
          setEditErrors(mapServerErrors(res.error.fieldErrors));
          setBanner({ kind: "error", text: "Please fix the validation errors." });
          return;
        }
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to update skill."),
        });
        return;
      }

      setEditingId(null);
      setBanner({ kind: "success", text: `Updated skill "${res.data.skill.name}".` });
      await loadSkills();
    } finally {
      updatingRef.current = false;
      setIsUpdating(false);
    }
  };

  const handleMoveSkill = async (group: AdminSkillCategoryGroup, index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= group.skills.length || busyActionId) {
      return;
    }

    const reordered = [...group.skills];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(targetIndex, 0, moved);

    const payload = {
      items: reordered.map((skill, idx) => ({
        id: skill.id,
        sortOrder: idx,
      })),
    };

    setBanner(null);
    setBusyActionId(moved.id);

    try {
      const res = await reorderAdminSkills(client, payload);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to reorder skills."),
        });
        return;
      }

      setBanner({
        kind: "success",
        text: `Updated skill order in ${group.category}.`,
      });
      await loadSkills();
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDelete = async (skill: SkillDto) => {
    if (busyActionId) return;

    setBanner(null);
    setBusyActionId(skill.id);

    try {
      const res = await deleteAdminSkill(client, skill.id);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to delete skill."),
        });
        return;
      }

      setConfirmDeleteId(null);
      if (editingId === skill.id) setEditingId(null);
      setBanner({ kind: "success", text: `Deleted skill "${skill.name}".` });
      await loadSkills();
    } finally {
      setBusyActionId(null);
    }
  };

  const existingCategoryNames = categories.map((group) => group.category);

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <h1 className="admin-page__title">Skills</h1>
        <p className="admin-page__subtitle">
          Organize technical skills by category, proficiency label, and display order for the public
          Home and /skills pages.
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

      <section className="surface-sheet admin-sheet" aria-labelledby="admin-add-skill-heading">
        <h2 id="admin-add-skill-heading" className="admin-sheet__title">
          Add skill
        </h2>

        <form
          className="contact-form"
          onSubmit={handleCreateSubmit}
          noValidate
          aria-busy={isCreating}
        >
          <div className="admin-form-grid">
            <div className="form-field">
              <label htmlFor="skill-create-category" className="form-label">
                Category <span aria-hidden="true">*</span>
              </label>
              <input
                id="skill-create-category"
                name="category"
                type="text"
                list="admin-skill-categories"
                required
                maxLength={80}
                placeholder="Backend, Frontend, Databases…"
                className="form-input"
                value={createForm.category}
                onChange={(e) => {
                  setCreateForm((prev) => ({ ...prev, category: e.target.value }));
                  if (createErrors.category) {
                    setCreateErrors((prev) => ({ ...prev, category: undefined }));
                  }
                }}
                aria-invalid={createErrors.category ? "true" : "false"}
                aria-describedby={createErrors.category ? "skill-create-category-error" : undefined}
                disabled={isCreating}
              />
              <datalist id="admin-skill-categories">
                {existingCategoryNames.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
              {createErrors.category && (
                <p id="skill-create-category-error" className="form-error" role="alert">
                  Error: {createErrors.category}
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="skill-create-name" className="form-label">
                Skill name <span aria-hidden="true">*</span>
              </label>
              <input
                id="skill-create-name"
                name="name"
                type="text"
                required
                maxLength={100}
                placeholder="PostgreSQL, TypeScript, Next.js…"
                className="form-input"
                value={createForm.name}
                onChange={(e) => {
                  setCreateForm((prev) => ({ ...prev, name: e.target.value }));
                  if (createErrors.name) {
                    setCreateErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                aria-invalid={createErrors.name ? "true" : "false"}
                aria-describedby={createErrors.name ? "skill-create-name-error" : undefined}
                disabled={isCreating}
              />
              {createErrors.name && (
                <p id="skill-create-name-error" className="form-error" role="alert">
                  Error: {createErrors.name}
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="skill-create-proficiency" className="form-label">
                Proficiency
              </label>
              <input
                id="skill-create-proficiency"
                name="proficiency"
                type="text"
                maxLength={40}
                placeholder="Optional (e.g., Production, Advanced)"
                className="form-input"
                value={createForm.proficiency}
                onChange={(e) => {
                  setCreateForm((prev) => ({ ...prev, proficiency: e.target.value }));
                  if (createErrors.proficiency) {
                    setCreateErrors((prev) => ({ ...prev, proficiency: undefined }));
                  }
                }}
                aria-invalid={createErrors.proficiency ? "true" : "false"}
                aria-describedby={
                  createErrors.proficiency ? "skill-create-proficiency-error" : undefined
                }
                disabled={isCreating}
              />
              {createErrors.proficiency && (
                <p id="skill-create-proficiency-error" className="form-error" role="alert">
                  Error: {createErrors.proficiency}
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="skill-create-order" className="form-label">
                Sort order
              </label>
              <input
                id="skill-create-order"
                name="sortOrder"
                type="number"
                min={0}
                max={10000}
                className="form-input"
                value={createForm.sortOrder}
                onChange={(e) => {
                  setCreateForm((prev) => ({ ...prev, sortOrder: e.target.value }));
                  if (createErrors.sortOrder) {
                    setCreateErrors((prev) => ({ ...prev, sortOrder: undefined }));
                  }
                }}
                aria-invalid={createErrors.sortOrder ? "true" : "false"}
                aria-describedby={createErrors.sortOrder ? "skill-create-order-error" : undefined}
                disabled={isCreating}
              />
              {createErrors.sortOrder && (
                <p id="skill-create-order-error" className="form-error" role="alert">
                  Error: {createErrors.sortOrder}
                </p>
              )}
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={isCreating}>
              {isCreating ? "Adding skill…" : "Add skill"}
            </button>
          </div>
        </form>
      </section>

      {loading && (
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Loading skills…</p>
        </div>
      )}

      {!loading && loadError && (
        <div className="form-banner form-banner--error admin-alert-row" role="alert">
          <p className="form-banner__text">Error: {loadError}</p>
          <button type="button" className="btn-secondary" onClick={() => void loadSkills()}>
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && categories.length === 0 && (
        <section className="state-notice" aria-label="No skills">
          <h2 className="state-notice__title">No skills added yet</h2>
          <p className="state-notice__description">
            Add your first skill above to populate your public Skills page.
          </p>
        </section>
      )}

      {!loading && !loadError && categories.length > 0 && (
        <section className="admin-skills-groups" aria-labelledby="admin-skills-list-heading">
          <h2 id="admin-skills-list-heading" className="admin-section-heading">
            Configured skills ({totalSkills})
          </h2>

          {categories.map((group) => (
            <div key={group.category} className="surface-sheet admin-sheet">
              <div className="admin-sheet__header">
                <h3 className="admin-sheet__title">{group.category}</h3>
                <p className="admin-sheet__lead">
                  {group.skills.length} {group.skills.length === 1 ? "skill" : "skills"}
                </p>
              </div>

              <ul className="admin-section-list">
                {group.skills.map((skill, idx) => {
                  const isEditing = editingId === skill.id;
                  const isConfirmingDelete = confirmDeleteId === skill.id;
                  const isBusy = busyActionId === skill.id;

                  if (isEditing) {
                    return (
                      <li key={skill.id} className="admin-skill-edit-row">
                        <form
                          className="contact-form"
                          onSubmit={(e) => void handleEditSubmit(e, skill.id)}
                          noValidate
                          aria-busy={isUpdating}
                        >
                          <div className="admin-form-grid">
                            <div className="form-field">
                              <label htmlFor={`edit-cat-${skill.id}`} className="form-label">
                                Category
                              </label>
                              <input
                                id={`edit-cat-${skill.id}`}
                                type="text"
                                required
                                maxLength={80}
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

                            <div className="form-field">
                              <label htmlFor={`edit-name-${skill.id}`} className="form-label">
                                Skill name
                              </label>
                              <input
                                id={`edit-name-${skill.id}`}
                                type="text"
                                required
                                maxLength={100}
                                className="form-input"
                                value={editForm.name}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, name: e.target.value }))
                                }
                                aria-invalid={editErrors.name ? "true" : "false"}
                                disabled={isUpdating}
                              />
                              {editErrors.name && (
                                <p className="form-error" role="alert">
                                  Error: {editErrors.name}
                                </p>
                              )}
                            </div>

                            <div className="form-field">
                              <label htmlFor={`edit-prof-${skill.id}`} className="form-label">
                                Proficiency
                              </label>
                              <input
                                id={`edit-prof-${skill.id}`}
                                type="text"
                                maxLength={40}
                                className="form-input"
                                value={editForm.proficiency}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, proficiency: e.target.value }))
                                }
                                disabled={isUpdating}
                              />
                            </div>

                            <div className="form-field">
                              <label htmlFor={`edit-order-${skill.id}`} className="form-label">
                                Sort order
                              </label>
                              <input
                                id={`edit-order-${skill.id}`}
                                type="number"
                                min={0}
                                max={10000}
                                className="form-input"
                                value={editForm.sortOrder}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, sortOrder: e.target.value }))
                                }
                                aria-invalid={editErrors.sortOrder ? "true" : "false"}
                                disabled={isUpdating}
                              />
                              {editErrors.sortOrder && (
                                <p className="form-error" role="alert">
                                  Error: {editErrors.sortOrder}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="form-actions">
                            <button type="submit" className="btn-primary" disabled={isUpdating}>
                              {isUpdating ? "Saving…" : "Save changes"}
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={cancelEditing}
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
                    <li key={skill.id} className="admin-section-list__item">
                      <div className="admin-section-list__body">
                        <span className="admin-section-list__name">{skill.name}</span>
                        <span className="admin-section-list__desc">
                          {skill.proficiency ? `${skill.proficiency} · ` : ""}
                          Order {skill.sortOrder}
                        </span>
                      </div>

                      <div className="admin-item-actions">
                        <button
                          type="button"
                          className="btn-secondary admin-compact-btn"
                          onClick={() => void handleMoveSkill(group, idx, -1)}
                          disabled={idx === 0 || busyActionId !== null}
                          aria-label={`Move ${skill.name} up`}
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          className="btn-secondary admin-compact-btn"
                          onClick={() => void handleMoveSkill(group, idx, 1)}
                          disabled={idx === group.skills.length - 1 || busyActionId !== null}
                          aria-label={`Move ${skill.name} down`}
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          className="btn-secondary admin-compact-btn"
                          onClick={() => startEditing(skill)}
                          disabled={busyActionId !== null}
                        >
                          Edit
                        </button>

                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              className="btn-danger admin-compact-btn"
                              onClick={() => void handleDelete(skill)}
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
                              setConfirmDeleteId(skill.id);
                            }}
                            disabled={busyActionId !== null}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
