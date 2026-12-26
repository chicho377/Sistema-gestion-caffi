import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowLeft, History, Undo2 } from "lucide-react";
import { CollapsibleRow } from "@/components/collapsible-row";
import { InventoryOperations, type ReceiptChoice } from "@/components/inventory-operations";
import { orderLabel, pieceLabel } from "@/features/orders/domain";
import { requireProfile } from "@/lib/auth";
import { hasQuantity, quantity, valuation } from "@/features/inventory/presentation";
import { createClient } from "@/lib/supabase/server";
import { movementLabels, type StockOption, type OrderOption, type ItemOption, type MovementOption } from "@/features/inventory/operation-types";
import styles from "@/components/inventory-operations.module.css";

type Attribution = {
  id:string; movement_id:string; previous_order_id:string; previous_order_item_id:string|null;
  corrected_order_id:string; corrected_order_item_id:string|null; reason:string;
  created_at:string; created_by:string; revision:number;
};
type Query = {material?:string;order?:string;page?:string;action?:string;receipt?:string;source?:string};
type Movement = Omit<MovementOption,"stock_before"|"stock_after"> & {unit_snapshot:string;material_sequence:string;request_id:string|null};
type Value = {assigned_value_crc:string;unit_cost_applied_crc:string;rounding_delta_crc:string};

function localDate(value: string) {
  return new Date(value).toLocaleString("es-CR", {
    timeZone:"America/Costa_Rica", dateStyle:"medium", timeStyle:"short",
  });
}

