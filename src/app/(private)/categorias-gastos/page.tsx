import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowLeft, Tags } from "lucide-react";
import { CollapsibleRow } from "@/components/collapsible-row";
import { LiveFilters } from "@/components/live-filters";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/features/catalog/schema";
import { ExpenseCategoryForm } from "@/components/expense-category-form";
import type { ExpenseCategory } from "@/features/expenses/domain";
import workshop from "@/features/catalog/workshop.module.css";
import styles from "@/components/money-entry.module.css";

type Params = { edit?: string; q?: string; page?: string; state?: string };

export default async function ExpenseCategories({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const params = await searchParams;
  const client = await createClient();
  const q = (typeof params.q === "string" ? params.q : "").slice(0, 100).replace(/[%_,()\\"]/g, "").trim();
  const state = params.state === "active" || params.state === "inactive" ? params.state : "all";
  const page = Math.max(1, Math.min(100000, parseInt(params.page ?? "1") || 1));
  const filtered = !!(q || state !== "all" || page > 1);
  let query = client.from("expense_categories").select("id,name,description,is_active,revision", { count: "exact" });
  if (q) query = query.ilike("name", `%${q}%`);
  if (state !== "all") query = query.eq("is_active", state === "active");
  const { data, count, error } = await query.order("name").order("id").range((page - 1) * 25, page * 25 - 1);
  if (error) throw Error("No se pudieron cargar las categorías.");
  let selected: ExpenseCategory | undefined;
  if (typeof params.edit === "string" && uuid.test(params.edit)) {
    const result = await client.from("expense_categories").select("id,name,description,is_active,revision").eq("id", params.edit).single();
    if (result.error) throw Error("Categoría no disponible.");
    selected = result.data;
  }
  const href = (n: number) => "/categorias-gastos?" + new URLSearchParams({ q, state, page: String(n) });
  return <>
    <div className={workshop.heading}>
      <div>
        <Link href="/gastos" className={workshop.related}><ArrowLeft size={16} aria-hidden/> Volver a gastos</Link>
        <h1>Categorías de gasto</h1>
      </div>
      <ExpenseCategoryForm id={randomUUID()}/>
    </div>
    {selected && <ExpenseCategoryForm key={selected.id} id={selected.id} category={selected} closeHref={href(page)}/>}
    {(filtered || !!data?.length) && <LiveFilters className={workshop.filters}>
      <label>Buscar categoría<input type="search" name="q" defaultValue={q} maxLength={100} placeholder="Nombre"/></label>
      <label>Estado<select name="state" defaultValue={state}>
        <option value="all">Todas</option>
        <option value="active">Activas</option>
        <option value="inactive">Inactivas</option>
      </select></label>
    </LiveFilters>}
    {!data?.length ? <section className={workshop.empty}>
      <Tags size={32} aria-hidden/>
      <h2>{filtered ? "Sin coincidencias" : "Crea tu primera categoría"}</h2>
      {filtered ? <Link className="button secondary" href="/categorias-gastos">Quitar filtros</Link> :
        <p>Agrupa tus gastos por tipo, por ejemplo, materiales, empaques y envíos.</p>}
    </section> : <div className={`catalog-table-wrap ${workshop.list}`}>
      <table className="catalog-table">
        <thead><tr><th>Nombre</th><th>Descripción</th><th>Estado</th><th><span className="sr-only">Acción</span></th></tr></thead>
        <tbody>{data.map(row => {
          const status = <span className="status-pill" data-inactive={!row.is_active}>{row.is_active ? "Activa" : "Inactiva"}</span>;
          return <CollapsibleRow key={row.id} title={row.name} label={`Detalles de ${row.name}`} badge={status}>
            <td data-summary><strong>{row.name}</strong></td>
            <td data-label="Descripción" data-summary={row.description ? undefined : true}>
              {row.description ? <span className={styles.preview}>{row.description}</span> : "Sin descripción"}
            </td>
            <td data-summary>{status}</td>
            <td><div className={workshop.rowActions}><ExpenseCategoryForm id={row.id} category={row}/></div></td>
          </CollapsibleRow>;
        })}</tbody>
      </table>
    </div>}
    {(page > 1 || (count ?? 0) > 25) && <nav className="catalog-pagination" aria-label="Paginación">
      {page > 1 && <Link className="button secondary" href={href(page - 1)}>Anterior</Link>}
      <span>Página {page} · {count ?? 0} categorías</span>
      {page * 25 < (count ?? 0) && <Link className="button secondary" href={href(page + 1)}>Siguiente</Link>}
    </nav>}
  </>;
}
