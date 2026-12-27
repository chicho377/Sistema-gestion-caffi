import Link from "next/link";
import { ArrowRight, Plus, Receipt, Tags } from "lucide-react";
import { CollapsibleRow } from "@/components/collapsible-row";
import { LiveFilters } from "@/components/live-filters";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { money, orderLabel } from "@/features/orders/domain";
import { incomeDate, paymentMethods } from "@/features/manual-income/domain";
import type { Expense } from "@/features/expenses/domain";
import { uuid } from "@/features/catalog/schema";
import workshop from "@/features/catalog/workshop.module.css";
import styles from "@/components/money-entry.module.css";

type Filters = { q?: string; status?: string; page?: string; order?: string };
type ExpenseRow = Pick<Expense, "id" | "category_id" | "order_id" | "description" | "expense_date" |
  "amount" | "currency" | "amount_crc" | "status" | "payment_method" | "rate_is_fallback" | "exchange_rate_date">;

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const actor = await requireProfile();
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").slice(0, 120).replace(/[%_,()\\"]/g, "").trim();
  const status = params.status === "valid" || params.status === "voided" ? params.status : "all";
  const page = Math.max(1, Math.min(100000, parseInt(params.page ?? "1") || 1));
  const order = typeof params.order === "string" && uuid.test(params.order) ? params.order : "";
  const filtered = !!(q || status !== "all" || page > 1);
  const client = await createClient();
  let query = client.from("expenses_read").select(
    "id,category_id,order_id,description,expense_date,amount,currency,amount_crc,status,payment_method,rate_is_fallback,exchange_rate_date",
    { count: "exact" },
  );
  if (q) query = query.ilike("description", `%${q}%`);
  if (status !== "all") query = query.eq("status", status);
  if (order) query = query.eq("order_id", order);
  const { data, count, error } = await query.order("expense_date", { ascending: false }).order("id").range((page - 1) * 25, page * 25 - 1);
  if (error) throw Error("No se pudieron cargar los gastos. Intenta nuevamente.");
  const rows = (data ?? []) as ExpenseRow[];

  // Resolver solo las categorías y pedidos de esta página, bajo los permisos del usuario.
  const orderIds = new Set(rows.map(row => row.order_id).filter((id): id is string => !!id));
  if (order) orderIds.add(order);
  const categoryIds = new Set(rows.map(row => row.category_id));
  const [orders, categories] = await Promise.all([
    orderIds.size ? client.from("quotes_read").select("id,order_name,order_number,client_name:client_snapshot->>name").in("id", [...orderIds]) : null,
    categoryIds.size ? client.from("expense_categories").select("id,name").in("id", [...categoryIds]) : null,
  ]);
  if (orders?.error || categories?.error) throw Error("No se pudieron consultar los pedidos y las categorías de los gastos.");
  const names = new Map(orders?.data.map(item => [item.id, orderLabel(item)]));
  const labels = new Map(categories?.data.map(item => [item.id, item.name]));
  const registerHref = order ? `/gastos/nuevo?order=${order}` : "/gastos/nuevo";
  const href = (n: number) => "?" + new URLSearchParams({ q, status, order, page: String(n) });

  return <>
    <div className={workshop.heading}>
      <div>
        {actor.role === "admin" && <Link className={workshop.related} href="/categorias-gastos">
          <Tags size={16} aria-hidden/> Categorías <ArrowRight size={16} aria-hidden/>
        </Link>}
        <h1>{actor.role === "admin" ? "Gastos" : "Mis gastos"}</h1>
      </div>
      <Link className="button primary" href={registerHref}><Plus size={18} aria-hidden/> Registrar gasto</Link>
    </div>
    {order && <div className={workshop.heading}>
      <span>Gastos del pedido · <Link className={workshop.related} href={`/pedidos/${order}`}>{names.get(order) ?? "Consultar pedido"}</Link></span>
      <Link className={workshop.related} href="/gastos">Quitar filtro</Link>
    </div>}
    {(filtered || rows.length > 0) && <LiveFilters className={workshop.filters}>
      <label>Buscar<input type="search" name="q" defaultValue={q} maxLength={120} placeholder="Descripción"/></label>
      <label>Estado<select name="status" defaultValue={status}>
        <option value="all">Todos</option>
        <option value="valid">Válido</option>
        <option value="voided">Anulado</option>
      </select></label>
      {order && <input type="hidden" name="order" value={order}/>}
    </LiveFilters>}
    {!rows.length ? <section className={workshop.empty}>
      <Receipt size={32} aria-hidden/>
      <h2>{filtered ? "Sin coincidencias" : "Todavía no hay gastos"}</h2>
      {filtered ? <>
        <p>Prueba con otra descripción o cambia el estado.</p>
        <Link className="button secondary" href={order ? `/gastos?order=${order}` : "/gastos"}>Quitar filtros</Link>
      </> : <p>{order ? "Registra una compra para este pedido. Puedes asignarla a una pieza específica." :
        "Registra lo que pagaste por materiales, envíos u otros gastos del taller."}</p>}
    </section> : <div className={`catalog-table-wrap ${styles.ledger}`}>
      <table className="catalog-table">
        <thead><tr>
          <th>Gasto</th><th>Fecha</th><th>Método</th><th>Estado</th><th>Monto</th><th><span className="sr-only">Acción</span></th>
        </tr></thead>
        <tbody>{rows.map(row => {
          const badge = <span className="status-pill expense-status" data-status={row.status}>{row.status === "valid" ? "Válido" : "Anulado"}</span>;
          const date = incomeDate(row.expense_date);
          const amount = money(row.amount_crc);
          const original = row.currency === "USD" ? money(row.amount).slice(1) + " USD" : null;
          const previousRate = row.rate_is_fallback && <small>Tasa anterior · {row.exchange_rate_date}</small>;
          const path = `/gastos/${row.id}`;
          return <CollapsibleRow
            key={row.id}
            label={`Detalles de ${row.description}`}
            title={amount}
            badge={badge}
            subtitle={<>
              <span className={styles.preview}>{row.description}</span>
              {original && <>{original} · </>}{date}
              {previousRate}
            </>}
          >
            <td data-label="Categoría">
              <span className="hidden lg:block"><Link className={styles.preview} href={path}>{row.description}</Link></span>
              <small>{labels.get(row.category_id) ?? "Sin identificar"}</small>
              {!order && row.order_id && <Link className={workshop.related} href={`/pedidos/${row.order_id}`}>{names.get(row.order_id) ?? "Consultar pedido"}</Link>}
            </td>
            <td data-summary>{date}</td>
            <td data-label="Método">{paymentMethods[row.payment_method ?? ""] ?? "Sin especificar"}</td>
            <td data-summary>{badge}</td>
            <td data-summary><strong>{amount}</strong>{original && <small>{original}</small>}{previousRate}</td>
            <td><Link className={workshop.related} href={path} aria-label="Ver detalle">Detalle <ArrowRight size={16} aria-hidden/></Link></td>
          </CollapsibleRow>;
        })}</tbody>
      </table>
    </div>}
    {(page > 1 || (count ?? 0) > 25) && <nav className="catalog-pagination" aria-label="Paginación">
      {page > 1 && <Link className="button secondary" href={href(page - 1)}>Anterior</Link>}
      <span>Página {page} · {count ?? 0} registros</span>
      {page * 25 < (count ?? 0) && <Link className="button secondary" href={href(page + 1)}>Siguiente</Link>}
    </nav>}
  </>;
}
