import Link from "next/link";
import { ArrowLeft, Users } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/features/catalog/schema";
import { workLines } from "@/features/work/actions";
import type { WorkRead } from "@/features/work/types";
import { WorkPanel, type OrderOption } from "@/components/work-timer";

type Worker = {id: string; full_name: string; status: string};
type OpenSession = {id: string; order_id: string; user_id: string};

export default async function TimePage({
  searchParams,
}: {
  searchParams: Promise<{order?: string; line?: string}>;
}) {
  const actor = await requireProfile();
  const client = await createClient();
  const params = await searchParams;
  const admin = actor.role === "admin";
  const requested = params.order && uuid.test(params.order) ? params.order : null;

  async function listOrders() {
    const orders: OrderOption[] = [];
    for (let offset = 0; ; offset += 500) {
      const {data, error} = await client.from("quotes_read")
        .select("id,order_number,production_status,requested_delivery_date,client_name:client_snapshot->>name")
        .not("confirmed_at", "is", null)
        .order("requested_delivery_date").order("id").range(offset, offset + 499);
      if (error) throw Error("No se pudieron consultar los pedidos.");
      orders.push(...data);
      if (data.length < 500) return orders;
    }
  }

  async function listTeam() {
    const workers: Worker[] = [];
    const open: OpenSession[] = [];
    if (admin) {
      for (let offset = 0; ; offset += 500) {
        const {data, error} = await client.from("profiles").select("id,full_name,status")
          .order("full_name").order("id").range(offset, offset + 499);
        if (error) throw Error("No se pudieron cargar trabajadores.");
        workers.push(...data);
        if (data.length < 500) break;
      }
      for (let offset = 0; ; offset += 500) {
        const {data, error} = await client.from("work_sessions").select("id,order_id,user_id")
          .neq("status", "finished").order("id").range(offset, offset + 499);
        if (error) throw Error("No se pudieron consultar sesiones abiertas.");
        open.push(...data);
        if (data.length < 500) break;
      }
    }
    return {workers, open};
  }

  const [orders, {workers, open}, history, products] = await Promise.all([
    listOrders(), listTeam(),
    requested ? client.rpc("work_read", {target_order: requested}) : null,
    requested ? workLines(requested) : null,
  ]);
  const order = orders.find((item) => item.id === requested) ?? null;
  if (history?.error || products?.error) throw Error("No se pudo cargar el control de horas.");
  const initial = order ? history?.data as WorkRead : undefined;
  const rates: Record<string, string> = {};
  if (admin && initial) {
    // Keep the historical rate private and batch long histories into URL-safe reads.
    for (let start = 0; start < initial.sessions.length; start += 80) {
      const ids = initial.sessions.slice(start, start + 80).map((item) => item.id);
      const {data, error} = await client.from("work_session_rates_read")
        .select("work_session_id,hourly_rate_applied").in("work_session_id", ids);
      if (error) throw Error("No se pudo consultar la tarifa histórica.");
      for (const row of data) rates[row.work_session_id] = String(row.hourly_rate_applied);
    }
  }

  return <>
    <div className="page-heading">
      <div>
        <span className="eyebrow">CADA PUNTADA CUENTA</span>
        <h1>Control de horas</h1>
        <p className="muted">Puedes cerrar la página. El reloj sigue contando hasta que lo pauses o finalices.</p>
      </div>
      {order && <Link className="back-link" href={`/pedidos/${order.id}`}><ArrowLeft size={18}/>Volver al pedido</Link>}
    </div>
    {params.order && !order && <p role="alert" className="message">Este pedido no está disponible. Elige otro pedido confirmado.</p>}
    <WorkPanel key={order?.id ?? "own"} initial={initial} order={order} orders={orders}
      lines={products?.lines ?? []} userId={actor.id} admin={admin}
      workers={workers} rates={rates} initialLine={params.line}/>
    {admin && open.length > 0 && <section className="panel timer-team">
      <h2><Users size={22} aria-hidden/>Sesiones abiertas del equipo</h2>
      <div className="order-actions">
        {open.map((session) => <Link key={session.id} className="button secondary" href={`/tiempo?order=${session.order_id}`}>
          {workers.find((worker) => worker.id === session.user_id)?.full_name ?? "Trabajador"}
          {" · "}{orders.find((item) => item.id === session.order_id)?.order_number ?? "Pedido"}
        </Link>)}
      </div>
    </section>}
  </>;
}
