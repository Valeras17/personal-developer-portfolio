import type { Metadata } from "next";
import { Container } from "@/components/layout";
import { StateNotice } from "@/components/public";
import { getCachedPublicSkills } from "@/lib/public-api";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

const SKILLS_DESCRIPTION =
  "Structured technical skills across software engineering categories, sourced live from the portfolio API.";

export function generateMetadata(): Metadata {
  return buildPageMetadata({
    title: "Skills",
    description: SKILLS_DESCRIPTION,
    pathname: "/skills",
  });
}

function toCategoryId(category: string, index: number): string {
  const slug = category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `skill-category-${slug || index}`;
}

export default async function SkillsPage() {
  const skillsResult = await getCachedPublicSkills();

  return (
    <Container as="section" className="page-section" aria-labelledby="skills-heading">
      <header className="page-header">
        <h1 id="skills-heading" className="page-title">
          Skills
        </h1>
        {skillsResult.ok && skillsResult.data.skills.length > 0 && (
          <p className="page-subtitle">
            {skillsResult.data.skills.length}{" "}
            {skillsResult.data.skills.length === 1 ? "skill" : "skills"} grouped across{" "}
            {skillsResult.data.categories.length}{" "}
            {skillsResult.data.categories.length === 1 ? "category" : "categories"}.
          </p>
        )}
      </header>

      {!skillsResult.ok ? (
        <StateNotice
          variant="unavailable"
          title="Skills are temporarily unavailable"
          description="Unable to load technical skills right now. Please try again shortly."
        />
      ) : skillsResult.data.categories.length === 0 ? (
        <StateNotice
          variant="empty"
          title="No skills published yet"
          description="Technical skills and categories will appear here once published."
        />
      ) : (
        <div className="skills-catalog">
          {skillsResult.data.categories.map((group, index) => {
            const headingId = toCategoryId(group.category, index);
            return (
              <section key={group.category} className="skill-category" aria-labelledby={headingId}>
                <div className="skill-category__header">
                  <h2 id={headingId} className="skill-category__title">
                    {group.category}
                  </h2>
                  <span className="skill-category__count">
                    {group.skills.length} {group.skills.length === 1 ? "item" : "items"}
                  </span>
                </div>

                <ul className="skill-items">
                  {group.skills.map((skill) => (
                    <li key={skill.id} className="skill-item">
                      <span className="skill-item__name">{skill.name}</span>
                      {skill.proficiency.trim().length > 0 && (
                        <span className="skill-item__proficiency">{skill.proficiency}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Container>
  );
}
