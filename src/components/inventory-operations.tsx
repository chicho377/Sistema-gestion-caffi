"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine, ArrowUpFromLine, CircleMinus, CirclePlus, ListRestart, PackageMinus,
  PencilLine, RefreshCw, RotateCcw, Scissors, Settings2, Split,
} from "lucide-react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/action-dialog";
import { operateInventory } from "@/features/inventory/operations";
import { inventoryRate } from "@/features/inventory/actions";
import { businessDate, orderLabel } from "@/features/orders/domain";
import { quantity, hasQuantity } from "@/features/inventory/presentation";
import {
  movementLabels, type StockOption, type OrderOption, type ItemOption, type MovementOption,
} from "@/features/inventory/operation-types";
import styles from "./inventory-operations.module.css";

export type ReceiptChoice = {
  id:string; source_reference:string; receipt_kind:string; effective_at:string;
};
type SourceChoice = Pick<MovementOption,"id"|"material_id"|"order_id"|"order_item_id"|"movement_type"|
  "quantity"|"effective_at"|"attribution_revision"|"returnable_quantity"> & {material_sequence:string};
type Props = {
  initialRequestId:string; admin:boolean; materials:StockOption[]; orders:OrderOption[]; items:ItemOption[];
  receipts:ReceiptChoice[]; movements:SourceChoice[];
  initialMaterial:string; initialOrder:string; initialAction?:string; initialSource?:string; initialReceipt?:string;
};

const tools = [
  { id:"adjustment_positive", icon:CirclePlus, title:"Aumentar existencias", help:"Hay más material del registrado." },
  { id:"adjustment_negative", icon:CircleMinus, title:"Reducir existencias", help:"Falta material o se dañó." },
  { id:"quantity_correction", icon:PencilLine, title:"Corregir cantidad usada", help:"Devuelve lo anotado por error y registra la cantidad correcta si corresponde." },
  { id:"attribution_correction", icon:Split, title:"Cambiar pedido o pieza", help:"Reasigna un consumo sin cambiar las existencias." },
  { id:"entry_reversal", icon:PackageMinus, title:"Revertir una línea", help:"Deshaz la entrada de un solo material si no hubo movimientos posteriores." },
  { id:"receipt_reversal", icon:ListRestart, title:"Revertir entrada completa", help:"Deshaz todas las líneas de una entrada. Todas deben poder revertirse." },
];

const dateLabel = (value:string) => new Date(value).toLocaleString("es-CR", {
  timeZone:"America/Costa_Rica", dateStyle:"medium", timeStyle:"short",
});
const operational = (o:OrderOption) => o.production_status==="in_production" || o.production_status==="ready";
const normalize = (value:string) => value.trim().replace(",",".");
const decimalPattern = "[0-9]+([.,][0-9]{1,4})?";
function units(value:string) {
  const [whole,fraction=""] = value.split(".");
  return BigInt(whole+fraction.padEnd(4,"0"));
}
function afterMovement(current:string, delta:bigint) {
  const next = units(current)+delta;
  return quantity(String(next/10000n)+"."+String(next%10000n).padStart(4,"0"));
}

