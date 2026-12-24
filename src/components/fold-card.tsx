import type {ReactNode} from "react";

export function FoldCard({title, children, className = "", expanded = false}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  expanded?: boolean;
}) {
  return <details className={"panel fold-card " + className} open={expanded}>
    <summary><h2>{title}</h2></summary>
    <div className="fold-content">{children}</div>
  </details>;
}
