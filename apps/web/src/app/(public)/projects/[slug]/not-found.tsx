import Link from "next/link";
import { Container } from "@/components/layout";
import { StateNotice } from "@/components/public";

export default function ProjectNotFound() {
  return (
    <Container as="section" className="page-section" aria-labelledby="project-not-found-heading">
      <h1 id="project-not-found-heading" className="page-title">
        Project not found
      </h1>
      <StateNotice
        variant="empty"
        title="This project is not available"
        description="The requested project does not exist or has not been published."
      />
      <div className="action-row">
        <Link href="/projects" className="btn-primary">
          Browse all projects
        </Link>
      </div>
    </Container>
  );
}
