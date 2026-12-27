import { randomUUID } from "node:crypto";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowLeft, History, Plus, Receipt, ShoppingBag, Tags } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/features/catalog/schema";
import { money, orderLabel } from "@/features/orders/domain";
import { incomeDate, paymentMethods } from "@/features/manual-income/domain";
import { type Expense, type ExpenseCategory, type ExpenseFile, fallbackWarning } from "@/features/expenses/domain";
import { expenseLineOptions } from "@/features/expenses/actions";
import { ExpenseForm } from "@/components/expense-form";
import styles from "@/components/money-entry.module.css";
import tools from "@/components/expense-form.module.css";

type ExpenseClient = Awaited<ReturnType<typeof createClient>>;

async function activeCategories(client: ExpenseClient) {
  const rows: ExpenseCategory[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await client.from("expense_categories")
      .select("id,name,description,is_active,revision").eq("is_active", true)
      .order("name").order("id").range(from, from + 499);
    if (error) throw Error("No se pudieron cargar las categorías.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

async function receipts(client: ExpenseClient, id: string) {
  const rows: ExpenseFile[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await client.from("expense_files")
      .select("id,caption,is_active,replaces_id,created_at").eq("expense_id", id)
      .order("created_at").order("id").range(from, from + 499);
    if (error) throw Error("No se pudieron consultar los comprobantes.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

function Receipts({ files }: { files: ExpenseFile[] }) {
  const current = files.filter(file => file.is_active).length;
  return <details className={styles.sheet}>
    <summary><Receipt size={17} aria-hidden/>Comprobantes ({current}) e historial</summary>
    <div className={tools.receipts}>
      {files.map((file, index) => {
        const label = file.caption || "Comprobante " + (index + 1);
        return <a key={file.id} href={`/api/expense-file/${file.id}`} target="_blank" rel="noreferrer">
          <Image unoptimized src={`/api/expense-file/${file.id}`} alt="" width={72} height={72}/>
          <span>
            <strong>{label}</strong>
            <small>{file.is_active ? "Vigente" : "Versión anterior"} · {incomeDate(file.created_at)}</small>
          </span>
        </a>;
      })}
    </div>
  </details>;
}

export default async function ExpenseDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ order?: string | string[] }>;
}) {
  const actor = await requireProfile();
  const { id } = await params;
  const admin = actor.role === "admin";
  const client = await createClient();
  const readOrder = (orderId: string) => client.from("quotes_read")
    .select("id,order_name,order_number,order_date,client_name:client_snapshot->>name")
    .eq("id", orderId).maybeSingle();
  const back = (orderId?: string | null) => <Link className={styles.back} href={orderId ? `/gastos?order=${orderId}` : "/gastos"}>
    <ArrowLeft size={18} aria-hidden/>Volver a {admin ? "gastos" : "mis gastos"}{orderId ? " del pedido" : ""}
  </Link>;

  if (id === "nuevo") {
    const { order } = await searchParams;
    if (order && (typeof order !== "string" || !uuid.test(order))) notFound();
    const [selected, categories] = await Promise.all([
      order ? readOrder(order) : null,
      activeCategories(client),
    ]);
    if (selected?.error) throw Error("No se pudo cargar el pedido. Intenta nuevamente.");
    if (order && !selected?.data) notFound();
    const initialOrder = selected?.data ?? undefined;
    const items = initialOrder ? await expenseLineOptions(initialOrder.id) : undefined;
    if (items?.error) throw Error(items.error);
    return <div className={styles.page}>
      {back(initialOrder?.id)}
      <h1>Nuevo gasto</h1>
      {!categories.length && !admin ?
        <section className={styles.card}>
          <Tags size={28} aria-hidden/>
          <p className={styles.hint}>Pide a Administración que active una categoría para registrar tu gasto.</p>
        </section> :
        <ExpenseForm key={initialOrder?.id ?? "general"} id={randomUUID()} admin={admin}
          newCategoryId={admin ? randomUUID() : undefined} categories={categories} initialOrder={initialOrder} initialLines={items?.lines}/>}
    </div>;
  }

  if (!uuid.test(id)) notFound();
  const { data, error } = await client.from("expenses_read").select("*").eq("id", id).maybeSingle();
  if (error) throw Error("No se pudo cargar el gasto.");
  if (!data) notFound();
  const row = data as Expense;
  const actorIds = [...new Set([row.created_by, row.voided_by, row.rate_provided_by].filter((value): value is string => !!value))];
  const [category, linkedOrder, line, people, categories, files] = await Promise.all([
    client.from("expense_categories").select("name").eq("id", row.category_id).single(),
    row.order_id ? readOrder(row.order_id) : null,
    row.order_item_id ? client.from("order_items").select("product_name_snapshot").eq("id", row.order_item_id).single() : null,
    client.from("profiles").select("id,full_name").in("id", actorIds),
    admin && row.status === "valid" ? activeCategories(client) : [],
    receipts(client, id),
  ]);
  if (category.error) throw Error("No se pudo consultar la categoría histórica.");
  if (linkedOrder?.error || line?.error) throw Error("No se pudo consultar el pedido vinculado.");
  if (people.error) throw Error("No se pudieron consultar los responsables.");
  const person = (key: string | null) => people.data.find(p => p.id === key)?.full_name ?? "Administración";

  return <div className={styles.page}>
    {back(row.order_id)}
    <h1>Detalle de gasto</h1>
    <section className={styles.card} aria-label="Gasto">
      <div className={styles.headline}>
        <strong className={styles.amount}>{money(row.amount_crc)}</strong>
        <span className="status-pill expense-status" data-status={row.status}>{row.status === "valid" ? "Válido" : "Anulado"}</span>
      </div>
      <dl className={styles.facts}>
        {row.currency === "USD" && <div className={styles.wide}>
          <dt>Monto original</dt><dd>{money(row.amount).slice(1)} USD</dd>
        </div>}
        <div className={styles.wide}><dt>Descripción</dt><dd className="whitespace-pre-wrap">{row.description}</dd></div>
        <div className={styles.wide}>
          <dt>Fecha del gasto en Costa Rica</dt><dd>{incomeDate(row.expense_date)}{row.is_historical && " · Histórico"}</dd>
        </div>
        <div><dt>Categoría</dt><dd>{category.data.name}</dd></div>
        <div><dt>Método</dt><dd>{paymentMethods[row.payment_method ?? ""] ?? "Sin especificar"}</dd></div>
        {row.supplier && <div className={styles.wide}><dt>Proveedor</dt><dd>{row.supplier}</dd></div>}
        {row.notes && <div className={styles.wide}><dt>Notas</dt><dd className="whitespace-pre-wrap">{row.notes}</dd></div>}
      </dl>
      {row.order_id && <div>
        <Link className={styles.back} href={`/pedidos/${row.order_id}`}>
          <ShoppingBag size={17} aria-hidden/>{linkedOrder?.data ? orderLabel(linkedOrder.data) : "Consultar pedido vinculado"}
        </Link>
        {line?.data && <p className={styles.hint}>Pieza · {line.data.product_name_snapshot}</p>}
      </div>}
      {row.currency === "USD" && <section className={tools.rate}>
        <h2>Tipo de cambio aplicado</h2>
        <p>{row.exchange_rate_applied} CRC/USD · Fecha real: {row.exchange_rate_date}</p>
        {row.rate_is_fallback && <p className="message">{fallbackWarning}</p>}
        <strong>Origen: {row.rate_origin === "admin_historical" ? "Aporte histórico manual de Administración" : "Proveedor automático"}</strong>
        <p>{row.rate_origin === "admin_historical" ? "Referencia declarada por Admin: " : "Fuente: "}{row.exchange_rate_source}</p>
        {row.rate_override_reason && <p>Aporte de {person(row.rate_provided_by)} · {incomeDate(row.rate_provided_at!)} · {row.rate_override_reason}</p>}
      </section>}
      {row.status === "voided" && <div className="message">
        <strong>Anulado por {person(row.voided_by)} el {incomeDate(row.voided_at!)}</strong>
        <p className="m-0 whitespace-pre-wrap">{row.void_reason}</p>
      </div>}
      {files.length > 0 && <Receipts files={files}/>}
      <details className={styles.sheet}>
        <summary><History size={17} aria-hidden/>Datos de registro</summary>
        <dl className={styles.facts}>
          <div><dt>Registrado por</dt><dd>{person(row.created_by)}</dd></div>
          <div><dt>Ingreso en SIGCA</dt><dd>{incomeDate(row.created_at)}</dd></div>
          {!files.length && <div className={styles.wide}><dt>Comprobantes</dt><dd>Sin adjuntos</dd></div>}
        </dl>
      </details>
    </section>
    {row.status === "valid" ?
      <ExpenseForm key={row.revision} id={id} admin={admin} expense={row} files={files} categories={categories}/> :
      <Link className="button secondary" href={row.order_id ? `/gastos/nuevo?order=${row.order_id}` : "/gastos/nuevo"}>
        <Plus size={18} aria-hidden/>Registrar otro gasto
      </Link>}
  </div>;
}
