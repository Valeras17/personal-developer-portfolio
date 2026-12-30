export interface StateNoticeProps {
  variant: "empty" | "unavailable";
  title: string;
  description: string;
  compact?: boolean;
}

export function StateNotice({ variant, title, description, compact = false }: StateNoticeProps) {
  return (
    <div
      className={`state-notice state-notice--${variant}${compact ? " state-notice--compact" : ""}`}
      role={variant === "unavailable" ? "alert" : "status"}
    >
      <p className="state-notice__title">{title}</p>
      <p className="state-notice__description">{description}</p>
    </div>
  );
}