export function InventoryOperations({
  initialRequestId,admin,materials,orders,items,receipts,movements,
  initialMaterial,initialOrder,initialAction,initialSource,initialReceipt,
}:Props) {
  const router = useRouter();
  const [pending,start] = useTransition();
  const [id,setId] = useState(initialRequestId);
  const [error,setError] = useState("");
  const [open,setOpen] = useState(false);
  const [kind,setKind] = useState(initialAction && (initialAction==="return" || (admin && tools.some(t=>t.id===initialAction)))
    ? initialAction : "consumption");
  const [material,setMaterial] = useState(initialMaterial);
  const [order,setOrder] = useState(initialOrder);
  const [source,setSource] = useState(initialSource ?? "");
  const [destination,setDestination] = useState("");
  const [amount,setAmount] = useState("");
  const [currency,setCurrency] = useState("CRC");
  const [date,setDate] = useState("");
  const [rate,setRate] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);

  const consuming = kind==="consumption";
  const returning = kind==="return";
  const correcting = kind==="quantity_correction";
  const attribution = kind==="attribution_correction";
  const undoLine = kind==="entry_reversal";
  const whole = kind==="receipt_reversal";
  const linked = returning || correcting || attribution || undoLine;
  const takesQuantity = !undoLine && !whole && !attribution;
  const outgoing = consuming || kind==="adjustment_negative";
  const activeOrders = orders.filter(operational);
  const tool = tools.find(t=>t.id===kind);
  const orderMap = new Map(orders.map(o=>[o.id,o]));
  const nameOf = (id:string|null) => orderLabel(orderMap.get(id??"") ?? {});
  const validOrder = activeOrders.find(o=>o.id===order);
  const pieces = items.filter(i=>i.order_id===order && i.is_active);
  const choices = linked ? movements.filter(m=>{
    if (undoLine) return ["opening_balance","purchase_entry"].includes(m.movement_type);
    if (m.movement_type!=="consumption") return false;
    if (attribution) return true;
    const owner = orderMap.get(m.order_id??"");
    return hasQuantity(m.returnable_quantity) && (admin || !!owner && operational(owner));
  }) : [];
  const byOrder = returning && order ? choices.filter(m=>m.order_id===order) : choices;
  const orderIds = new Set(choices.map(m=>m.order_id));
  const materialIds = new Set(byOrder.map(m=>m.material_id));
  const current = linked && !materialIds.has(material) ? undefined : materials.find(m=>m.id===material);
  const explicit = kind==="adjustment_positive" && current && !hasQuantity(current.stock);
  const options = byOrder.filter(m=>m.material_id===material);
  const original = options.find(m=>m.id===source);
  const maximum = original?.returnable_quantity;
  const value = normalize(amount);
  const entered = /^\d+(?:\.\d{1,4})?$/.test(value) ? units(value) : null;
  const warning = entered===null ? "" : entered===0n ? "Indica una cantidad mayor que cero."
    : outgoing && current && entered>units(current.stock) ? "Stock insuficiente. Revisa la cantidad disponible."
    : (returning || correcting) && maximum && entered>units(maximum) ? "La cantidad supera lo que puedes devolver."
    : "";
  const submitLabel = consuming ? "Registrar consumo" : returning ? "Registrar devolución" : tool?.title;
  const empty = consuming && !activeOrders.length ? "Solo puedes usar material en pedidos en producción o listos."
    : !whole && !materials.length ? "Primero crea una ficha de material."
    : whole && !receipts.length ? "No hay entradas registradas."
    : outgoing && !materials.some(m=>hasQuantity(m.stock)) ? "Todavía no hay materiales disponibles."
    : linked && !choices.length ? undoLine ? "No hay entradas registradas." : attribution ?
      "Todavía no hay consumos para corregir." : "No hay consumos con material por devolver."
    : "";

  function resetFields() {
    setSource(""); setError(""); setAmount(""); setCurrency("CRC"); setDate(""); setRate(""); setDestination("");
  }
  function choose(next:string) {
    if (next!==kind) { resetFields(); setKind(next); }
    setOpen(false);
  }
  function fail(message:string) {
    setError(message);
    requestAnimationFrame(()=>errorRef.current?.focus());
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (warning) return fail(warning);
    if (linked && !original) return fail("Elige el movimiento original.");
    const data = new FormData(event.currentTarget);
    const text = (key:string) => String(data.get(key)??"").trim();
    const payload:Record<string,string> = {reason:text("reason")};
    if (!consuming && !payload.reason) return fail("Indica el motivo del movimiento.");
    if (!whole) payload.material_id=material;
    if (consuming) {
      payload.order_id=order;
      if(text("order_item_id")) payload.order_item_id=text("order_item_id");
    }
    if (original) {
      payload.source_movement_id=original.id;
      payload.attribution_revision=original.attribution_revision;
    }
    if (whole) payload.receipt_id=text("receipt_id");
    if (takesQuantity) payload.quantity=value;
    if (correcting && text("replacement_quantity")) payload.replacement_quantity=normalize(text("replacement_quantity"));
    if (attribution) {
      payload.destination_order_id=destination;
      if (text("destination_order_item_id")) payload.destination_order_item_id=text("destination_order_item_id");
    }
    if (admin && date && !attribution) payload.effective_at=date+"-06:00";
    if (admin && explicit) {
      payload.amount=normalize(text("amount")); payload.currency=currency;
      if (text("historical_rate")) payload.historical_rate=normalize(text("historical_rate"));
      for(const field of ["rate_reason","rate_source"]) if (text(field)) payload[field]=text(field);
    }

    const changes = whole ? receipts.find(r=>r.id===payload.receipt_id)?.source_reference : [
      current?.name,
      takesQuantity ? quantity(value)+" "+current?.unit : undoLine && original ? quantity(original.quantity)+" "+current?.unit : "",
      consuming ? nameOf(order) : original?.order_id ? nameOf(original.order_id) : "",
      attribution ? "Nuevo pedido · "+nameOf(destination) : "",
      payload.replacement_quantity ? "Volver a descontar "+quantity(payload.replacement_quantity)+" "+current?.unit : "",
    ].filter(Boolean).join(" · ");
    const Swal = (await import("sweetalert2")).default;
    const confirmation = await Swal.fire({
      title:submitLabel, text:[changes,"El movimiento quedará en el historial."].filter(Boolean).join(". "),
      showCancelButton:true, confirmButtonText:"Confirmar", cancelButtonText:"Revisar",
      confirmButtonColor:undoLine || whole ? "#D92D47" : "#DD0675",
    });
    if (!confirmation.isConfirmed) return;
    start(async()=>{
      try {
        const result = await operateInventory(id,kind,payload,
          Object.fromEntries(materials.map(m=>[m.id,m.revision])),Object.fromEntries(orders.map(o=>[o.id,o.revision])));
        if (result.error) return fail(result.error);
        toast.success("Operación de inventario registrada");
        setId(crypto.randomUUID()); resetFields(); router.refresh();
      } catch { fail("Conexión interrumpida. Consulta el historial antes de reintentar."); }
    });
  }

  function consultRate() {
    start(async()=>{
      try {
        const result = await inventoryRate(date?date.slice(0,10):businessDate());
        setRate(result.error ?? (result.rate?
          (result.rate.fallback?"Se usa la última tasa guardada por indisponibilidad de la fuente. ":"") +
          [result.rate.rate,result.rate.date,result.rate.source].join(" · ")
          : "No hay tasa disponible. Si la fecha es anterior a hoy, aporta la referencia y su motivo."));
      } catch { setRate("No se pudo consultar la tasa. Intenta de nuevo."); }
    });
  }
  const reason = <label className={styles.wide}>Motivo{consuming?" (opcional)":""}
    <textarea name="reason" required={!consuming} maxLength={1000} rows={2}
      placeholder={returning?"Por ejemplo, sobró hilo al terminar":undefined}/>
  </label>;
  const calendar = admin && !attribution && <label>Fecha y hora en Costa Rica (opcional)
    <input type="datetime-local" value={date} onChange={e=>{setDate(e.target.value);setRate("");}}/>
    <small className={styles.help}>En blanco se usa la hora actual. Debe respetar el último movimiento.</small>
  </label>;
  return <form className={styles.card} aria-busy={pending} onSubmit={submit} id="movimiento">
    <div className={styles.actions}>
      <div className={styles.tabs} role="group" aria-label="Movimientos habituales">
        <button type="button" disabled={pending} aria-pressed={consuming} onClick={()=>choose("consumption")}>
          <Scissors size={16} aria-hidden/>Usar material
        </button>
        <button type="button" disabled={pending} aria-pressed={returning} onClick={()=>choose("return")}>
          <RotateCcw size={16} aria-hidden/>Devolver
        </button>
      </div>
      {admin && <ActionDialog title="Ajustes y correcciones" disabled={pending} className={styles.link}
        open={open} onOpenChange={setOpen} trigger={<><Settings2 size={17} aria-hidden/>Ajustes y correcciones</>}>
        <div className={styles.tools}>
          {tools.map(t=><button key={t.id} type="button" aria-label={t.title} onClick={()=>choose(t.id)}>
            <t.icon size={20} aria-hidden/><span>{t.title}<small>{t.help}</small></span>
          </button>)}
        </div>
      </ActionDialog>}
    </div>

    <fieldset key={kind+id} className={styles.fields} disabled={pending}>
      {tool && <><h2>{tool.title}</h2><p className={styles.help}>{tool.help}</p></>}
      {empty ? <div className={styles.wide}>
        <p>{empty}</p>
        {consuming && !activeOrders.length ? <Link className="text-link" href="/pedidos">Ver pedidos</Link>
          : !materials.length ? <Link className="text-link" href="/materiales/nuevo">Crear material</Link>
          : outgoing && admin ? <Link className="text-link" href="/inventario/nueva">Registrar entrada</Link>
          : <Link className="text-link" href="#historial">Ver historial</Link>}
      </div> : <>
        {consuming && <>
          {initialOrder && !activeOrders.some(o=>o.id===initialOrder) && !validOrder &&
            <p className="message">Para usar material, elige un pedido en producción o listo.</p>}
          <label className={validOrder && pieces.length?undefined:styles.wide}>Pedido
            <select aria-label="Pedido" required value={validOrder?.id??""} onChange={e=>{setOrder(e.target.value);setError("");}}>
              <option value="">Elige un pedido</option>
              {activeOrders.map(o=><option value={o.id} key={o.id}>{orderLabel(o)}</option>)}
            </select>
          </label>
          {validOrder && pieces.length>0 && <label>Pieza (opcional)
            <select name="order_item_id" key={order}>
              <option value="">Pedido completo</option>
              {pieces.map(i=><option key={i.id} value={i.id}>{i.product_name_snapshot}</option>)}
            </select>
          </label>}
        </>}
        {returning && <>
          <label>Pedido (opcional)
            <select aria-label="Pedido" value={order} onChange={e=>{
              setOrder(e.target.value); setMaterial(""); setSource(""); setAmount(""); setError("");
            }}>
              <option value="">Todos los pedidos</option>
              {orders.filter(o=>orderIds.has(o.id)||o.id===order).map(o=><option value={o.id} key={o.id}>{orderLabel(o)}</option>)}
            </select>
          </label>
          {!byOrder.length && <p className={styles.help}>No queda material por devolver en este pedido. Elige otro pedido.</p>}
        </>}
        {whole ? <label className={styles.wide}>Entrada completa
          <select name="receipt_id" required defaultValue={initialReceipt??""}>
            <option value="">Elige una entrada</option>
            {receipts.map(r=><option key={r.id} value={r.id}>
              {r.source_reference} · {dateLabel(r.effective_at)} · {r.receipt_kind==="purchase"?"Compra":"Saldo inicial"} · {r.id.slice(0,8)}
            </option>)}
          </select>
        </label> :
          <label className={linked && !returning?styles.wide:undefined}>Material
            <select aria-label="Material" value={linked && !materialIds.has(material)?"":material} required
              onChange={e=>{setMaterial(e.target.value);setSource("");setAmount("");setCurrency("CRC");setRate("");setError("");}}>
              <option value="">Elige un material</option>
              {materials.filter(m=>!linked || materialIds.has(m.id)).map(m=>
                <option value={m.id} key={m.id} label={m.name+" · "+m.code+(m.is_active?"":" (inactivo)")} disabled={outgoing && !hasQuantity(m.stock)}>
                  {m.name} · {m.code} · {quantity(m.stock)} {m.unit}{m.is_active?"":" (inactivo)"}
                </option>)}
            </select>
          </label>}
        {linked && <label className={styles.wide}>Movimiento original
          <select aria-label="Movimiento original" required value={original?.id??""}
            onChange={e=>{setSource(e.target.value);setAmount("");setError("");}}>
            <option value="">{!options.length ? "Primero elige un material" : undoLine ? "Elige la entrada" : "Elige el consumo"}</option>
            {options.map(m=><option value={m.id} key={m.id}>
              {dateLabel(m.effective_at)} · {quantity(m.quantity)} {current?.unit} · {m.order_id?nameOf(m.order_id):movementLabels[m.movement_type]}
              {m.returnable_quantity!==null && " · Por devolver "+quantity(m.returnable_quantity)+" "+current?.unit} · #{m.material_sequence}
            </option>)}
          </select>
          {original?.order_id && <small className={styles.help}>{nameOf(original.order_id)} · {
            items.find(i=>i.id===original.order_item_id)?.product_name_snapshot || "Pedido completo"
          }</small>}
        </label>}
        {takesQuantity && <label>{correcting?"Cantidad que se devuelve":"Cantidad"}{current && " en "+current.unit}
          <input name="quantity" required inputMode="decimal" pattern={decimalPattern} maxLength={100}
            value={amount} placeholder="Ej. 2,5" title="Usa una cantidad positiva con hasta cuatro decimales." onChange={e=>{setAmount(e.target.value);setError("");}}/>
        </label>}
        {correcting && <label>Volver a descontar (opcional)
          <input name="replacement_quantity" inputMode="decimal" pattern={decimalPattern} maxLength={100}/>
          <small className={styles.help}>En blanco solo se devuelve la cantidad indicada.</small>
        </label>}
        {current && !whole && !attribution && <div className={styles.availability}>
          <span>Disponible · <strong>{quantity(current.stock)} {current.unit}</strong></span>
          {entered!==null && !warning && (outgoing || (returning && original) || kind==="adjustment_positive") &&
            <span aria-live="polite">Quedaría · <strong>{afterMovement(current.stock,outgoing?-entered:entered)} {current.unit}</strong></span>}
          {maximum && <><span>Por devolver · <strong>{quantity(maximum)} {current.unit}</strong></span>
            <button type="button" className={styles.link} onClick={()=>{setAmount(quantity(maximum));setError("");}}>
              <RotateCcw size={16} aria-hidden/>Devolver todo
            </button></>}
        </div>}
        {attribution && <>
          <label>Pedido corregido
            <select aria-label="Pedido corregido" required value={destination} onChange={e=>setDestination(e.target.value)}>
              <option value="">Elige un pedido</option>
              {orders.filter(o=>o.order_number).map(o=><option key={o.id} value={o.id}>{orderLabel(o)}</option>)}
            </select>
          </label>
          <label>Pieza corregida
            <select name="destination_order_item_id" key={destination} disabled={!destination}>
              <option value="">Pedido completo</option>
              {items.filter(i=>i.order_id===destination).map(i=><option value={i.id} key={i.id}>
                {i.product_name_snapshot}{i.is_active?"":" (histórica)"}
              </option>)}
            </select>
          </label>
        </>}
        {admin && explicit && <>
          <label key={material}>Importe total del ajuste
            <input name="amount" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" maxLength={100}/>
          </label>
          <label>Moneda
            <select value={currency} onChange={e=>{setCurrency(e.target.value);setRate("");}}>
              <option value="CRC">Colones (CRC)</option><option value="USD">Dólares (USD)</option>
            </select>
          </label>
        </>}
        {consuming || returning ? (admin || consuming) && <details>
          <summary>{consuming ? (admin ? "Motivo y fecha (opcional)" : "Motivo (opcional)") : "Fecha y hora (opcional)"}</summary>
          <div className={styles.stack}>{consuming && reason}{calendar}</div>
        </details> : calendar}
        {admin && explicit && currency==="USD" && <>
          <div className={styles.availability}>
            <p role="status">{rate || "Consulta la tasa de venta para esta fecha."}</p>
            <button type="button" className={styles.link} onClick={consultRate}>Consultar referencia</button>
          </div>
          {date && date.slice(0,10)<businessDate() && <details>
            <summary>Referencia histórica faltante</summary>
            <div className={styles.stack}>
              <label>Tasa<input name="historical_rate" inputMode="decimal"/></label>
              <label>Procedencia<input name="rate_source" maxLength={300}/></label>
              <label>Motivo de tasa<input name="rate_reason" maxLength={1000}/></label>
            </div>
          </details>}
        </>}
        {!consuming && reason}
        {(error || warning) && <p ref={errorRef} role="alert" className="message error" tabIndex={-1}>{error || warning}</p>}
        {error && <p className={styles.help}>Referencia de la solicitud · {id}</p>}
        <div className={styles.foot}>
          <button className="button primary" disabled={pending || !!warning}>
            {outgoing ? <ArrowUpFromLine size={17} aria-hidden/> : <ArrowDownToLine size={17} aria-hidden/>}
            {pending ? "Procesando…" : submitLabel}
          </button>
          <button type="button" className={styles.link} aria-label="Recargar existencias y revisiones"
            onClick={()=>{setError("");start(()=>router.refresh());}}>
            <RefreshCw size={16} aria-hidden/>Actualizar existencias
          </button>
        </div>
      </>}
    </fieldset>
  </form>;
}
