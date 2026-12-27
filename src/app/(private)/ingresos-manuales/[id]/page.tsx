import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, History, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/features/catalog/schema";
import { money } from "@/features/orders/domain";
import { incomeDate, incomeTypes, paymentMethods, type ManualIncome } from "@/features/manual-income/domain";
import { ManualIncomeForm } from "@/components/manual-income-form";
import styles from "@/components/money-entry.module.css";

export default async function IncomeDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const back = <Link className={styles.back} href="/ingresos-manuales">
    <ArrowLeft size={18}/>Ingresos manuales
  </Link>;

  if (id === "nuevo") return (
    <div className={styles.page}>
      {back}
      <div>
        <h1>Ingreso sin pedido</h1>
        <Link className={styles.back} href="/pedidos?mode=collect">Cobrar un pedido <ArrowRight size={16}/></Link>
      </div>
      <ManualIncomeForm id={randomUUID()}/>
    </div>
  );

  if (!uuid.test(id)) notFound();
  const client = await createClient();
  const { data, error } = await client.from("manual_income_read").select("*").eq("id", id).maybeSingle();
  if (error) throw Error("No se pudo cargar el ingreso.");
  if (!data) notFound();
  const row = data as ManualIncome;
  const actorIds = [...new Set([row.created_by, row.voided_by].filter((x): x is string => !!x))];
  const [history, actors] = await Promise.all([
    client.from("audit_log").select("id,action,user_id,created_at,reason")
      .eq("entity_type", "manual_income").eq("entity_id", id).order("created_at").limit(10),
    client.from("profiles").select("id,full_name").in("id", actorIds),
  ]);
  if (history.error) throw Error("No se pudo cargar el historial.");
  if (actors.error) throw Error("No se pudieron cargar los responsables.");
  const actorName = (key: string) => actors.data.find(actor => actor.id === key)?.full_name ?? key;
  const amount = money(row.amount);

  return (
    <div className={styles.page}>
      {back}
      <h1>Detalle de ingreso</h1>
      <section className={styles.card} aria-label="Ingreso sin pedido">
        <div className={styles.headline}>
          <strong className={styles.amount}>{amount}</strong>
          <span className="status-pill expense-status" data-status={row.status}>
            {row.status === "valid" ? "Válido" : "Anulado"}
          </span>
        </div>
        <dl className={styles.facts}>
          <div className={styles.wide}>
            <dt>Descripción</dt>
            <dd className="whitespace-pre-wrap">{row.description || "Sin descripción"}</dd>
          </div>
          <div className={styles.wide}>
            <dt>Fecha de ingreso · Hora de Costa Rica</dt>
            <dd>{incomeDate(row.income_date)}{row.is_historical && " · Histórico"}</dd>
          </div>
          <div><dt>Tipo</dt><dd>{incomeTypes[row.income_type ?? ""] ?? "Sin clasificación"}</dd></div>
          <div><dt>Método</dt><dd>{paymentMethods[row.payment_method ?? ""] ?? "Sin especificar"}</dd></div>
        </dl>
        {row.status === "voided" && <div className="message">
          <strong>Anulado por {actorName(row.voided_by!)} el {incomeDate(row.voided_at!)}</strong>
          <p className="m-0 whitespace-pre-wrap">{row.void_reason}</p>
        </div>}
        <details className={styles.sheet}>
          <summary><History size={17}/>Historial del ingreso</summary>
          <ol className="order-history">
            {history.data.map(event => (
              <li key={event.id}>
                <strong>{event.action === "manual_income.created" ? "Ingreso registrado" : "Ingreso anulado"}</strong>
                <span>{incomeDate(event.created_at)} · {actorName(event.user_id)}</span>
                {event.reason && <p className="whitespace-pre-wrap">{event.reason}</p>}
              </li>
            ))}
            {!history.data.length && <li>Registrado por {actorName(row.created_by)} el {incomeDate(row.created_at)}</li>}
          </ol>
        </details>
      </section>
      {row.status === "valid" ? (
        <ManualIncomeForm id={id} voidAmount={amount}/>
      ) : (
        <Link className="button secondary" href="/ingresos-manuales/nuevo"><Plus size={18}/>Registrar otro ingreso</Link>
      )}
    </div>
  );
}
