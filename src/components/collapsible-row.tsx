"use client";

import { useId, useState, type ReactNode } from "react";
import { Triangle } from "lucide-react";
import styles from "./collapsible-row.module.css";

type Summary = {
  label: string;
  title: ReactNode;
  thumbnail?: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  children: ReactNode;
};

function Toggle({ label, title, thumbnail, subtitle, badge, expanded, toggle }: Omit<Summary, "children"> & {
  expanded: boolean;
  toggle: () => void;
}) {
  const details = useId();
  const state = useId();
  return (
    <button
      className={styles.toggle}
      data-picture={!!thumbnail || undefined}
      type="button"
      aria-label={label}
      aria-describedby={`${details} ${state}`}
      aria-expanded={expanded}
      onClick={toggle}
    >
      {thumbnail}
      <span className={styles.overview}>
        <strong>{title}</strong>
        <span id={state} className={styles.badge}>{badge}</span>
        <span id={details} className={styles.caption}>{subtitle}</span>
      </span>
      <Triangle className={styles.triangle} size={12} fill="currentColor" aria-hidden />
    </button>
  );
}

// The same cells stay in the table on desktop. On mobile, data-summary marks
// fields already shown in the toggle so expanding adds only the extra details.
export function CollapsibleRow({ children, ...summary }: Summary) {
  const [expanded, setExpanded] = useState(false);
  return (
    <tr className={styles.row} data-expanded={expanded}>
      <td className={styles.mobile}>
        <Toggle {...summary} expanded={expanded} toggle={() => setExpanded(!expanded)} />
      </td>
      {children}
    </tr>
  );
}

export function AccessCard({ children, ...summary }: Summary) {
  const [expanded, setExpanded] = useState(false);
  return (
    <article className={styles.card}>
      <h2><Toggle {...summary} expanded={expanded} toggle={() => setExpanded(!expanded)} /></h2>
      <div className={styles.content} hidden={!expanded}>{children}</div>
    </article>
  );
}
