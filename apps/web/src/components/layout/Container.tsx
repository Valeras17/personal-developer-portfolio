import type { ComponentPropsWithoutRef, ReactNode } from "react";

export interface ContainerProps extends ComponentPropsWithoutRef<"div"> {
  children: ReactNode;
  size?: "default" | "narrow" | "full";
  as?: "div" | "section";
}

export function Container({
  children,
  size = "default",
  as = "div",
  className,
  ...rest
}: ContainerProps) {
  const sizeClass =
    size === "narrow" ? "container--narrow" : size === "full" ? "container--full" : "";
  const classes = ["container", sizeClass, className].filter(Boolean).join(" ");
  const Component = as;

  return (
    <Component className={classes} {...rest}>
      {children}
    </Component>
  );
}
