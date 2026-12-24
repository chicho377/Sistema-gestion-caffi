import { LogOut } from "lucide-react";
import { WorkspaceNav } from "@/components/workspace-nav";
import { requireProfile } from "@/lib/auth";
import { logout } from "@/features/auth/actions";
export default async function More() {
  const profile = await requireProfile();
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Más opciones</h1>
        </div>
      </div>
      <WorkspaceNav admin={profile.role === "admin"} />
      <section className="panel form-stack">
        <h2>{profile.full_name}</h2>
        <p className="break-word">{profile.email}</p>
        <span className="status-pill">
          {profile.role === "admin" ? "Administrador" : "Colaborador"}
        </span>
        <form action={logout}>
          <button className="button secondary">
            <LogOut size={20} />
            Cerrar sesión
          </button>
        </form>
      </section>
    </>
  );
}
