import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout";
import { StateNotice } from "@/components/public";
import {
  formatFileSize,
  getCachedPublicCvFileInfo,
  getCachedPublicProfile,
} from "@/lib/public-api";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const profileResult = await getCachedPublicProfile();
  const profile =
    profileResult.ok && profileResult.data.initialized ? profileResult.data.profile : null;
  const activeCvId = profile?.hasCv && profile?.activeCvMediaId ? profile.activeCvMediaId : null;
  const fileInfoResult = activeCvId ? await getCachedPublicCvFileInfo(activeCvId) : null;
  const isMissingOnDisk = fileInfoResult?.ok === false && fileInfoResult.reason === "not_found";
  const hasDeliverableCv = Boolean(activeCvId && !isMissingOnDisk);

  return buildPageMetadata({
    title: "Resume / CV",
    description: hasDeliverableCv
      ? `View or download the current PDF resume${profile?.fullName ? ` for ${profile.fullName}` : ""}${profile?.headline ? ` — ${profile.headline}` : ""}.`
      : "Resume and curriculum vitae availability for this developer portfolio.",
    pathname: "/cv",
    siteName: profile?.fullName || undefined,
    robots: profileResult.ok && !hasDeliverableCv ? { index: false, follow: true } : undefined,
  });
}

export default async function CvPage() {
  const profileResult = await getCachedPublicProfile();
  const profile =
    profileResult.ok && profileResult.data.initialized ? profileResult.data.profile : null;

  const activeCvId = profile?.hasCv && profile.activeCvMediaId ? profile.activeCvMediaId : null;
  const fileInfoResult = activeCvId ? await getCachedPublicCvFileInfo(activeCvId) : null;
  const fileInfo = fileInfoResult?.ok ? fileInfoResult.data : null;
  const isMissingOnDisk = fileInfoResult?.ok === false && fileInfoResult.reason === "not_found";

  return (
    <Container as="section" className="page-section" aria-labelledby="cv-heading">
      <header className="page-header">
        <h1 id="cv-heading" className="page-title">
          Resume / CV
        </h1>
        {profile?.fullName && (
          <p className="page-subtitle">
            {profile.fullName}
            {profile.headline ? ` — ${profile.headline}` : ""}
          </p>
        )}
      </header>

      {!profileResult.ok ? (
        <StateNotice
          variant="unavailable"
          title="Resume information is temporarily unavailable"
          description="Unable to check resume availability right now. Please try again shortly."
        />
      ) : !activeCvId || isMissingOnDisk ? (
        <div className="cv-empty-block">
          <StateNotice
            variant="empty"
            title="No resume is currently available"
            description="A downloadable CV has not been published yet."
          />
          <div className="action-row">
            <Link href="/about" className="btn-secondary">
              Read about
            </Link>
            <Link href="/contact" className="btn-secondary">
              Contact
            </Link>
          </div>
        </div>
      ) : (
        <div className="cv-sheet surface-sheet">
          <div className="cv-sheet__header">
            <h2 className="cv-sheet__title">{fileInfo?.filename || "Curriculum Vitae (PDF)"}</h2>
            <p className="cv-sheet__meta">
              {fileInfo?.contentType === "application/pdf" || !fileInfo?.contentType
                ? "PDF document"
                : fileInfo.contentType}
              {fileInfo?.sizeBytes !== null && fileInfo?.sizeBytes !== undefined
                ? ` · ${formatFileSize(fileInfo.sizeBytes)}`
                : ""}
            </p>
          </div>

          <div className="action-row">
            <a
              href={`/media/${activeCvId}?download=1`}
              download={fileInfo?.filename || undefined}
              className="btn-primary"
            >
              Download PDF
            </a>
            <a
              href={`/media/${activeCvId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              Open in new tab
            </a>
          </div>

          <div className="cv-viewer">
            <iframe
              src={`/media/${activeCvId}#view=FitH`}
              title={fileInfo?.filename || "Curriculum Vitae (PDF)"}
              className="cv-viewer__frame"
            />
          </div>
        </div>
      )}
    </Container>
  );
}
