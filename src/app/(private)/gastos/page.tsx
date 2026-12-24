import { CollapsibleRow } from "@/components/collapsible-row";
import { LiveFilters } from "@/components/live-filters";
import Link from "next/link";
import { Plus, Receipt, ArrowRight, Tags } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { money, orderLabel } from "@/features/orders/domain";
import { incomeDate } from "@/features/manual-income/domain";
import type { Expense } from "@/features/expenses/domain";
import { uuid } from "@/features/catalog/schema";
export default async function ExpensesPage({searchParams}:{searchParams:Promise<{q?:string;status?:string;page?:string;order?:string}>}) {
  const actor=await requireProfile(); const params=await searchParams;
  const q=(params.q??"").slice(0,120).replace(/[%_,()\\"]/g,"").trim();
  const status=["valid","voided"].includes(params.status??"")?params.status!:"all";
  const page=Math.max(1,Math.min(100000,parseInt(params.page??"1")||1));
  const order=typeof params.order==="string"&&uuid.test(params.order)?params.order:"";
  const client=await createClient();
  let query=client.from("expenses_read").select("*",{count:"exact"});
  if(q)query=query.ilike("description",`%${q}%`);
  if(status!=="all")query=query.eq("status",status);
  if(order)query=query.eq("order_id",order);
  const {data,count,error}=await query.order("expense_date",{ascending:false}).order("id").range((page-1)*25,page*25-1);
  if(error)throw Error("No se pudieron cargar los gastos. Intenta nuevamente.");
  const rows=(data??[]) as Expense[]; const href=(n:number)=>"?"+new URLSearchParams({q,status,order,page:String(n)});
  const orderIds=new Set(rows.map(row=>row.order_id).filter((id):id is string=>!!id));
  if(order)orderIds.add(order);
  const names=new Map<string,string>();
  if(orderIds.size){
    const orders=await client.from("quotes_read").select("id,order_name,order_number,client_name:client_snapshot->>name").in("id",[...orderIds]);
    if(orders.error)throw Error("No se pudieron identificar los pedidos.");
    for(const item of orders.data)names.set(item.id,orderLabel(item));
  }
  const registerHref=order?`/gastos/nuevo?order=${order}`:"/gastos/nuevo";
  return <><div className="page-heading"><div><span className="eyebrow">{actor.role==="admin"?"ADMINISTRACIÓN":"MI ACTIVIDAD"}</span><h1>{actor.role==="admin"?"Gastos":"Mis gastos"}</h1></div><Link className="button primary" href={registerHref}><Plus size={18}/>Registrar gasto</Link></div>
    {order&&<div className="message flex flex-wrap items-center gap-x-3">
      <span className="break-word">Gastos del pedido · <Link className="underline underline-offset-4" href={`/pedidos/${order}`}>{names.get(order)??"Consultar pedido"}</Link></span>
      <Link className="text-link" href="/gastos">Quitar filtro</Link>
    </div>}
    <LiveFilters className="catalog-search panel"><input type="hidden" name="order" value={order}/><label>Buscar descripción<input type="search" name="q" defaultValue={q} maxLength={120}/></label><label>Estado<select name="status" defaultValue={status}><option value="all">Todos</option><option value="valid">Válido</option><option value="voided">Anulado</option></select></label></LiveFilters>
    {!rows.length?<section className="panel empty-catalog"><Receipt size={36}/><h2>{q||status!=="all"?"Sin coincidencias":"Todavía no hay gastos"}</h2><p className="muted">Aquí aparecerán los gastos que puedes consultar.</p></section>:<div className="catalog-table-wrap"><table className="catalog-table"><thead><tr><th>Fecha efectiva</th><th>Descripción</th><th>Original</th><th>Equivalente CRC</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{rows.map(row => {
      const status = <span className="status-pill expense-status" data-status={row.status}>{row.status==="valid"?"Válido":"Anulado"}</span>;
      const date = incomeDate(row.expense_date);
      const original = money(row.amount).slice(1) + " " + row.currency;
      const amount = money(row.amount_crc);
      return <CollapsibleRow
        key={row.id}
        label={`Detalles de ${row.description}`}
        title={row.description}
        badge={status}
        subtitle={<>
          <strong>{amount}</strong> · {date}
          {row.rate_is_fallback && <small>Tasa anterior · {row.exchange_rate_date}</small>}
        </>}
      >
        <td data-label="Fecha" data-summary>{date}</td>
        <td data-label="Descripción" data-summary={order || !row.order_id ? true : undefined}>
          <strong>{row.description}</strong>
          {!order && row.order_id && <Link className="text-link" href={`/pedidos/${row.order_id}`}>{names.get(row.order_id) ?? "Consultar pedido"}</Link>}
          {row.rate_is_fallback && <small>Tasa anterior · {row.exchange_rate_date}</small>}
        </td>
        <td data-label="Original" data-summary={row.currency==="CRC" ? true : undefined}>{original}</td>
        <td data-label="Equivalente" data-summary>{amount}</td>
        <td data-label="Estado" data-summary>{status}</td>
        <td><Link className="button secondary" href={`/gastos/${row.id}`}>Ver detalle<ArrowRight size={16}/></Link></td>
      </CollapsibleRow>;
    })}</tbody></table></div>}
    <nav className="catalog-pagination" aria-label="Paginación">{page>1&&<Link className="button secondary" href={href(page-1)}>Anterior</Link>}<span>Página {page} · {count??0} registros</span>{page*25<(count??0)&&<Link className="button secondary" href={href(page+1)}>Siguiente</Link>}</nav>
    {actor.role==="admin"&&<Link className="button secondary" href="/categorias-gastos"><Tags size={18}/>Administrar categorías de gasto</Link>}
  </>;
}
