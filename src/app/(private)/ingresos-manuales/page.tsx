import Link from "next/link";
import { ArrowRight, Plus, Wallet, X } from "lucide-react";
import { CollapsibleRow } from "@/components/collapsible-row";
import { LiveFilters } from "@/components/live-filters";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { money } from "@/features/orders/domain";
import { incomeTypes, incomeDate, paymentMethods, type ManualIncome } from "@/features/manual-income/domain";
import workshop from "@/features/catalog/workshop.module.css";
import styles from "@/components/money-entry.module.css";

type Filters = { q?: string; status?: string; type?: string; page?: string };

export default async function IncomePage({ searchParams }: { searchParams: Promise<Filters> }) {
  await requireAdmin();
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").slice(0, 120).replace(/[%_,()\\"]/g, "").trim();
  const status = params.status === "valid" || params.status === "voided" ? params.status : "all";
  const type = typeof params.type === "string" && Object.hasOwn(incomeTypes, params.type) ? params.type : "all";
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1") || 1));
  const filtered = !!q || status !== "all" || type !== "all";
  const client = await createClient();
  let query = client.from("manual_income_read")
    .select("id,amount,status,income_date,description,income_type,payment_method", { count: "exact" });
  if (q) query = query.ilike("description", "%" + q + "%");
  if (status !== "all") query = query.eq("status", status);
  if (type !== "all") query = query.eq("income_type", type);
  const { data, count, error } = await query.order("income_date", { ascending: false })
    .order("id").range((page - 1) * 25, page * 25 - 1);
  if (error) throw Error("No se pudieron cargar los ingresos. Intenta nuevamente.");
  const rows = data ?? [];
  const href = (n: number) => "?" + new URLSearchParams({ q, status, type, page: String(n) });
  const showFilters = rows.length > 0 || filtered || page > 1;

  return <>
    <div className={workshop.heading}>
      <div>
        <Link className={workshop.related} href="/pedidos?mode=collect">Cobrar un pedido <ArrowRight size={16}/></Link>
        <h1>Ingresos manuales</h1>
        {showFilters && <p className={styles.hint}>Dinero recibido sin un pedido.</p>}
      </div>
      <Link className="button primary" href="/ingresos-manuales/nuevo"><Plus size={18}/>Registrar ingreso</Link>
    </div>
    {showFilters && <LiveFilters className={workshop.filters}>
      <label>Buscar
        <input type="search" name="q" placeholder="Descripción del ingreso" defaultValue={q} maxLength={120}/>
      </label>
      <label>Estado
        <select name="status" defaultValue={status}>
          <option value="all">Todos</option>
          <option value="valid">Válido</option>
          <option value="voided">Anulado</option>
        </select>
      </label>
      <label>Tipo
        <select name="type" defaultValue={type}>
          <option value="all">Todos</option>
          {Object.entries(incomeTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </LiveFilters>}
    {!rows.length ? (
      <section className={workshop.empty}>
        <Wallet size={32} aria-hidden/>
        <h2>{showFilters ? "Sin coincidencias" : "Todavía no hay ingresos manuales"}</h2>
        {showFilters ? <>
          <p>Busca otra descripción o vuelve a ver todos los ingresos.</p>
          <Link className="button secondary" href="/ingresos-manuales">Quitar filtros</Link>
        </> : <p>Aquí van las ventas sin pedido, como una tarjeta o un sticker. Los cobros de pedidos se guardan al registrar el pago.</p>}
      </section>
    ) : (
      <div className={"catalog-table-wrap " + styles.ledger}>
        {filtered && <Link className={workshop.related} href="/ingresos-manuales"><X size={16}/>Quitar filtros</Link>}
        <table className="catalog-table" aria-label="Ingresos manuales">
          <thead><tr>
            <th>Descripción y tipo</th><th>Fecha</th><th>Método</th><th>Estado</th><th>Monto</th><th>Acción</th>
          </tr></thead>
          <tbody>{rows.map(row => <IncomeRow key={row.id} row={row}/>)}</tbody>
        </table>
      </div>
    )}
    {(page > 1 || (count ?? 0) > 25) && <nav className="catalog-pagination" aria-label="Paginación">
      {page > 1 && <Link className="button secondary" href={href(page - 1)}>Anterior</Link>}
      <span>Página {page} · {count ?? 0} registros</span>
      {page * 25 < (count ?? 0) && <Link className="button secondary" href={href(page + 1)}>Siguiente</Link>}
    </nav>}
  </>;
}

type ListEntry = Pick<ManualIncome, "id" | "amount" | "status" | "income_date" | "description" | "income_type" | "payment_method">;

function IncomeRow({ row }: { row: ListEntry }) {
  const state = <span className="status-pill expense-status" data-status={row.status}>
    {row.status === "valid" ? "Válido" : "Anulado"}
  </span>;
  const type = incomeTypes[row.income_type ?? ""] ?? "Sin clasificación";
  const date = incomeDate(row.income_date);
  const amount = money(row.amount);
  const description = row.description || type;
  const path = "/ingresos-manuales/" + row.id;

  return <CollapsibleRow
    label={"Detalles de " + (row.description?.slice(0, 80) || type) + " · " + amount}
    title={amount}
    badge={state}
    subtitle={<><span className={styles.preview}>{description}</span>{date}</>}
  >
    <td data-label="Tipo" data-summary={!row.description || undefined}>
      <span className="hidden lg:block"><Link className={styles.preview} href={path}>{description}</Link></span>
      {row.description && <small>{type}</small>}
    </td>
    <td data-label="Fecha" data-summary>{date}</td>
    <td data-label="Método">{paymentMethods[row.payment_method ?? ""] ?? "Sin especificar"}</td>
    <td data-label="Estado" data-summary>{state}</td>
    <td data-label="Monto" data-summary><strong>{amount}</strong></td>
    <td>
      <Link className={workshop.related} href={path}>
        Detalle <ArrowRight size={16}/>
      </Link>
    </td>
  </CollapsibleRow>;
}
