"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Truck, ArrowRight, Undo2, Ban, Save, RefreshCw, Pencil, Settings2, ReceiptText } from "lucide-react";
import Swal from "sweetalert2";
import { toast } from "sonner";
import { operateShipment } from "@/features/shipping/actions";
import { deliveryTypes, shipmentStates, type Shipment, type ShippingFinance, type ShippingOperation } from "@/features/shipping/types";
import { money } from "@/features/orders/domain";
import { ActionDialog } from "@/components/action-dialog";
import styles from "./shipment.module.css";

type Order = {
  id: string;
  order_number: string | null;
  production_status: string;
  quoted_delivery_type: Shipment["delivery_type"] | null;
};

const local = (v: string | null) => v ? new Date(new Date(v).getTime()-21600000).toISOString().slice(0,23) : "";
const display = (v: string) => new Intl.DateTimeFormat("es-CR", {
  timeZone: "America/Costa_Rica", dateStyle: "medium", timeStyle: "short", hourCycle: "h23",
}).format(new Date(v));

export function ShipmentPicker({orders}: {orders: {id:string;label:string}[]}) {
  const router = useRouter();
  const [loading, start] = useTransition();
  return <label className={styles.picker}>
    Preparar o consultar una entrega
    <select aria-label="Pedido para preparar entrega" value="" disabled={loading}
      onChange={event => {
        const id = event.target.value;
        if (id) start(() => router.push("/envios?order=" + id));
      }}>
      <option value="">{loading ? "Abriendo pedido…" : "Selecciona un pedido"}</option>
      {orders.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
  </label>;
}

type Props = {
  order: Order;
  shipment: Shipment | null;
  finance: ShippingFinance | null;
  admin: boolean;
  expenses: {id:string;description:string;amount_crc:string}[];
};

function ShipmentEditor({title, submit, fields, show, toggle, disabled, pending, warning, save}: {
  title:string; submit:string; fields:ReactNode; show:boolean; toggle:(value:boolean)=>void;
  disabled:boolean; pending:boolean; warning:ReactNode; save:(form:FormData)=>void;
}) {
  return <ActionDialog wide title={title} trigger={<><Pencil size={16} aria-hidden/>{title}</>} className={styles.edit}
    open={show} disabled={disabled} onOpenChange={toggle}>
    {warning}
    <form aria-busy={pending} onChange={event => { event.currentTarget.dataset.unsaved = "true"; }}
      onSubmit={event => {
        event.preventDefault();
        save(new FormData(event.currentTarget));
      }}>
      <fieldset className={`quote-fields ${styles.fields}`} disabled={disabled}>
        {fields}
        <label className="quote-wide">Motivo<textarea name="reason" required maxLength={1000}/></label>
        <button className="button primary quote-wide"><Save size={18}/>{submit}</button>
      </fieldset>
    </form>
  </ActionDialog>;
}

export function ShipmentPanel({order, shipment, finance, admin, expenses}: Props) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<ShippingOperation | null>(null);
  const target = useRef(shipment?.id ?? null);
  const request = useRef<{signature:string;id:string} | null>(null);
  const cancelled = shipment?.status === "cancelled";
  const ordinary = order.production_status !== "cancelled";
  const editable = ordinary && (!shipment || ["pending", "preparing"].includes(shipment.status));
  const initialType = shipment?.delivery_type ?? order.quoted_delivery_type;
  const [type, setType] = useState(initialType ?? "pickup");
  const [choosing, setChoosing] = useState(!initialType);
  const disabled = pending || conflict;
  const expense = expenses.find(item => item.id === finance?.expense_id);

  async function run(op:ShippingOperation, payload:Record<string,unknown>, critical=false) {
    if (critical) {
      const result = await Swal.fire({
        title: "Confirmar operación", text: "Se conservará el cambio en auditoría.",
        showCancelButton: true, confirmButtonText: "Confirmar", cancelButtonText: "Volver", confirmButtonColor: "#A70459",
      });
      if (!result.isConfirmed) return;
    }
    target.current ??= crypto.randomUUID();
    const signature = JSON.stringify([op, target.current, shipment?.revision ?? null, payload]);
    if (request.current?.signature !== signature) request.current = {signature, id:crypto.randomUUID()};
    const id = request.current.id;
    setError("");
    start(async () => {
      try {
        const result = await operateShipment(id, op, target.current!, shipment?.revision ?? null, payload);
        if (result.error) {
          setError(result.error);
          setConflict(Boolean(result.conflict));
          return;
        }
        request.current = null;
        setDialog(null);
        toast.success("Envío guardado");
        router.refresh();
      } catch {
        setError("Acción no confirmada. Recarga el estado antes de reintentar.");
      }
    });
  }

  async function administrative(op:"back"|"cancel") {
    const result = await Swal.fire({
      title: op === "back" ? "Retroceder un paso" : "Cancelar envío",
      text: op === "cancel" ? "Se conservará el historial. No se podrá reactivar ni crear otro envío para este pedido." : undefined,
      input: "textarea", inputLabel: "Motivo obligatorio", inputAttributes: {maxlength:"1000"},
      inputValidator: value => !value.trim() ? "Indica el motivo" : undefined,
      showCancelButton: true, confirmButtonText: "Confirmar", cancelButtonText: "Volver",
      confirmButtonColor: op === "cancel" ? "#D92D47" : "#A70459",
    });
    if (result.isConfirmed) void run(op, {reason:result.value});
  }

  const warning = error && <p role="alert" className="message error">
    {error} <button type="button" className="button secondary" onClick={() => {
      setConflict(false);
      setDialog(null);
      setError("");
      router.refresh();
    }}><RefreshCw size={18}/>Recargar estado</button>
  </p>;

  function editor(op:ShippingOperation) {
    return {show:dialog === op, disabled, pending, warning, toggle:(show:boolean) => {
      if (show) setError("");
      setDialog(show ? op : null);
    }};
  }

  return <div className={styles.panel} aria-busy={pending}>
    {!dialog && warning}
    <section className="panel">
      <h2><Truck size={22} aria-hidden/>{shipment ? shipmentStates[shipment.status] : "Preparar entrega"}</h2>
      <p className="muted">Los cobros y la entrega del pedido se registran por separado.</p>
      {shipment && <>
        {(!editable || shipment.shipped_at || shipment.delivered_at) && <dl className={styles.facts}>
          {!editable && <div><dt>Tipo</dt><dd>{deliveryTypes[shipment.delivery_type]}</dd></div>}
          {shipment.shipped_at && <div><dt>Despacho</dt><dd>{display(shipment.shipped_at)}</dd></div>}
          {shipment.delivered_at && <div><dt>Entrega</dt><dd>{display(shipment.delivered_at)}</dd></div>}
        </dl>}
        {cancelled && <p className="message">Cancelado · {shipment.cancel_reason} {shipment.cancelled_at && display(shipment.cancelled_at)}</p>}
        {!cancelled && ordinary && shipment.status !== "delivered" &&
          <button className="button primary" disabled={disabled} onClick={() => void run("advance",{},true)}>
            <ArrowRight size={18}/>{shipment.status === "pending" ? "Preparar" :
              shipment.status === "preparing" && shipment.delivery_type !== "pickup" ? "Despachar" : "Registrar entrega"}
          </button>}
        {shipment.status === "delivered" && order.production_status === "ready" &&
          <Link className="button secondary" href={`/pedidos/${order.id}`}>Ir al pedido para entregarlo</Link>}
      </>}
      {!ordinary && !cancelled && <p className="message">Pedido cancelado. Solo se permiten correcciones administrativas.</p>}
      {editable && <form onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const payload:Record<string,unknown> = Object.fromEntries(["delivery_type","delivery_address","courier","tracking_number","notes"]
          .map(key => [key, String(form.get(key) ?? "")]));
        if (!shipment) {
          payload.order_id = order.id;
          if (!payload.delivery_address) delete payload.delivery_address;
        }
        void run(shipment ? "edit" : "create", payload);
      }}>
        <fieldset className={`quote-fields ${styles.fields}`} disabled={disabled}>
          {choosing ? <label className="quote-wide">Tipo de entrega
            <select name="delivery_type" value={type} onChange={event => setType(event.target.value as Shipment["delivery_type"])}>
              {Object.entries(deliveryTypes).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label> : <div className={`quote-wide ${styles.type}`}>
            <input type="hidden" name="delivery_type" value={type}/>
            <span><small>{shipment ? "Tipo de entrega" : "Según la cotización"}</small><strong>{deliveryTypes[type]}</strong></span>
            <button type="button" className={styles.edit} aria-label="Cambiar tipo de entrega" onClick={() => setChoosing(true)}>
              <Pencil size={16} aria-hidden/>Cambiar
            </button>
          </div>}
          <details className={`quote-wide ${styles.location}`} open={type !== "pickup"}>
            <summary>{type === "pickup" ? "Datos de transporte opcionales" : "Datos de entrega"}</summary>
            <div className={`quote-fields ${styles.fields}`}>
              <label className="quote-wide">Dirección de entrega
                <textarea name="delivery_address" maxLength={3000} defaultValue={shipment?.delivery_address ?? ""}/>
                {!shipment && <small>Si la dejas vacía, se usará la dirección del cliente.</small>}
              </label>
              <label>Transportista<input name="courier" maxLength={300} defaultValue={shipment?.courier ?? ""}/>
                {type === "shipping" && <small>Necesario para despachar.</small>}
              </label>
              <label>Guía (opcional)<input name="tracking_number" maxLength={300} defaultValue={shipment?.tracking_number ?? ""}/></label>
            </div>
          </details>
          <label className="quote-wide">Notas<textarea name="notes" rows={2} maxLength={3000} defaultValue={shipment?.notes ?? ""}/></label>
          <button className="button primary quote-wide"><Save size={18}/>{shipment ? "Guardar datos" : type === "pickup" ? "Crear retiro" : "Crear envío"}</button>
        </fieldset>
      </form>}
      {shipment && !editable && <dl className={styles.facts}>
        {shipment.delivery_address && <div><dt>Dirección</dt><dd>{shipment.delivery_address}</dd></div>}
        {shipment.courier && <div><dt>Transportista</dt><dd>{shipment.courier}</dd></div>}
        {shipment.tracking_number && <div><dt>Guía</dt><dd>{shipment.tracking_number}</dd></div>}
        {shipment.notes && <div><dt>Notas</dt><dd>{shipment.notes}</dd></div>}
      </dl>}
    </section>
    {admin && shipment && !cancelled && <details className={`panel ${styles.card}`}>
      <summary><Settings2 size={18} aria-hidden/>Administración del envío</summary>
      <div className={styles.commands}>
        <ShipmentEditor {...editor("correct")} title="Corregir datos históricos" submit="Guardar corrección" fields={<>
          <label>Transportista<input name="courier" maxLength={300} defaultValue={shipment.courier ?? ""}/></label>
          <label>Guía<input name="tracking_number" maxLength={300} defaultValue={shipment.tracking_number ?? ""}/></label>
          <label className="quote-wide">Notas<textarea name="notes" maxLength={3000} defaultValue={shipment.notes ?? ""}/></label>
          <label>Despacho (Costa Rica)<input name="shipped_at" type="datetime-local" step="0.001" defaultValue={local(shipment.shipped_at)}/></label>
          <label>Entrega (Costa Rica)<input name="delivered_at" type="datetime-local" step="0.001" defaultValue={local(shipment.delivered_at)}/></label>
        </>} save={form => {
          const changes:Record<string,unknown> = {reason:form.get("reason")};
          for (const key of ["courier","tracking_number","notes"] as const) {
            const value = String(form.get(key) ?? "");
            if (value !== (shipment[key] ?? "")) changes[key] = value;
          }
          for (const key of ["shipped_at","delivered_at"] as const) {
            const value = String(form.get(key) ?? "");
            if (value !== local(shipment[key])) changes[key] = value ? value + "-06:00" : null;
          }
          void run("correct", changes, true);
        }}/>
        {ordinary && shipment.status !== "delivered" && <ShipmentEditor {...editor("advance")}
          title="Avanzar con fecha histórica" submit="Avanzar con fecha"
          fields={<label className="quote-wide">Fecha efectiva (Costa Rica)<input name="effective_at" type="datetime-local" required step="0.001"/></label>}
          save={form => void run("advance", {effective_at:String(form.get("effective_at"))+"-06:00",reason:form.get("reason")}, true)}/>}
        {shipment.status !== "pending" && <button className={styles.edit} disabled={disabled} onClick={() => void administrative("back")}><Undo2 size={18}/>Retroceder</button>}
        {shipment.status !== "delivered" && <button className="button secondary danger-action" disabled={disabled} onClick={() => void administrative("cancel")}><Ban size={18}/>Cancelar envío</button>}
      </div>
    </details>}
    {admin && shipment && <details className={`panel ${styles.card}`}>
      <summary><ReceiptText size={18} aria-hidden/>Costo del envío{finance?.expense_status === "voided" && <small> · gasto anulado</small>}</summary>
      <dl className={styles.facts}>
        <div><dt>Costo registrado</dt><dd>{finance?.cost_crc != null ? money(finance.cost_crc) : "Sin registrar"}</dd></div>
        <div><dt>Pagador</dt><dd>{finance?.paid_by === "business" ? "Negocio" : finance?.paid_by === "customer_direct" ? "Cliente directamente" : "Por definir"}</dd></div>
        <div><dt>Gasto vinculado</dt><dd>{finance?.expense_id ?
          <Link className="text-link" href={`/gastos/${finance.expense_id}`}>{expense?.description || (finance.expense_status === "voided" ? "Gasto anulado" : "Ver gasto")}</Link> : "Ninguno"}
        </dd></div>
        {finance?.expense_amount_crc && <div><dt>Importe del gasto</dt><dd>{money(finance.expense_amount_crc)}</dd></div>}
      </dl>
      <p className="muted">Solo el gasto se contabiliza. El costo de entrega es una referencia.</p>
      {!cancelled && <div className={styles.commands}>
        <ShipmentEditor {...editor("link")} title="Vincular, sustituir o desvincular gasto" submit="Guardar vínculo" fields={<>
          <label className="quote-wide">Gasto CRC del mismo pedido
            <select name="expense_id" defaultValue={finance?.expense_id ?? ""}>
              <option value="">Sin vínculo</option>
              {finance?.expense_id && !expense && <option value={finance.expense_id}>Gasto anulado</option>}
              {expenses.map(x => <option key={x.id} value={x.id}>{x.description} · {money(x.amount_crc)}</option>)}
            </select>
          </label>
          <p className="muted quote-wide">Vincular un gasto no cambia el costo guardado. Para crear uno, abre <Link href="/gastos">Gastos</Link>.</p>
        </>} save={form => void run("link", {expense_id:form.get("expense_id") || null,reason:form.get("reason")}, true)}/>
        <ShipmentEditor {...editor("finance")} title="Registrar o corregir costo efectivo" submit="Guardar costo" fields={<>
          <label>Pagador<select name="paid_by" defaultValue={finance?.paid_by ?? "business"}>
            <option value="business">Negocio</option><option value="customer_direct">Cliente directamente</option>
          </select></label>
          <label>Costo efectivo CRC<input name="cost_crc" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" defaultValue={finance?.cost_crc ?? ""}/></label>
        </>} save={form => void run("finance", {paid_by:form.get("paid_by"),cost_crc:form.get("cost_crc") || null,reason:form.get("reason")}, true)}/>
      </div>}
    </details>}
  </div>;
}
