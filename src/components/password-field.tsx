"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";

function PasswordEye({ inputId, inputRef, description }: {
  inputId: string;
  inputRef: RefObject<HTMLInputElement | null>;
  description: string;
}) {
  const [visible, setVisible] = useState(false);
  const label = (visible ? "Ocultar " : "Mostrar ") + description;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const form = input.form;
    const mask = () => {
      input.type = "password";
      setVisible(false);
    };
    const onVisibility = () => {
      if (document.hidden) mask();
    };
    document.addEventListener("visibilitychange", onVisibility);
    input.addEventListener("sigca-mask", mask);
    form?.addEventListener("submit", mask);
    form?.addEventListener("reset", mask);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      input.removeEventListener("sigca-mask", mask);
      form?.removeEventListener("submit", mask);
      form?.removeEventListener("reset", mask);
    };
  }, [inputRef]);

  return (
    <button
      type="button"
      className="password-eye"
      aria-label={label}
      aria-controls={inputId}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const input = inputRef.current;
        if (!input) return;
        input.type = visible ? "password" : "text";
        setVisible(!visible);
      }}
    >
      {visible ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
    </button>
  );
}

export function PasswordField({ kind }: { kind: "login" | "new" | "repeat" }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const label = { login: "Contraseña", new: "Nueva contraseña", repeat: "Confirmar contraseña" }[kind];
  const description = { login: "contraseña", new: "nueva contraseña", repeat: "confirmación de contraseña" }[kind];
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <LockKeyhole size={18} aria-hidden />
        <input
          id={id}
          ref={input}
          name={kind === "repeat" ? "confirmation" : "password"}
          type="password"
          autoComplete={kind === "login" ? "current-password" : "new-password"}
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={4096}
        />
        <PasswordEye inputId={id} inputRef={input} description={description} />
      </div>
    </div>
  );
}

// SweetAlert2 looks up the input as a direct child. Keep its validation and
// keyboard behavior intact by mounting the switch in an adjacent element.
export function passwordAlert() {
  let eye: ReturnType<typeof createRoot> | undefined;
  return {
    input: "password" as const,
    inputAutoTrim: false,
    inputAttributes: {
      autocomplete: "current-password",
      autocapitalize: "none",
      spellcheck: "false",
      maxlength: "4096",
    },
    didOpen(popup: HTMLElement) {
      const input = popup.querySelector<HTMLInputElement>(".swal2-input");
      if (!input?.isConnected) return;
      const host = document.createElement("div");
      host.className = "password-eye-host";
      input.after(host);
      eye = createRoot(host);
      eye.render(<PasswordEye inputId={input.id} inputRef={{ current: input }} description="contraseña" />);
    },
    willClose(popup: HTMLElement) {
      const input = popup.querySelector<HTMLInputElement>(".swal2-input");
      if (input) input.value = "";
    },
    didDestroy() {
      eye?.unmount();
    },
  };
}
