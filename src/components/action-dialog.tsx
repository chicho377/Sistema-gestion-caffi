"use client";

import { useEffect, useId, useRef, useState, type RefObject, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import Swal from "sweetalert2";
import "./action-dialog.css";

type Props = {
  id?: string;
  title: string;
  trigger: ReactNode;
  label?: string;
  children: ReactNode;
  className?: string;
  wide?: boolean;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
};

// Keep SweetAlert confirmations and the native client picker above this sheet.
export function ActionDialog({ id, title, trigger, label, children, className, wide,
  defaultOpen = false, open, onOpenChange, disabled }: Props) {
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const shown = open ?? localOpen;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const titleId = useId();

  function change(value: boolean) {
    if (open === undefined) setLocalOpen(value);
    onOpenChange?.(value);
  }

  return <>
    <button type="button" id={id} aria-haspopup="dialog" aria-expanded={shown}
      ref={triggerRef} className={className ?? "button secondary"} disabled={disabled}
      aria-label={label ?? (typeof trigger === "string" ? undefined : title)}
      onClick={() => change(true)}>{trigger}</button>
    {shown && <DialogMount onMount={setHost}/>}
    {shown && host && createPortal(
      <Sheet title={title} titleId={titleId} wide={wide} onClose={() => change(false)}
        returnTo={triggerRef}>{children}</Sheet>, host)}
  </>;
}

function DialogMount({onMount}: {onMount: (node: HTMLElement) => void}) {
  useEffect(() => onMount(document.body), [onMount]);
  return null;
}

function Sheet({ title, titleId, wide, onClose, children, returnTo }: {
  title: string; titleId: string; wide?: boolean; onClose: () => void;
  children: ReactNode; returnTo: RefObject<HTMLButtonElement | null>;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    const origin = returnTo.current;
    const background = [...document.querySelectorAll<HTMLElement>(".app-frame, .action-layer")]
      .filter(element => element !== layer.current && !element.inert);
    background.forEach(element => { element.inert = true; });
    closeButton.current?.focus({preventScroll:true});
    return () => {
      background.forEach(element => { element.inert = false; });
      if (origin?.isConnected) origin.focus({preventScroll:true});
    };
  }, [returnTo]);

  async function dismiss() {
    const panel = layer.current;
    if (!panel || panel.querySelector('[aria-busy="true"]') || Swal.isVisible()) return;
    if (panel.querySelector('[data-unsaved="true"]')) {
      const choice = await Swal.fire({
        title: "¿Descartar cambios?", text: "Los cambios sin guardar se perderán.",
        showCancelButton:true, cancelButtonText:"Seguir editando", confirmButtonText:"Descartar",
        confirmButtonColor:"#D92D47", cancelButtonColor:"#A70459", focusCancel:true,
      });
      if (!choice.isConfirmed) return;
    }
    onClose();
  }

  return <div className="action-layer" ref={layer}
    onPointerDown={event => { pressedOutside.current = event.target === event.currentTarget; }}
    onClick={event => {
      if (pressedOutside.current && event.target === event.currentTarget) void dismiss();
      pressedOutside.current = false;
    }}
    onKeyDown={event => {
      if (Swal.isVisible() || document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        void dismiss();
      } else if (event.key === "Tab") {
        const items = [...event.currentTarget.querySelectorAll<HTMLElement>(
          'a[href],button,input,select,textarea,summary,[tabindex="0"]'
        )].filter(element => !element.matches(":disabled") && element.tabIndex >= 0 && element.getClientRects().length);
        const first = items[0], last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first?.focus();
        }
      }
    }}>
    <div role="dialog" aria-modal="true" aria-labelledby={titleId}
      className={"action-sheet" + (wide ? " action-sheet-wide" : "")}>
      <div className="action-sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" ref={closeButton} aria-label="Cerrar ventana" className="icon-button"
          onClick={() => void dismiss()}><X size={20} aria-hidden/></button>
      </div>
      <div className="action-sheet-body">{children}</div>
    </div>
  </div>;
}