export default async function InventoryOperationsPage({searchParams}:{searchParams:Promise<Query>}) {
  const actor = await requireProfile();
  const admin = actor.role === "admin";
  const client = await createClient();
  const query = await searchParams;

  async function all<T>(table:string, columns:string) {
    const result:T[] = [];
    for(let offset=0;;offset+=500) {
      const r = await client.from(table).select(columns).order("id").range(offset,offset+499);
      if(r.error) throw Error("No se pudo cargar el inventario. Reintenta la consulta.");
      result.push(...r.data as T[]);
      if(r.data.length<500) return result;
    }
  }
  const [materials,orders,allItems,movements,receipts] = await Promise.all([
    all<StockOption>("inventory_stock_read","id,code,name,unit,stock,revision,is_active"),
    all<OrderOption>("quotes_read","id,order_name,order_number,client_name:client_snapshot->>name,production_status,revision"),
    all<ItemOption & {size_cm:string|null;is_delivery:boolean}>("quote_items_read","id,order_id,product_name_snapshot,is_active,size_cm,is_delivery"),
    all<Movement>("inventory_operations_read","id,material_id,movement_type,quantity,order_id,order_item_id,attribution_revision,returnable_quantity,effective_at,reason,material_sequence,unit_snapshot,request_id"),
    admin ? all<ReceiptChoice>("inventory_receipts","id,source_reference,receipt_kind,effective_at") : [],
  ]);
  const items = allItems.filter(i=>!i.is_delivery).map(i=>({...i,product_name_snapshot:pieceLabel(i)}));
  const piece = (id:string|null) => id ? items.find(i=>i.id===id)?.product_name_snapshot ?? "Pieza histórica" : "Pedido completo";
  const materialMap = new Map(materials.map(m=>[m.id,m]));
  const orderMap = new Map(orders.map(o=>[o.id,o]));
  const orderName = (id:string) => orderLabel(orderMap.get(id) ?? {});
  const selectedOrder = orderMap.get(query.order ?? "");
  const selectedMaterial = materialMap.get(query.material ?? "");

  materials.sort((a,b)=>a.name.localeCompare(b.name,"es"));
  orders.sort((a,b)=>orderLabel(a).localeCompare(orderLabel(b),"es"));
  receipts.sort((a,b)=>b.effective_at.localeCompare(a.effective_at));
  movements.sort((a,b)=>b.effective_at.localeCompare(a.effective_at) ||
    b.material_sequence.localeCompare(a.material_sequence,"es",{numeric:true}) || b.id.localeCompare(a.id));
  const matching = movements.filter(m=>(!query.material||m.material_id===query.material)&&(!query.order||m.order_id===query.order));
  const pages = Math.max(1,Math.ceil(matching.length/25));
  const page = Math.min(pages,Math.max(1,Number.parseInt(query.page??"1",10)||1));
  const visible = matching.slice((page-1)*25,page*25);
  const costs:Record<string,Value> = {};
  if(admin && visible.length) {
    const r = await client.from("inventory_operation_costs_read")
      .select("movement_id,assigned_value_crc,unit_cost_applied_crc,rounding_delta_crc").in("movement_id",visible.map(m=>m.id));
    if(r.error) throw Error("No se pudo consultar la valoración.");
    for(const c of r.data) costs[c.movement_id] = c;
  }
  const corrections:Attribution[] = [];
  const corrected = visible.filter(m=>Number(m.attribution_revision)>0).map(m=>m.id);
  if(corrected.length) {
    const r = await client.from("inventory_movement_attribution_corrections").select("*").in("movement_id",corrected).order("revision");
    if(r.error) throw Error("No se pudo consultar el historial de correcciones.");
    corrections.push(...r.data);
  }
  const pageUrl = (n:number)=>{
    const params = new URLSearchParams({page:String(n)});
    for(const key of ["material","order","action","receipt","source"] as const) {
      const value = query[key];
      if(typeof value==="string" && value) params.set(key,value);
    }
    return `/inventario/operaciones?${params}#historial`;
  };
  const scoped = [selectedMaterial?.name,selectedOrder && orderName(selectedOrder.id)].filter(Boolean).join(" · ");
  const actions = movements.filter(m=>m.movement_type==="consumption" || (admin && ["opening_balance","purchase_entry"].includes(m.movement_type)))
    .map(m=>({
      id:m.id, material_id:m.material_id, movement_type:m.movement_type, quantity:m.quantity, effective_at:m.effective_at,
      order_id:m.order_id, order_item_id:m.order_item_id, attribution_revision:m.attribution_revision,
      material_sequence:m.material_sequence, returnable_quantity:m.returnable_quantity,
    }));
  return <div className={styles.page}>
    <header>
      <nav className={styles.links} aria-label="Volver desde movimientos">
        {selectedOrder && <Link className="text-link" href={`/pedidos/${selectedOrder.id}`}><ArrowLeft size={16}/>Volver al pedido</Link>}
        <Link className="text-link" href="/inventario">{!selectedOrder && <ArrowLeft size={16}/>}Inventario</Link>
      </nav>
      <h1>Consumos y devoluciones</h1>
    </header>
    <InventoryOperations
      key={[query.material,query.order,query.action,query.source,query.receipt].join(":")}
      initialRequestId={randomUUID()} admin={admin} materials={materials} orders={orders} items={items} receipts={receipts}
      movements={actions} initialMaterial={selectedMaterial?.id??""} initialOrder={selectedOrder?.id??""}
      initialAction={query.action} initialSource={query.source} initialReceipt={query.receipt}
    />
    <details className={styles.history} open id="historial">
      <summary><History size={18} aria-hidden/>Historial de movimientos ({matching.length})</summary>
      {(query.order || query.material) && <div className={styles.scope}>
        <span>{scoped || "Selección no disponible"}</span>
        <Link href="/inventario/operaciones#historial" className="text-link">Ver todos</Link>
      </div>}
      {!visible.length ? <p className="message">Sin movimientos en esta selección.</p> :
        <div className="catalog-table-wrap">
          <table className="catalog-table">
            <thead><tr><th>Fecha</th><th>Material</th><th>Movimiento</th><th>Cantidad</th><th>Pedido y motivo</th>{admin && <th>Valor en CRC</th>}</tr></thead>
            <tbody>{visible.map(m=>{
              const date = localDate(m.effective_at);
              const material = materialMap.get(m.material_id);
              const unit = m.unit_snapshot || material?.unit;
              const value = costs[m.id];
              const status = orderMap.get(m.order_id ?? "")?.production_status;
              const canReturn = m.movement_type==="consumption" && hasQuantity(m.returnable_quantity) &&
                (admin || status==="in_production" || status==="ready");
              return <CollapsibleRow key={m.id} title={material?.name} label={`Detalles de ${material?.name} · ${date}`}
                subtitle={date} badge={<>{movementLabels[m.movement_type]} · {quantity(m.quantity)} {unit}</>}>
                <td data-label="Fecha" data-summary>{date}</td>
                <td data-label="Material" data-summary>{material?.name}</td>
                <td data-label="Movimiento">
                  {movementLabels[m.movement_type]}
                  <details className={styles.evidence}>
                    <summary>Referencias</summary>
                    <small>Movimiento {m.id}</small>
                    {m.request_id && <small>Solicitud {m.request_id}</small>}
                  </details>
                </td>
                <td data-label="Cantidad">
                  {quantity(m.quantity)} {unit}
                  {m.returnable_quantity!==null && <small>{hasQuantity(m.returnable_quantity)
                    ? "Puedes devolver hasta "+quantity(m.returnable_quantity)+" "+unit : "Devuelto por completo"}</small>}
                  {canReturn && <Link className="text-link" href={`/inventario/operaciones?action=return&material=${m.material_id}&order=${m.order_id}&source=${m.id}#movimiento`}><Undo2 size={16}/>Devolver</Link>}
                </td>
                <td data-label="Pedido y motivo">
                  {m.order_id && <Link className="text-link" href={`/pedidos/${m.order_id}`}>{orderName(m.order_id)}</Link>}
                  {m.order_item_id && <small>{piece(m.order_item_id)}</small>}
                  {m.reason && <p>{m.reason}</p>}
                  {!m.order_id && !m.reason && "—"}
                  {Number(m.attribution_revision)>0 && <details className={styles.evidence}>
                    <summary>Pedido o pieza corregidos ({m.attribution_revision})</summary>
                    {corrections.filter(c=>c.movement_id===m.id).map(c=><div key={c.id}>
                      <p>{orderName(c.previous_order_id)} → {orderName(c.corrected_order_id)}</p>
                      <p>Pieza anterior · {piece(c.previous_order_item_id)}. Nueva · {piece(c.corrected_order_item_id)}</p>
                      <p>{c.reason}</p>
                      <small>{localDate(c.created_at)} · Actor {c.created_by} · Revisión {c.revision}</small>
                    </div>)}
                  </details>}
                </td>
                {admin && <td data-label="Valor en CRC">
                  {value && <>
                    <span>Valor asignado · {valuation(value.assigned_value_crc)}</span>
                    <details className={styles.evidence}>
                      <summary>Ver cálculo</summary>
                      <small>Valor exacto · {value.assigned_value_crc}</small>
                      <small>Costo unitario aplicado · {value.unit_cost_applied_crc}</small>
                      <small>Diferencia por redondeo · {value.rounding_delta_crc}</small>
                    </details>
                  </>}
                </td>}
              </CollapsibleRow>;
            })}</tbody>
          </table>
        </div>}
      {pages>1 && <nav className={styles.navigation} aria-label="Páginas del historial">
        {page>1 && <Link className="button secondary" href={pageUrl(page-1)}>Anterior</Link>}
        <span>Página {page} de {pages}</span>
        {page<pages && <Link className="button secondary" href={pageUrl(page+1)}>Siguiente</Link>}
      </nav>}
    </details>
  </div>;
}
