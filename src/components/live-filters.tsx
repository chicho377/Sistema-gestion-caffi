"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

// Only GET filters use this component. The server still scopes, filters and pages
// each list, including the records sent to report exports.
export function LiveFilters({ children, className }: { children: ReactNode; className: string }) {
  const router = useRouter();
  const path = usePathname();
  const query = useSearchParams().toString();
  const previous = useRef(query);
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const composing = useRef(false);
  const requested = useRef(new Set<string>());
  const [pending, start] = useTransition();
  const [typing, setTyping] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    // Keep the input and its selection when an earlier response arrives while
    // the user is still typing. Reset only on a link, back or forward.
    if (previous.current === query) return;
    previous.current = query;
    if (requested.current.delete(query)) return;
    requested.current.clear();
    const node = form.current;
    if (!node) return;
    window.clearTimeout(timer.current);
    node.reset();
    const params = new URLSearchParams(query);
    for (const field of node.querySelectorAll("select")) {
      // React keeps the initial defaultSelected after a client navigation.
      const value = params.get(field.name) ?? field.dataset.fallback;
      if (value !== undefined && [...field.options].some(option => option.value === value)) field.value = value;
      else field.selectedIndex = 0;
    }
  }, [query]);

  useEffect(() => {
    if (!pending) requested.current.clear();
  }, [pending]);

  function apply() {
    window.clearTimeout(timer.current);
    setTyping(false);
    const node = form.current;
    if (!node || composing.current) return;
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(node)) {
      if (typeof value === "string" && value.trim()) params.set(key, value.trim());
    }
    if (params.get("period") === "custom") {
      const from = params.get("from"), to = params.get("to");
      if (!from || !to) return setMessage("Elige las dos fechas para actualizar los resultados.");
      if (from > to) return setMessage("La fecha final debe ser igual o posterior a la inicial.");
    } else {
      params.delete("from");
      params.delete("to");
    }
    setMessage("");
    const next = params.toString();
    if (next === query && !pending) return;
    requested.current.add(next);
    start(() => router.replace(next ? path + "?" + next : path, { scroll: false }));
  }

  function schedule() {
    window.clearTimeout(timer.current);
    if (composing.current) return;
    setTyping(true);
    timer.current = window.setTimeout(apply, 250);
  }

  const busy = pending || typing;
  return <form ref={form} className={className + " live-filters"} method="get" role="search"
    aria-label="Filtros" aria-busy={busy} data-incomplete={!!message}
    onReset={() => { setTyping(false); setMessage(""); }}
    onSubmit={event => { event.preventDefault(); apply(); }}
    onCompositionStart={() => { composing.current = true; window.clearTimeout(timer.current); }}
    onCompositionEnd={() => { composing.current = false; schedule(); }}
    onChange={event => {
      const target = event.target;
      if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement &&
          (target.type === "date" || !target.value))) apply();
      else schedule();
    }}>
    {children}
    <span className={message ? "filter-note" : "sr-only"} role="status">
      {message || (busy ? "Actualizando resultados…" : "")}
    </span>
    <noscript><button className="button secondary">Aplicar filtros</button></noscript>
  </form>;
}
