"use client";

import { useRef, useState, type FormEvent } from "react";
import { contactSubmissionSchema } from "@portfolio/shared";
import {
  submitContactMessage,
  type ContactFieldErrors,
  type ContactFieldName,
} from "@/lib/contact-client";

interface FormValues {
  name: string;
  email: string;
  subject: string;
  message: string;
  website: string;
}

const INITIAL_VALUES: FormValues = {
  name: "",
  email: "",
  subject: "",
  message: "",
  website: "",
};

const FIELD_ORDER: ContactFieldName[] = ["name", "email", "subject", "message"];

export function ContactForm() {
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const submittingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const focusFirstError = (errors: ContactFieldErrors) => {
    const refs: Record<ContactFieldName, HTMLElement | null> = {
      name: nameRef.current,
      email: emailRef.current,
      subject: subjectRef.current,
      message: messageRef.current,
    };
    for (const field of FIELD_ORDER) {
      if (errors[field]) {
        refs[field]?.focus();
        break;
      }
    }
  };

  const updateField = (field: keyof FormValues, nextValue: string) => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (field !== "website" && fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }

    setStatusBanner(null);

    const candidate = {
      name: values.name,
      email: values.email,
      subject: values.subject,
      message: values.message,
      ...(values.website.length > 0 ? { website: values.website } : {}),
    };

    const parsed = contactSubmissionSchema.safeParse(candidate);
    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const nextErrors: ContactFieldErrors = {};
      for (const field of FIELD_ORDER) {
        const msg = flattened[field]?.[0];
        if (msg) {
          nextErrors[field] = msg;
        }
      }
      setFieldErrors(nextErrors);
      setStatusBanner({
        kind: "error",
        text: "Please fix the highlighted form errors before sending.",
      });
      focusFirstError(nextErrors);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setFieldErrors({});

    try {
      const result = await submitContactMessage(parsed.data);

      if (result.ok) {
        setValues(INITIAL_VALUES);
        setFieldErrors({});
        setStatusBanner({
          kind: "success",
          text: result.message,
        });
        return;
      }

      if (result.kind === "validation") {
        setFieldErrors(result.fieldErrors);
        setStatusBanner({
          kind: "error",
          text: result.message,
        });
        focusFirstError(result.fieldErrors);
        return;
      }

      setStatusBanner({
        kind: "error",
        text: result.message,
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <form className="contact-form" onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
      <p className="form-required-note">All fields marked with * are required.</p>

      {statusBanner && (
        <div
          className={`form-banner form-banner--${statusBanner.kind}`}
          role={statusBanner.kind === "error" ? "alert" : "status"}
          aria-live={statusBanner.kind === "error" ? "assertive" : "polite"}
        >
          <p className="form-banner__text">
            {statusBanner.kind === "error" ? "Error: " : "Sent: "}
            {statusBanner.text}
          </p>
        </div>
      )}

      <div className="form-field">
        <label htmlFor="contact-name" className="form-label">
          Name <span aria-hidden="true">*</span>
        </label>
        <input
          ref={nameRef}
          id="contact-name"
          name="name"
          type="text"
          required
          maxLength={120}
          autoComplete="name"
          className="form-input"
          value={values.name}
          onChange={(e) => updateField("name", e.target.value)}
          aria-invalid={fieldErrors.name ? "true" : "false"}
          aria-describedby={fieldErrors.name ? "contact-name-error" : undefined}
          disabled={isSubmitting}
        />
        {fieldErrors.name && (
          <p id="contact-name-error" className="form-error" role="alert">
            Error: {fieldErrors.name}
          </p>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="contact-email" className="form-label">
          Email <span aria-hidden="true">*</span>
        </label>
        <input
          ref={emailRef}
          id="contact-email"
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          className="form-input"
          value={values.email}
          onChange={(e) => updateField("email", e.target.value)}
          aria-invalid={fieldErrors.email ? "true" : "false"}
          aria-describedby={fieldErrors.email ? "contact-email-error" : undefined}
          disabled={isSubmitting}
        />
        {fieldErrors.email && (
          <p id="contact-email-error" className="form-error" role="alert">
            Error: {fieldErrors.email}
          </p>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="contact-subject" className="form-label">
          Subject <span aria-hidden="true">*</span>
        </label>
        <input
          ref={subjectRef}
          id="contact-subject"
          name="subject"
          type="text"
          required
          maxLength={180}
          className="form-input"
          value={values.subject}
          onChange={(e) => updateField("subject", e.target.value)}
          aria-invalid={fieldErrors.subject ? "true" : "false"}
          aria-describedby={fieldErrors.subject ? "contact-subject-error" : undefined}
          disabled={isSubmitting}
        />
        {fieldErrors.subject && (
          <p id="contact-subject-error" className="form-error" role="alert">
            Error: {fieldErrors.subject}
          </p>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="contact-message" className="form-label">
          Message <span aria-hidden="true">*</span>
        </label>
        <textarea
          ref={messageRef}
          id="contact-message"
          name="message"
          required
          rows={6}
          maxLength={5000}
          className="form-textarea"
          value={values.message}
          onChange={(e) => updateField("message", e.target.value)}
          aria-invalid={fieldErrors.message ? "true" : "false"}
          aria-describedby={
            fieldErrors.message
              ? "contact-message-hint contact-message-error"
              : "contact-message-hint"
          }
          disabled={isSubmitting}
        />
        <p id="contact-message-hint" className="form-hint">
          Minimum 10 characters, up to 5000 characters.
        </p>
        {fieldErrors.message && (
          <p id="contact-message-error" className="form-error" role="alert">
            Error: {fieldErrors.message}
          </p>
        )}
      </div>

      {/* Honeypot field: hidden visually and from assistive tech; bots populating it are silently discarded server-side. */}
      <div className="contact-honeypot" aria-hidden="true">
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={(e) => updateField("website", e.target.value)}
        />
      </div>

      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={isSubmitting}>
          {isSubmitting ? "Sending message…" : "Send message"}
        </button>
      </div>
    </form>
  );
}
