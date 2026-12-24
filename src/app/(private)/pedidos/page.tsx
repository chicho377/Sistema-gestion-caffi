import Link from "next/link";
import { Plus, Search, ClipboardList, Wallet, X } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { businessDate, orderStates } from "@/features/orders/domain";
import { uuid } from "@/features/catalog/schema";
import { DailyOrders, dailyColumns, type DailyOrder } from "@/components/daily-orders";

type Filters = {q?:string; state?:string; mode?:string; client?:string; page?:string};
const open = ["quote","confirmed","in_production","ready"];
const collectible = ["confirmed","in_production","ready","delivered"];
const options = {all:"Todos los estados",open:"Por entregar",late:"Atrasados",...orderStates};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Filters> }) {
  await requireProfile();
  const params = await searchParams;
  const text = (value: unknown) => typeof value === "string" ? value : "";
  const q = text(params.q).slice(0,120).replace(/[%_,()\\"]/g, "").trim();
  const collect = params.mode === "collect";
  const person = uuid.test(text(params.client)) ? text(params.client) : "";
  const states = Object.entries(options).filter(([key])=>!collect || key==="all" || collectible.includes(key));
  const state = states.find(([key])=>key===params.state)?.[0] ?? "all";
  const page = Math.max(1,Math.min(100000,parseInt(text(params.page))||1));
  const client = await createClient();
  let query = client.from("quotes_read").select(dailyColumns+",total", { count:"exact" });
  if (q) query = query.or(`order_name.ilike.%${q}%,client_snapshot->>name.ilike.%${q}%,notes.ilike.%${q}%,order_number.ilike.%${q}%`);
  if (person) query = query.eq("client_id", person);
  if (state === "open" || state === "late") {
    query=query.in("production_status",open).order("requested_delivery_date");
    if (state==="late") query=query.lt("requested_delivery_date",businessDate());
  } else if (state !== "all") query = query.eq("production_status",state);
  else if (collect) query=query.in("production_status",collectible);
  const {data,count,error}=await query.order("created_at",{ascending:false}).order("id").range((page-1)*25,page*25-1);
  if (error) throw Error("No se pudieron cargar los pedidos. Intenta nuevamente.");
  const rows=(data??[]) as unknown as DailyOrder[];
  const ids=rows.filter(row=>collectible.includes(row.production_status)).map(r=>r.id);
  const balances:Record<string,string>={};
  if(ids.length) {
    const result=await client.from("order_payment_summary").select("order_id,balance").in("order_id",ids);
    if(result.error) throw Error("No se pudieron consultar los saldos.");
    for (const row of result.data) balances[row.order_id]=row.balance;
  }
  function href(n:number, filter=state, mode=collect) {
    const search=new URLSearchParams({state:filter});
    if(mode) search.set("mode","collect");
    if(q) search.set("q",q);
    if(person) search.set("client",person);
    if(n>1) search.set("page",String(n));
    return "/pedidos?"+search;
  }
  const filtered = q || state!=="all" || person || collect || page>1;
  return <>
    <div className="page-heading orders-heading">
      <div><h1>{collect?"Cobrar un pedido":"Pedidos"}</h1>
        {collect && <p className="muted">Elige «Registrar pago» en el pedido con saldo.</p>}
      </div>
      <Link className="button primary" href={"/pedidos/nuevo"+(person?"?client="+person:"")}><Plus size={18}/>Nuevo pedido</Link>
    </div>
    <section className="orders-book panel">
      <form className="order-finder" key={href(1)}>
        {collect && <input type="hidden" name="mode" value="collect"/>}
        {person && <input type="hidden" name="client" value={person}/>}
        <label>Buscar pedido o cliente<input type="search" name="q" maxLength={120} defaultValue={q} placeholder="Nombre, número o nota"/></label>
        <label>Estado<select name="state" defaultValue={state}>{states.map(([value,label])=>
          <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="button secondary" aria-label="Buscar"><Search size={18} aria-hidden/><span>Buscar</span></button>
      </form>
      <nav className="order-filters" aria-label="Vistas de pedidos">
        {([["all","Todos"],["open","Por entregar"],["quote","Cotizaciones"]] as const).map(([key,title])=>
          <Link key={key} aria-current={!collect && key===state?"page":undefined} href={href(1,key,false)}>{title}</Link>)}
        <Link aria-current={collect?"page":undefined} href={href(1,"all",true)}><Wallet size={16}/>Cobrar</Link>
        {filtered && <Link className="clear-orders" href="/pedidos"><X size={16}/>Quitar filtros</Link>}
      </nav>
      {person && <p className="muted">Solo pedidos {rows.length?"de "+rows[0].client_snapshot.name:"del cliente seleccionado"}</p>}
      {!rows.length ? <div className="agenda-empty">
        <ClipboardList size={36}/>
        <h2>{filtered ? "Sin coincidencias" : "Aún no hay pedidos"}</h2>
        <p>{filtered ? "Prueba otro nombre o quita los filtros." : "Pulsa «Nuevo pedido» para guardar tu primera cotización."}</p>
      </div> : <DailyOrders rows={rows} balances={balances}/>}
    </section>
    {!!count && <nav className="catalog-pagination" aria-label="Paginación">
      {page>1 && <Link className="button secondary" href={href(page-1)}>Anterior</Link>}
      <span>Página {page} · {count} {count===1?"registro":"registros"}</span>
      {page*25<count && <Link className="button secondary" href={href(page+1)}>Siguiente</Link>}
    </nav>}
  </>;
}
