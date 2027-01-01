"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicMediaMetadataDto } from "@portfolio/shared";

export interface ProjectImageGalleryProps {
  projectTitle: string;
  images: readonly PublicMediaMetadataDto[];
}

export function ProjectImageGallery({ projectTitle, images }: ProjectImageGalleryProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastOpenedIndexRef = useRef<number | null>(null);

  const closeLightbox = useCallback(() => {
    const returnIndex = lastOpenedIndexRef.current;
    setActiveIndex(null);
    if (returnIndex !== null) {
      triggerRefs.current[returnIndex]?.focus();
    }
  }, []);

  const openLightbox = (index: number) => {
    lastOpenedIndexRef.current = index;
    setActiveIndex(index);
  };

  useEffect(() => {
    if (activeIndex === null) return;

    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
      } else if (event.key === "ArrowRight" && images.length > 1) {
        event.preventDefault();
        setActiveIndex((prev) => (prev === null ? 0 : (prev + 1) % images.length));
      } else if (event.key === "ArrowLeft" && images.length > 1) {
        event.preventDefault();
        setActiveIndex((prev) => (prev === null ? 0 : (prev - 1 + images.length) % images.length));
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, images.length, closeLightbox]);

  if (images.length === 0) {
    return null;
  }

  const activeImage = activeIndex !== null ? (images[activeIndex] ?? null) : null;
  const activeAlt =
    activeImage && activeIndex !== null
      ? activeImage.altText || `${projectTitle} image ${activeIndex + 1}`
      : "";

  return (
    <div className="project-gallery">
      <ul
        className={`project-gallery__grid${images.length === 1 ? " project-gallery__grid--single" : ""}`}
      >
        {images.map((image, index) => {
          const alt = image.altText || `${projectTitle} image ${index + 1}`;
          return (
            <li key={image.id} className="project-gallery__item">
              <figure className="project-gallery__figure">
                <button
                  ref={(node) => {
                    triggerRefs.current[index] = node;
                  }}
                  type="button"
                  className="project-gallery__trigger"
                  aria-label={`Enlarge image: ${alt}`}
                  onClick={() => openLightbox(index)}
                >
                  <img
                    src={`/media/${image.id}`}
                    alt={alt}
                    width={1280}
                    height={720}
                    loading={index === 0 ? "eager" : "lazy"}
                    fetchPriority={index === 0 ? "high" : undefined}
                    decoding="async"
                    className="project-gallery__image"
                  />
                </button>
                {image.caption && (
                  <figcaption className="project-gallery__caption">{image.caption}</figcaption>
                )}
              </figure>
            </li>
          );
        })}
      </ul>

      {activeImage && activeIndex !== null && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Image preview: ${activeAlt}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeLightbox();
            }
          }}
        >
          <div className="lightbox-dialog">
            <div className="lightbox-toolbar">
              <span className="lightbox-counter">
                Image {activeIndex + 1} of {images.length}
              </span>
              <div className="lightbox-controls">
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="btn-secondary"
                      aria-label="Previous image"
                      onClick={() =>
                        setActiveIndex((prev) =>
                          prev === null ? 0 : (prev - 1 + images.length) % images.length,
                        )
                      }
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      aria-label="Next image"
                      onClick={() =>
                        setActiveIndex((prev) => (prev === null ? 0 : (prev + 1) % images.length))
                      }
                    >
                      Next
                    </button>
                  </>
                )}
                <button
                  ref={closeButtonRef}
                  type="button"
                  className="btn-primary"
                  onClick={closeLightbox}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="lightbox-stage">
              <img src={`/media/${activeImage.id}`} alt={activeAlt} className="lightbox-image" />
            </div>

            {(activeImage.caption || activeImage.altText) && (
              <p className="lightbox-caption">{activeImage.caption || activeImage.altText}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
