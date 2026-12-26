import { ArrowLeft, ArrowRight, History, PackagePlus, RotateCcw, Scissors, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CollapsibleRow } from "@/components/collapsible-row";
import { uuid } from "@/features/catalog/schema";
import styles from "@/features/catalog/workshop.module.css";
import { movementLabels } from "@/features/inventory/operation-types";
import { quantity, hasQuantity, stockLabel, valuation } from "@/features/inventory/presentation";
import { orderLabel } from "@/features/orders/domain";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type Order = {
  id: string; order_name: string | null; client_name: string | null;
  order_number: string | null; production_status: string;
};

export default async function MaterialHistory({params,searchParams}:{
  params: Promise<{id:string}>; searchParams: Promise<{page?:string}>;
}) {
  const actor = await requireProfile();
  const admin = actor.role === "admin";
  const {id} = await params;
  if (!uuid.test(id)) notFound();
  const client = await createClient();
  const page = Math.max(1,Math.min(100000,Math.trunc(Number((await searchParams).page))||1));
  const material = await client.from("inventory_stock_read")
    .select("id,name,code,stock,min_stock,unit,is_active,low_stock").eq("id",id).maybeSingle();
  if (material.error) return <p role="alert">No se pudo consultar el material.</p>;
  if (!material.data) notFound();
  const m = material.data;
  const [movements, cost] = await Promise.all([
    client.from("inventory_operations_read")
      .select("id,movement_type,quantity,unit_snapshot,effective_at,created_at,stock_before,stock_after,order_id,returnable_quantity",{count:"exact"})
      .eq("material_id",id).order("effective_at",{ascending:false}).order("created_at",{ascending:false})
      .order("id").range((page-1)*25,page*25-1),
    admin ? client.from("inventory_valuations_read").select("value_crc,average_unit_cost_crc")
      .eq("material_id",id).maybeSingle() : null,
  ]);
  const ids = Array.from(new Set(movements.data?.flatMap(row=>row.order_id ? [row.order_id] : [])));
  const orders = new Map<string, Order>();
  const linked = ids.length ? await client.from("quotes_read")
    .select("id,order_name,order_number,client_name:client_snapshot->>name,production_status").in("id",ids) : null;
  for (const order of linked?.data ?? []) orders.set(order.id,order);
  const operations = "/inventario/operaciones?material=" + id;
  return <>
    <header className={styles.heading}>
      <div>
        <Link href="/inventario" className={styles.related}><ArrowLeft size={16}/>Inventario</Link>
        <h1>{m.name}</h1>
        <Link href={"/materiales/"+id} className={styles.related}>{m.code} · Ver ficha <ArrowRight size={16}/></Link>
      </div>
      {admin && m.is_active && <Link className="button primary" href={"/inventario/nueva?material="+id}>
        <PackagePlus size={18}/>Registrar entrada
      </Link>}
    </header>
    <section className={styles.summary} aria-label="Existencias actuales">
      <dl className={styles.balance}>
        <div><dt>Disponible</dt><dd>{quantity(m.stock)} {m.unit}</dd></div>
        <div><dt>Mínimo</dt><dd>{quantity(m.min_stock)} {m.unit}</dd></div>
        <div><dt>{m.is_active ? "Activo" : "Inactivo"}</dt><dd>
          <span className={styles.level} data-low={m.low_stock}>
            {m.low_stock && <TriangleAlert size={16}/>}{stockLabel(m.stock,m.low_stock)}
          </span>
        </dd></div>
      </dl>
      {cost?.error ? <p role="alert">No se pudo consultar la valoración.</p> : cost?.data &&
        <details><summary>Valor en inventario · {valuation(cost.data.value_crc)}</summary>
          <dl className={styles.balance}>
            <div><dt>Valor total en CRC</dt><dd>{quantity(cost.data.value_crc)}</dd></div>
            <div><dt>Promedio en CRC por {m.unit}</dt>
              <dd>{cost.data.average_unit_cost_crc == null ? "Sin existencias" : quantity(cost.data.average_unit_cost_crc)}</dd>
            </div>
          </dl>
        </details>}
    </section>
    <nav className={styles.actions} aria-label="Registrar movimiento">
      {hasQuantity(m.stock) && <Link href={operations}><Scissors size={16}/>Usar material</Link>}
      <Link href={operations+"&action=return"}><RotateCcw size={16}/>Devolver</Link>
    </nav>
    <div className={styles.sectionTitle}>
      <h2>Movimientos</h2>
      <Link href={operations+"#historial"} className={styles.related}><History size={16}/>Historial completo</Link>
    </div>
    {linked?.error && <p role="alert">No se pudieron consultar los pedidos asociados. Intenta recargar.</p>}
    {movements.error ? <p role="alert" className="message error">No se pudo consultar el historial.</p>
      : !movements.data?.length ? <p className="message">{page>1 ? "No hay más movimientos." :
        "Sin movimientos registrados." + (admin && m.is_active ? " Registra el saldo inicial o tu primera compra." : "")}</p>
      : <div className={"catalog-table-wrap " + styles.list}>
        <table className="catalog-table">
          <thead><tr><th>Fecha en Costa Rica</th><th>Tipo</th><th>Cantidad</th><th>Antes y después</th><th>Pedido</th></tr></thead>
          <tbody>{movements.data.map(row => {
            const date = new Date(row.effective_at).toLocaleString("es-CR",{
              timeZone:"America/Costa_Rica", dateStyle:"medium", timeStyle:"short",
            });
            const type = movementLabels[row.movement_type];
            const sign = ["consumption","adjustment_negative","entry_reversal"].includes(row.movement_type) ? "−" : "+";
            const amount = sign + quantity(row.quantity) + " " + row.unit_snapshot;
            const order = orders.get(row.order_id);
            const canReturn = order && row.movement_type==="consumption" && hasQuantity(row.returnable_quantity)
              && (admin || ["in_production","ready"].includes(order.production_status));
            return <CollapsibleRow key={row.id} title={type} label={`Detalles de ${type} · ${date}`}
              subtitle={date} badge={<span className={styles.amount}>{amount}</span>}>
              <td data-label="Fecha" data-summary>{date}</td>
              <td data-label="Tipo" data-summary>{type}</td>
              <td data-label="Cantidad" data-summary>{amount}</td>
              <td data-label="Existencias">{quantity(row.stock_before)} → {quantity(row.stock_after)} {row.unit_snapshot}</td>
              <td data-label="Pedido" data-summary={!order || undefined}>
                {order ? <><Link className={styles.related} href={"/pedidos/"+order.id}>{orderLabel(order)}</Link>
                  {canReturn && <Link className="button secondary" href={operations+"&action=return&source="+row.id+"&order="+order.id}>
                    <RotateCcw size={16}/>Devolver
                  </Link>}</> : "—"}
              </td>
            </CollapsibleRow>;
          })}</tbody>
        </table>
      </div>}
    {(page>1 || (movements.count??0)>25) && <nav className="catalog-pagination" aria-label="Paginación">
      {page>1 && <Link className="button secondary" href={"?page="+(page-1)}>Anterior</Link>}
      <span>Página {page}</span>
      {page*25<(movements.count??0) && <Link className="button secondary" href={"?page="+(page+1)}>Siguiente</Link>}
    </nav>}
  </>;
}
