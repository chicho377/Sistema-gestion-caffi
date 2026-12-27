"use client";
import { useActionState, useSyncExternalStore } from "react";
import { ArrowRight, LoaderCircle, Mail } from "lucide-react";
import { PasswordField } from "./password-field";
import {
  login,
  recover,
  updatePassword,
  acceptEmailLink,
} from "@/features/auth/actions";

const subscribeHydration = () => () => {};

export function AuthForm({
  kind,
  tokenHash = "",
  tokenType = "",
  configured = true,
}: {
  kind: "login" | "recover" | "password" | "confirm";
  tokenHash?: string;
  tokenType?: string;
  configured?: boolean;
}) {
  const action = {
    login,
    recover,
    password: updatePassword,
    confirm: acceptEmailLink,
  }[kind];
  const [state, submit, pending] = useActionState(action, {});
  // Native form posts before hydration have a null origin under no-referrer.
  const ready = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const label = {
    login: "Entrar a mi espacio",
    recover: "Enviar enlace",
    password: "Guardar contraseña",
    confirm: "Continuar de forma segura",
  }[kind];
  return (
    <form action={submit} className="form-stack" aria-busy={pending}>
      {(kind === "login" || kind === "recover") && (
        <label>
          Correo electrónico
          <div className="input-wrap">
            <Mail size={18} aria-hidden />
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="nombre@correo.com"
            />
          </div>
        </label>
      )}
      {(kind === "login" || kind === "password") && (
        <PasswordField kind={kind === "login" ? "login" : "new"} />
      )}
      {kind === "password" && <PasswordField kind="repeat" />}
      {kind === "confirm" && (
        <>
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={tokenType} />
        </>
      )}
      {state.error && (
        <p className="message error" role="alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p className="message success" role="status">
          {state.success}
        </p>
      )}
      {!configured && (
        <p className="message" role="status">
          El acceso estará disponible cuando la persona administradora complete
          la configuración del servicio.
        </p>
      )}
      <button
        className="button primary"
        disabled={!ready || pending || !configured || !!state.success}
      >
        {pending ? <LoaderCircle className="spinner" size={18} /> : null}
        {pending ? "Procesando…" : label}
        {!pending && <ArrowRight size={18} aria-hidden />}
      </button>
    </form>
  );
}
