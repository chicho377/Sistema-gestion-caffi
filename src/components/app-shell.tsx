"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  House,
  ClipboardList,
  UsersRound,
  Ellipsis,
  Menu,
  X,
  LogOut,
  Timer,
} from "lucide-react";
import { OptionPicker } from "./option-picker";
import { WorkspaceNav } from "./workspace-nav";
import { WorkIndicator, WorkProvider } from "./work-timer";
import { Brand } from "./brand";
import { logout } from "@/features/auth/actions";
import { createClient } from "@/lib/supabase/client";

export function AppShell({
  children,
  name,
  role,
  businessName,
  hasLogo,
}: {
  children: React.ReactNode;
  name: string;
  role: "admin" | "collaborator";
  businessName: string;
  hasLogo: boolean;
}) {
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) drawer.current?.showModal();
    else drawer.current?.close();
  }, [open]);
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    const client = createClient();
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login?notice=session");
    });
    // Revalidar estado activo al volver a la aplicación y durante sesiones abiertas.
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/auth/session", { cache: "no-store" });
        if (response.status === 401) router.replace("/login?notice=session");
      } catch {
        /* Sin conexión no se autoriza ninguna operación nueva. */
      }
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    const interval = setInterval(check, 60_000);
    return () => {
      data.subscription.unsubscribe();
      clearInterval(interval);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);
  const nav = <WorkspaceNav admin={role==="admin"} path={path} close={() => setOpen(false)}/>;
  return (
    <div className="app-frame">
      <OptionPicker/>
      <aside className="desktop-sidebar">
        <Brand />
        {nav}

      </aside>
      <div className="workspace">
        <WorkProvider>
          <header className="topbar">
            <button
              className="icon-button tablet-menu"
              aria-label="Abrir menú"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </button>
            <div className="topbar-title">
              {hasLogo && (
                <Image
                  unoptimized
                  src="/api/catalog-image/logo"
                  alt=""
                  width={36}
                  height={36}
                />
              )}
              {businessName}
              <span>Mi taller</span>
            </div>
            <div className="account">
              <WorkIndicator key={path}/>
              <span className="avatar" aria-hidden>
                {name.slice(0, 1).toUpperCase()}
              </span>
              <span className="account-name">
                {name}
                <small>
                  {role === "admin" ? "Administrador" : "Colaborador"}
                </small>
              </span>
              <form action={logout}>
                <button
                  className="icon-button"
                  aria-label="Cerrar sesión"
                  title="Cerrar sesión"
                >
                  <LogOut size={20} />
                </button>
              </form>
            </div>
          </header>
          <main id="main-content" className="workspace-main">
            {children}
          </main>
        </WorkProvider>
        <footer className="workspace-footer">
          SIGCA <span>·</span> Hecho para acompañar tu creatividad
        </footer>
      </div>
      <dialog
        ref={drawer}
        onClose={() => setOpen(false)}
        className="tablet-drawer"
        aria-label="Menú"
      >
        <div className="drawer-heading">
          <Brand />
          <button
            className="icon-button"
            aria-label="Cerrar menú"
            autoFocus
            onClick={() => setOpen(false)}
          >
            <X />
          </button>
        </div>
        {nav}
      </dialog>
      <nav className="mobile-nav" aria-label="Navegación móvil">
        <Link
          aria-current={path === "/dashboard" ? "page" : undefined}
          href="/dashboard"
        >
          <House size={22} />
          Inicio
        </Link>
        <Link href="/pedidos" aria-current={path.startsWith("/pedidos") ? "page" : undefined}>
          <ClipboardList size={22} />
          Pedidos
        </Link>
        <Link href="/tiempo" aria-current={path === "/tiempo" ? "page" : undefined}>
          <Timer size={22}/>Tiempo
        </Link>
        <Link
          href="/clientes"
          aria-current={path.startsWith("/clientes") ? "page" : undefined}
        >
          <UsersRound size={22} />
          Clientes
        </Link>
        <Link aria-current={!/^\/(dashboard|pedidos|tiempo|clientes)(\/|$)/.test(path) ? "page" : undefined} href="/mas">
          <Ellipsis size={22} />
          Más
        </Link>
      </nav>
    </div>
  );
}
