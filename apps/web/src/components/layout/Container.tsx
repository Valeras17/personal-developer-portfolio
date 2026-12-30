import type { ReactNode } from "react";

export interface ContainerProps {
  children: ReactNode;
  size?: "default" | "narrow" | "full";
  as?: "div" | "section";
  className?: string;
}

export function Container({ children, size = "default", as = "div", className }: ContainerProps) {
  const sizeClass =
    size === "narrow" ? "container--narrow" : size === "full" ? "container--full" : "";
  const classes = ["container", sizeClass, className].filter(Boolean).join(" ");
  const Component = as;

  return <Component className={classes}>{children}</Component>;
}
