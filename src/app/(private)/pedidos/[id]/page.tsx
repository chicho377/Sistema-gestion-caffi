import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, ChevronRight, Clock3, Eye, History, Images, MapPin, PackageOpen, Pencil, ReceiptText, Truck } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/features/catalog/schema";
import { QuoteForm, QuoteFiles } from "@/components/quote-form";
import { ActionDialog } from "@/components/action-dialog";
import { deliveryNames, money, businessDate, pieceLabel, type Quote, type QuoteLine, type ClientOption, type ProductOption, type QuoteFile } from "@/features/orders/domain";
import { OrderEditor, OrderHistory, OrderOperations } from "@/components/order-operations";
import { OrderTimer } from "@/components/work-timer";
import styles from "./detail.module.css";
import { orderStates, type Payment, type PaymentSummary, type OrderEvent } from "@/features/orders/domain";
import { QuoteAlert } from "@/features/orders/alert";
export default async function QuotePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ client?: string }>;
}) {
  const actor = await requireProfile(); const { id } = await params; const fresh = id === "nuevo";
  if (!fresh && !uuid.test(id)) notFound();
  const client = await createClient(); const today = businessDate();
  let order: Quote = { id: randomUUID(), client_id: "", client_snapshot: { name: "" }, order_date: today, requested_delivery_date: today, production_status: "quote", subtotal: "0", discount_amount: "0", total: "0", notes: "", revision: 0, created_at: "", cancel_reason: null };
  let lines: QuoteLine[] = []; let files: QuoteFile[] = [];
  async function children<T extends object>(table: string, columns: string, descending = false) {
    const result: T[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client.from(table).select(columns).eq("order_id", id)
        .order("created_at", { ascending: !descending }).order("id").range(offset, offset + 499);
      if (error) throw Error("No se pudo cargar el detalle completo del pedido.");
      result.push(...(data ?? []) as unknown as T[]);
      if (!data || data.length < 500) return result;
    }
  }
  if (!fresh) {
    const [header, items, images] = await Promise.all([
      client.from("quotes_read").select("*").eq("id", id).maybeSingle(),
      children<QuoteLine>("quote_items_read", "*"),
      children<QuoteFile>("order_files", "id,caption,is_active,created_at,replaces_id", true)]);
    if (header.error) throw Error("No se pudo cargar el pedido.");
    if (!header.data) notFound(); order = header.data as Quote;
    lines = items.map((line) => ({ ...line, quantity: String(line.quantity) })) as QuoteLine[];
    files = images;
  }
  let summary: PaymentSummary | null = null; let payments: Payment[] = []; const history: OrderEvent[] = []; let defaultDeposit = "";
  if (!fresh) {
    const [financial, paid, deposit] = await Promise.all([client.from("order_payment_summary").select("*").eq("order_id", id).single(), children<Payment>("payments_read", "*", true), client.rpc("order_deposit_default")]);
    if (financial.error || deposit.error) throw Error("No se pudo cargar la información financiera del pedido.");
    summary = financial.data; payments = paid; defaultDeposit = deposit.data;
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client.rpc("order_history", { target: id }).range(offset, offset + 499);
      if (error) throw Error("No se pudo cargar el historial operativo.");
      history.push(...data as OrderEvent[]); if (data.length < 500) break;
    }
  }
  // Lectura comercial paginada: nunca cargar costos de materiales ni truncar silenciosamente opciones.
  async function options<T>(table: string, columns: string) {
    const result: T[] = [];
    for (let offset=0;;offset+=500) {
      const { data, error } = await client.from(table).select(columns).order("name").order("id").range(offset,offset+499);
      if (error) throw Error("No se pudieron cargar los clientes o productos.");
      result.push(...(data ?? []) as T[]); if (!data || data.length<500) return result;
    }
  }
  const [clients, products] = await Promise.all([options<ClientOption>("clients","id,name,is_active"),options<ProductOption>("quote_products_read","id,name,sku,description,base_price,is_active")]);
  if (fresh) {
    const { client: selected } = await searchParams;
    if (selected && clients.some(c => c.id === selected && c.is_active)) order.client_id = selected;
  }
  const admin = actor.role === "admin";
  const form = (
    <QuoteForm key={fresh ? `new-${order.client_id}` : `${order.id}-${order.revision}`}
      order={order} initialLines={lines} clients={clients} products={products} admin={admin} today={today}
      hasValidPayments={payments.some(p => p.status === "valid")} />
  );
  const back = <Link className={styles.back} href="/pedidos"><ArrowLeft size={18}/>Volver a pedidos</Link>;
  if (fresh) return (
    <>
      <header className={styles.header}>
        {back}
        <h1>Nuevo pedido</h1>

      </header>
      {form}
    </>
  );

  const state = order.production_status;
  const pieces = lines.filter(line => line.id !== order.delivery_item_id);
  const fee = lines.find(line => line.id === order.delivery_item_id && line.is_active);
  const active = pieces.filter(line => line.is_active);
  const title = order.order_number ?? (state === "cancelled" ? "Cotización cancelada" : "Cotización");
  const editorTitle = state === "cancelled" ? "Ver detalle del pedido" : state === "quote" ? "Editar cotización" : "Editar pedido";
  const fileCount = files.filter(file => file.is_active).length;
  const delivery = new Intl.DateTimeFormat("es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(order.requested_delivery_date));
  const item = (line: QuoteLine) => (
    <li key={line.id}>
      <strong>{line.quantity} × {pieceLabel(line)}</strong>
      {line.customization && <p>{line.customization}</p>}
      {line.notes && <p>{line.notes}</p>}
    </li>
  );
  return (
    <div className={styles.detail}>
      <header className={styles.header}>
        <div className={styles.row}>
          {back}
          <span className={styles.status} data-state={state}>{orderStates[state]}</span>
        </div>
        <div className={styles.title}>
          <h1>{order.order_name || title}{order.order_name && order.order_number && <small>{order.order_number}</small>}</h1>
          <ActionDialog key={order.revision} title={editorTitle} wide className={styles.pencil}
            trigger={state === "cancelled" ? <Eye size={18}/> : <Pencil size={18}/>}>
            <OrderEditor order={order} admin={admin}>{form}</OrderEditor>
          </ActionDialog>
        </div>
        <div className={styles.row}>
          <Link className={styles.customer} href={`/clientes/${order.client_id}`}>
            {order.client_snapshot.name}<ChevronRight size={16}/>
          </Link>
          <div className={styles.delivery}>
            <span><CalendarDays size={16} aria-hidden/>Fecha solicitada <time dateTime={order.requested_delivery_date}>{delivery}</time></span>
            {(order.quoted_delivery_type || fee) && <span>
              {order.quoted_delivery_type === "shipping" ? <Truck size={16} aria-hidden/> : <MapPin size={16} aria-hidden/>}
              {order.quoted_delivery_type ? deliveryNames[order.quoted_delivery_type] : "Entrega"}
              {fee && <strong>{money(fee.unit_price)}</strong>}
            </span>}
          </div>
        </div>
        <QuoteAlert date={order.requested_delivery_date} status={state} today={today}/>
        {active.length > 0 && <ul className={styles.items}>{active.slice(0, 2).map(item)}</ul>}
        {active.length > 2 && <details>
          <summary>Ver el resto del pedido ({active.length - 2})</summary>
          <ul className={styles.items}>{active.slice(2).map(item)}</ul>
        </details>}
        {order.notes && <p className={styles.notes}>{order.notes}</p>}
        {order.cancel_reason && <p className="message">
          <strong>Motivo de cancelación</strong> · {order.cancel_reason}
        </p>}
      </header>

      {summary && <OrderOperations key={order.id + "-operations-" + order.revision}
        order={order} summary={summary} payments={payments} admin={admin} defaultDeposit={defaultDeposit} hasItems={active.length > 0}>
        {state === "in_production" && (
          <div id="tiempo" className={styles.timer}>
            <OrderTimer orderId={id} lines={pieces.map(line => ({id:line.id, product_name_snapshot:pieceLabel(line), is_active:line.is_active}))} userId={actor.id} admin={admin}/>
          </div>
        )}
      </OrderOperations>}

      <div className={styles.resources}>
        <ActionDialog title="Fotos y referencias" label={`Fotos y referencias (${fileCount})`}
          className={styles.resource} trigger={<><Images size={18}/>Fotos{fileCount > 0 && <span>{fileCount}</span>}</>}>
          <QuoteFiles id={id} files={files} editable={state !== "cancelled"}/>
        </ActionDialog>
        <ActionDialog title="Historial del pedido" className={styles.resource} trigger={<><History size={18}/>Historial</>}>
          <OrderHistory history={history} order={order} deposit={summary?.deposit_required_amount}/>
          {order.confirmed_at && active.length > 0 && (
            <details className={styles.hours}>
              <summary><Clock3 size={17}/>Horas por pieza</summary>
              {active.map(line => (
                <Link className="text-link" key={line.id} href={`/tiempo?order=${id}&line=${line.id}`}>
                  {pieceLabel(line)}
                </Link>
              ))}
            </details>
          )}
          <p className="muted small">Referencia interna · {id}</p>
        </ActionDialog>
      </div>
      <nav className={styles.tools} aria-label="En este pedido">
        <Link href={`/inventario/operaciones?order=${id}`} aria-label="Materiales: consumos y devoluciones">
          <PackageOpen size={18}/>Materiales
        </Link>
        <Link href={`/gastos?order=${id}`} aria-label={admin ? "Gastos del pedido" : "Mis gastos"}>
          <ReceiptText size={18}/>{admin ? "Gastos" : "Mis gastos"}
        </Link>
      </nav>
    </div>
  );
}
