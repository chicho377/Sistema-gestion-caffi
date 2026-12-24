import { CollapsibleRow } from "@/components/collapsible-row";
import { LiveFilters } from "@/components/live-filters";
import {randomUUID} from "node:crypto";
import Link from "next/link";
import {requireAdmin} from "@/lib/auth";
import {createClient} from "@/lib/supabase/server";
import {uuid} from "@/features/catalog/schema";
import {ExpenseCategoryForm} from "@/components/expense-category-form";
import type {ExpenseCategory} from "@/features/expenses/domain";
export default async function ExpenseCategories({searchParams}:{searchParams:Promise<{edit?:string;q?:string;page?:string}>}){
  await requireAdmin();const params=await searchParams;const client=await createClient();
  const q=(params.q??"").slice(0,100).replace(/[%_,()\\"]/g,"").trim();const page=Math.max(1,Math.min(100000,parseInt(params.page??"1")||1));
  let query=client.from("expense_categories").select("id,name,description,is_active,revision",{count:"exact"});if(q)query=query.ilike("name",`%${q}%`);
  const {data,count,error}=await query.order("name").order("id").range((page-1)*25,page*25-1);if(error)throw Error("No se pudieron cargar las categorías.");
  let selected:ExpenseCategory|undefined;
  if(params.edit&&uuid.test(params.edit)){const result=await client.from("expense_categories").select("id,name,description,is_active,revision").eq("id",params.edit).single();if(result.error)throw Error("Categoría no disponible.");selected=result.data;}
  const href = (n: number) => "/categorias-gastos?" + new URLSearchParams({q,page:String(n)});
  return <>
    <Link href="/gastos" className="text-link">Volver a gastos</Link>
    <div className="page-heading">
      <h1>Categorías de gasto</h1>
      <ExpenseCategoryForm id={randomUUID()} />
    </div>
    {selected && <ExpenseCategoryForm key={selected.id} id={selected.id} category={selected} closeHref={href(page)} />}
    <LiveFilters className="catalog-search panel">
      <label>Buscar categoría<input type="search" name="q" defaultValue={q} maxLength={100}/></label>
    </LiveFilters>
    {!data?.length ? <p className="message">No hay categorías que coincidan con la búsqueda.</p> :
      <div className="catalog-table-wrap">
        <table className="catalog-table">
          <thead><tr><th>Nombre</th><th>Descripción</th><th>Estado</th><th>Acción</th></tr></thead>
          <tbody>{data.map(row => {
            const status = <span className="status-pill" data-inactive={!row.is_active}>{row.is_active?"Activa":"Inactiva"}</span>;
            return <CollapsibleRow key={row.id} title={row.name} label={`Detalles de ${row.name}`} badge={status}>
              <td data-label="Nombre" data-summary>{row.name}</td>
              <td data-label="Descripción">{row.description||"Sin descripción"}</td>
              <td data-label="Estado" data-summary>{status}</td>
              <td><ExpenseCategoryForm id={row.id} category={row}/></td>
            </CollapsibleRow>;
          })}</tbody>
        </table>
      </div>}
    <nav className="catalog-pagination" aria-label="Paginación">
      {page>1 && <Link href={href(page-1)}>Anterior</Link>}
      <span>Página {page} · {count??0} categorías</span>
      {page*25<(count??0) && <Link href={href(page+1)}>Siguiente</Link>}
    </nav>
  </>;
}
