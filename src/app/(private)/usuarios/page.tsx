import { requireAdmin, type Profile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InviteForm, UserForm } from "@/components/user-forms";
import { AccessCard } from "@/components/collapsible-row";
import { ActionDialog } from "@/components/action-dialog";
import { UserRoundPlus } from "lucide-react";
export default async function Users() {
  const actor = await requireAdmin();
  const client = await createClient();
  const { data, error } = await client
    .from("profiles")
    .select("id,full_name,email,role,status,created_at,last_access_at")
    .order("created_at");
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMINISTRACIÓN</span>
          <h1>Personas de tu equipo</h1>
        </div>
        <ActionDialog
          title="Invitar a una persona"
          label="Invitar persona"
          className="button primary"
          trigger={<><UserRoundPlus size={18} aria-hidden />Invitar persona</>}
        >
          <InviteForm />
        </ActionDialog>
      </div>
      <section aria-label="Usuarios autorizados" className="user-list">
        {error ? (
          <p role="alert" className="message error">
            No pudimos cargar los usuarios. Intenta recargar la página.
          </p>
        ) : !data?.length ? (
          <div className="panel">
            <h2>No hay usuarios para mostrar</h2>
            <p>Pulsa «Invitar persona» para añadir a alguien a tu equipo.</p>
          </div>
        ) : (
          (data as Profile[]).map((profile) => {
            const self = actor.id === profile.id;
            const name = profile.full_name || "Sin nombre";
            return (
              <AccessCard
                key={profile.id}
                label={`Acceso de ${name}`}
                title={name}
                badge={
                  <span className="status-pill" data-inactive={profile.status !== "active"}>
                    {profile.status === "active" ? "Activo" : "Inactivo"}
                  </span>
                }
                subtitle={<>
                  {profile.role === "admin" ? "Administrador" : "Colaborador"}
                  {self && " · Tu cuenta"}
                  <br />{profile.email}
                </>}
              >
                <UserForm profile={profile} self={self} />
              </AccessCard>
            );
          })
        )}
      </section>
    </>
  );
}
