"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ArrowRight, Undo2, Ban, Wallet, ReceiptText } from "lucide-react";
import Swal from "sweetalert2";
import { toast } from "sonner";
import { ActionDialog } from "@/components/action-dialog";
import { CancelQuoteButton } from "@/components/quote-form";
import { CollapsibleRow } from "@/components/collapsible-row";
import { operateOrder, type OrderOperation } from "@/features/orders/actions";
import { money, cents, decimal, orderStates, type Quote, type Payment, type PaymentSummary, type OrderEvent } from "@/features/orders/domain";

import styles from './order-operations.module.css';

const methods: Record<string, string> = { cash: "Efectivo", sinpe_movil: "SINPE Móvil", transfer: "Transferencia", card: "Tarjeta", other: "Otro" };
const events: Record<string, string> = { "order.confirmed": "Confirmación", "order.deposit_override": "Adelanto especial", "order.zero_authorized": "Total cero autorizado", "order.payment_recorded": "Pago registrado", "order.payment_voided": "Pago anulado", "order.production_override": "Producción autorizada con adelanto pendiente", "order.transitioned": "Cambio de estado", "order.reversed": "Retroceso autorizado", "order.reopened": "Pedido reabierto", "order.delivered": "Entrega", "order.cancelled": "Cancelación", "quote.cancelled": "Cotización cancelada", "order.client_changed": "Cambio de cliente", "order.financial_changed": "Modificación comercial", "order.dates_corrected": "Corrección de fechas" };
const date = (value: string) => new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", dateStyle: "medium", timeStyle: "short", hourCycle: "h23" }).format(new Date(value));
const effective = (data: FormData, key: string) => data.get(key) ? { [key]: `${data.get(key)}-06:00` } : {};

type OrderProps = {
  order: Quote;
  summary: PaymentSummary;
  payments: Payment[];
  admin: boolean;
  defaultDeposit: string;
  hasItems: boolean;
  children?: React.ReactNode;
};

const changes = {
  in_production: "Empezar producción",
  ready: "Marcar como listo",
  delivered: "Marcar como entregado",
};

const financialStates = {
  no_deposit: "Sin adelanto",
  partially_paid: "Abonado",
  paid: "Pagado",
};

function depositPreview(total: string, percentage: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(percentage) || percentage.length > 100) return null;
  const percent = cents(percentage);
  if (percent > 10000n) return null;
  // Importe en céntimos y porcentaje en centésimas. HALF UP, como al confirmar.
  return money(decimal((cents(total) * percent + 5000n) / 10000n));
}

function useOrderActions(order: Quote) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  function run(operation: OrderOperation, payload: Record<string, unknown>, success: string) {
    setError("");
    start(async () => {
      try {
        const result = await operateOrder(operation, order.id, order.revision, payload);
        if (result.error) { setError(result.error); return; }
        toast.success(success);
        router.refresh();
      } catch {
        setError("No se pudo conectar. Conservamos tus datos. Comprueba el estado antes de reintentar.");
      }
    });
  }

  async function critical(title: string, text: string, reason = false, destructive = false) {
    if (document.querySelector('.quote-editor[data-unsaved="true"]')) {
      setError("Hay cambios sin guardar en el pedido. Guárdalos antes de continuar.");
      return { isConfirmed: false, value: undefined };
    }
    return Swal.fire({
      title, text,
      input: reason ? "textarea" : undefined,
      inputLabel: reason ? "Motivo obligatorio" : undefined,
      inputAttributes: { maxlength: "1000" },
      inputValidator: reason ? (value: string) => !value.trim() ? "Escribe el motivo" : undefined : undefined,
      showCancelButton: true, confirmButtonText: destructive ? title : "Confirmar", cancelButtonText: "Volver",
      confirmButtonColor: destructive ? "#D92D47" : "#A70459",
    });
  }

  const warning = error && <p ref={errorRef} tabIndex={-1} role="alert" className="message error">{error}</p>;
  return {pending, setError, warning, run, critical};
}

function clearPaymentFragment() {
  if (location.hash === "#pago") history.replaceState(history.state, "", location.pathname + location.search);
}

export function OrderOperations({ order, summary, payments, admin, defaultDeposit, hasItems, children }: OrderProps) {
  const {pending, warning, setError, run, critical} = useOrderActions(order);
  const [special, setSpecial] = useState("");
  const [amount, setAmount] = useState("");
  const [panel, setPanel] = useState<"pay" | "payments" | null>(null);
  const [dirty, setDirty] = useState(false);
  const state = order.production_status;
  const next = state === "confirmed" ? "in_production" : state === "in_production" ? "ready" : state === "ready" ? "delivered" : null;
  const cancelled = state === "cancelled";
  const zero = cents(order.total) === 0n;
  const remaining = cents(summary.balance);
  const due = cents(summary.operational_deposit_required ?? "0") - cents(summary.paid);
  const depositPending = state === "confirmed" && !summary.deposit_covered;
  const estimate = state === "quote" ? depositPreview(order.total, special || defaultDeposit) : null;
  const readyForPayment = !!order.confirmed_at && !cancelled && remaining > 0n;

  useEffect(() => {
    if (!readyForPayment) return;
    const showPayment = () => { if (location.hash === "#pago") setPanel("pay"); };
    const frame = requestAnimationFrame(showPayment);
    window.addEventListener("hashchange", showPayment);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", showPayment);
    };
  }, [readyForPayment]);

  function choosePanel(nextPanel: typeof panel) {
    if (pending) return;
    if (!nextPanel) {
      clearPaymentFragment();
      setDirty(false);
      setAmount("");
    }
    setError("");
    setPanel(nextPanel);
  }

  async function confirmOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!estimate) { setError("Usa un porcentaje entre 0 y 100, con hasta dos decimales."); return; }
    const data = new FormData(event.currentTarget);
    const result = await critical("Confirmar pedido",
      "Total de " + money(order.total) + ". Adelanto previsto de " + estimate +
      ". Recibirá un número definitivo y no podrá volver a cotización.");
    if (result.isConfirmed) run("confirm_order", {
      ...effective(data, "confirmed_at"),
      ...(admin ? { deposit_percentage: special, zero_reason: String(data.get("zero_reason") ?? "") } : {}),
    }, "Pedido confirmado");
  }

  async function advance() {
    if (!next) return;
    const explanation = depositPending
      ? "Todavía falta parte del adelanto. Indica por qué autorizas comenzar sin cubrirlo."
      : next === "delivered"
        ? "Se registrará la entrega ahora." + (remaining > 0n ? " Podrás cobrar los " + money(summary.balance) + " pendientes después." : "")
        : next === "in_production"
          ? "Podrás empezar a medir el tiempo de trabajo en este pedido."
          : "El pedido quedará listo para entregar. Asegúrate de haber terminado las sesiones de trabajo.";
    const result = await critical(changes[next], explanation, depositPending);
    if (result.isConfirmed) run("transition_order", { state: next, ...(depositPending ? { reason: result.value } : {}) }, "Pedido actualizado");
  }

  async function registerPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      if (cents(amount) <= 0n || cents(amount) > remaining) throw Error("El monto debe ser positivo y no superar el saldo.");
    } catch (e) { setError((e as Error).message); return; }
    const method = String(data.get("payment_method"));
    const result = await critical("Registrar pago", money(amount) + " · " + methods[method] +
      ". El saldo quedará en " + money(decimal(remaining - cents(amount))) + ". Para corregir un pago hay que anularlo.");
    if (!result.isConfirmed) return;
    clearPaymentFragment();
    run("register_payment", {
      amount, payment_method: method, payment_type: data.get("payment_type"),
      reference: data.get("reference"), notes: data.get("notes"), ...effective(data, "payment_date"),
    }, "Pago registrado");
  }

  if (cancelled && !order.confirmed_at) return null;

  return (
    <div className={"quote-form " + styles.operations} aria-busy={pending}>
      {!panel && warning}
      {state === "quote" && (
        <details open className={"panel " + styles.card}>
          <summary><span className={styles.bar}>Total cotizado<strong>{money(order.total)}</strong></span></summary>
          {hasItems ? (
            <form onSubmit={confirmOrder}>
              <fieldset className={styles.fields} disabled={pending}>
                <p className={styles.hint}>Adelanto previsto ({special || defaultDeposit} %) · <strong>{estimate ?? "Revisa el porcentaje"}</strong></p>
                {admin && (
                  <details>
                    <summary>Cambiar adelanto o fecha de confirmación</summary>
                    <div className={styles.pair}>
                      <label>Porcentaje especial (opcional)
                        <input name="deposit_percentage" inputMode="decimal" maxLength={6} placeholder={defaultDeposit}
                          value={special} onChange={event => setSpecial(event.target.value.replace(",", "."))}/>
                      </label>
                      <label>Confirmación histórica (hora Costa Rica)<input name="confirmed_at" type="datetime-local"/></label>
                    </div>
                  </details>
                )}
                {zero && (admin
                  ? <label>Motivo para autorizar total cero<textarea name="zero_reason" required maxLength={1000}/></label>
                  : <p className="message">Solo Administración puede autorizar un pedido con total cero.</p>)}
                <button className="button primary" disabled={!admin && zero}><Check size={18}/>Confirmar pedido</button>

              </fieldset>
            </form>
          ) : <p className={styles.hint}>Toca el lápiz junto al nombre para agregar una pieza y guarda la cotización antes de confirmar.</p>}
        </details>
      )}

      {order.confirmed_at && (
        <>
          <div className={children ? styles.duo : undefined}>
            {children}
            <details open className={"panel " + styles.card}>
              <summary>
                <span className={styles.bar}>Cobros
                  <span className={styles.status}>{financialStates[summary.financial_status]}</span>
                </span>
              </summary>
              <dl className={styles.amounts}>
                <div><dt>Total</dt><dd>{money(summary.total)}</dd></div>
                <div><dt>Pagado</dt><dd>{money(summary.paid)}</dd></div>
                <div><dt>Saldo</dt><dd>{money(summary.balance)}</dd></div>
              </dl>
              <p className={styles.hint}>
                Adelanto para empezar · <strong>{money(summary.operational_deposit_required ?? "0")}</strong>
                {" · "}{summary.deposit_covered ? "Cubierto" : "Pendiente"}
              </p>
              {depositPending && (
                <p className={styles.callout}>
                  Faltan <strong>{money(decimal(due))}</strong> de adelanto para empezar la producción.
                </p>
              )}
              {next && !depositPending && (
                <button className="button primary" disabled={pending} onClick={advance}>
                  <ArrowRight size={18}/>{changes[next]}
                </button>
              )}
              {state === "delivered" && readyForPayment &&
                <p className={styles.hint}>Puedes cobrar el saldo sin reabrir el pedido.</p>}
              {readyForPayment && (
                <ActionDialog title="Registrar un pago" id="pago" disabled={pending}
                  className={depositPending ? "button primary" : "button secondary"}
                  trigger={<><Wallet size={18}/>Registrar un pago</>}
                  open={panel === "pay"} onOpenChange={open => choosePanel(open ? "pay" : null)}>
              <form onSubmit={registerPayment} aria-busy={pending} data-unsaved={dirty || !!amount}
                onChange={() => setDirty(true)}>
                <fieldset className={styles.fields} disabled={pending}>
                  <p className={styles.hint}>{order.order_name || order.order_number} · {order.client_snapshot.name}</p>
                  <div className={styles.shortcuts}>
                    {due > 0n && due !== remaining && (
                      <button type="button" onClick={() => setAmount(decimal(due))}>
                        {cents(summary.paid) === 0n ? "Adelanto" : "Completar adelanto"} · {money(decimal(due))}
                      </button>
                    )}
                    <button type="button" onClick={() => setAmount(decimal(remaining))}>Saldo total · {money(summary.balance)}</button>
                  </div>
                  <div className={styles.pair}>
                    <label>Monto CRC
                      <input name="amount" inputMode="decimal" placeholder="0,00" value={amount} required
                        onChange={event => setAmount(event.target.value.replace(",", "."))}/>
                    </label>
                    <label>Método
                      <select name="payment_method">{Object.entries(methods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
                    </label>
                  </div>
                  <details>
                    <summary>Más datos del pago</summary>
                    <div className={styles.pair}>
                      <label>Tipo de pago (opcional)<input name="payment_type" maxLength={100} placeholder="Adelanto, pago final…"/></label>
                      <label>Referencia<input name="reference" maxLength={300}/></label>
                      <label>Observación<textarea name="notes" maxLength={3000}/></label>
                      {admin && <label>Fecha histórica (hora Costa Rica)<input name="payment_date" type="datetime-local"/></label>}
                    </div>
                  </details>
                  {panel === "pay" && warning}
                  <button className="button primary"><Check size={18}/>Registrar pago</button>
                </fieldset>
              </form>
                </ActionDialog>
              )}
              {admin && depositPending && (
                <button className={styles.textAction} disabled={pending} onClick={advance}>
                  Autorizar inicio sin cubrir adelanto
                </button>
              )}
              {payments.length > 0 && (
                <ActionDialog title="Pagos registrados" wide disabled={pending}
                  className={styles.textAction} label={`Pagos registrados (${payments.length})`}
                  trigger={<><ReceiptText size={17}/>Pagos registrados ({payments.length})</>}
                  open={panel === "payments"} onOpenChange={open => choosePanel(open ? "payments" : null)}>
              {panel === "payments" && warning}
              <div className="catalog-table-wrap" aria-busy={pending}>
                <table className={"catalog-table " + styles.payments}>
                  <thead>
                    <tr><th>Fecha</th><th>Monto</th><th>Datos del pago</th><th>Estado</th>{admin && <th>Acción</th>}</tr>
                  </thead>
                  <tbody>{payments.map(p => (
                    <CollapsibleRow key={p.id} title={money(p.amount)} label={`Pago de ${money(p.amount)} del ${date(p.payment_date)}`}
                      subtitle={date(p.payment_date)} badge={p.status === "valid" ? "Válido" : "Anulado"}>
                      <td data-label="Fecha" data-summary>{date(p.payment_date)}</td>
                      <td data-label="Monto" data-summary>{money(p.amount)}</td>
                      <td data-label="Datos del pago">
                        {p.payment_type && <small>{p.payment_type}</small>}{methods[p.payment_method]}
                        <small>{p.reference}</small><small>{p.notes}</small>
                      </td>
                      <td data-label="Estado" data-summary={!p.void_reason || undefined}>{p.status === "valid" ? "Válido" : "Anulado"}<small>{p.void_reason}</small></td>
                      {admin && <td data-summary={p.status !== "valid" || undefined}>{p.status === "valid" &&
                        <button className="button secondary danger-action" disabled={pending} onClick={async () => {
                          const result = await critical("Anular pago", money(p.amount) + ". Se recalculará el saldo y el pago permanecerá en el historial.", true, true);
                          if (result.isConfirmed) run("void_payment", { payment_id: p.id, reason: result.value }, "Pago anulado");
                        }}><Ban size={16}/>Anular pago</button>}
                      </td>}
                    </CollapsibleRow>
                  ))}</tbody>
                </table>
              </div>
                </ActionDialog>
              )}
            </details>
          </div>
        </>
      )}
    </div>
  );
}

type EditorSection = "data" | "dates" | "state";

export function OrderEditor({ order, admin, children }: Pick<OrderProps, "order" | "admin" | "children">) {
  const {pending, warning, setError, run, critical} = useOrderActions(order);
  const [section, setSection] = useState<EditorSection>("data");
  const [datesEdited, setDatesEdited] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const state = order.production_status;
  const previous = state === "in_production" ? "confirmed" : state === "ready" ? "in_production" : state === "delivered" ? "ready" : null;
  const administrative = admin && !!order.confirmed_at && state !== "cancelled";
  const canChangeState = state === "quote" || administrative;
  const sections: [EditorSection, string][] = [["data", "Pedido"]];
  if (administrative) sections.push(["dates", "Fechas históricas"]);
  if (canChangeState) sections.push(["state", "Estado"]);

  function select(next: EditorSection) {
    if (next === section || pending || container.current?.querySelector('[aria-busy="true"]')) return;
    if (container.current?.querySelector('[data-unsaved="true"]')) {
      setError("Guarda los cambios antes de cambiar de sección. Para descartarlos, cierra la ventana.");
      return;
    }
    setError("");
    setSection(next);
  }

  async function correctDates(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!data.get("confirmed_at") && !data.get("delivered_at")) {
      setError("Indica la fecha que necesitas corregir.");
      return;
    }
    const reason = String(data.get("reason")).trim();
    if (!reason) return setError("Escribe el motivo de la corrección.");
    const result = await critical("Corregir fechas", "Las fechas anteriores y el motivo quedarán en el historial.");
    if (result.isConfirmed) run("correct_order_dates", {
      ...effective(data, "confirmed_at"), ...effective(data, "delivered_at"), reason,
    }, "Fechas corregidas");
  }

  return <div ref={container} className={styles.editor} aria-busy={pending}>
    {sections.length > 1 && <div className={styles.sections} role="group" aria-label="Opciones del pedido">
      {sections.map(([key, name]) => (
        <button key={key} type="button" aria-pressed={section === key} disabled={pending}
          onClick={() => select(key)}>{name}</button>
      ))}
    </div>}
    {warning}
    {section === "data" && children}
    {section === "dates" && administrative && order.confirmed_at && (
      <form onSubmit={correctDates} aria-busy={pending} data-unsaved={datesEdited}
        onChange={event => setDatesEdited([...new FormData(event.currentTarget).values()].some(Boolean))}>
        <fieldset className={styles.fields} disabled={pending}>
          <p className={styles.hint}>Solo cambia la fecha real que esté equivocada. La fecha solicitada por el cliente se edita en «Pedido».</p>
          <div className={order.delivered_at ? styles.pair : undefined}>
            <label>Nueva fecha de confirmación
              <span className={styles.hint}>Actual · {date(order.confirmed_at)}</span>
              <input type="datetime-local" name="confirmed_at" aria-label="Nueva fecha de confirmación"/>
            </label>
            {order.delivered_at && <label>Nueva fecha de entrega
              <span className={styles.hint}>Actual · {date(order.delivered_at)}</span>
              <input type="datetime-local" name="delivered_at" aria-label="Nueva fecha de entrega"/>
            </label>}
          </div>
          <p className={styles.hint}>Hora de Costa Rica. Se deben respetar el año de confirmación y las fechas de los pagos.</p>
          <label>Motivo de corrección<textarea name="reason" required rows={2} maxLength={1000}/></label>
          <button className="button secondary">Corregir fechas</button>
        </fieldset>
      </form>
    )}
    {section === "state" && canChangeState && <section className={styles.stateChanges}>
      <h3>{orderStates[state]}</h3>
      <p className={styles.hint}>Estos cambios requieren un motivo y quedarán en el historial.</p>
      {state === "quote" ? <CancelQuoteButton id={order.id} revision={order.revision}/> : <>
        {previous && <button className="button secondary" disabled={pending} onClick={async () => {
          const result = await critical("Volver a " + orderStates[previous], "Se conservará el estado anterior en el historial.", true);
          if (result.isConfirmed) run("transition_order", { state: previous, reason: result.value }, "Estado actualizado");
        }}><Undo2 size={18}/>Volver a {orderStates[previous]}</button>}
        {state !== "delivered" && <button className="button secondary danger-action" disabled={pending} onClick={async () => {
          const result = await critical("Cancelar pedido", "La cancelación es definitiva. Los pagos se conservan y no habrá devolución automática.", true, true);
          if (result.isConfirmed) run("transition_order", { state: "cancelled", reason: result.value }, "Pedido cancelado");
        }}><Ban size={18}/>Cancelar pedido</button>}
      </>}
    </section>}
  </div>;
}

export function OrderHistory({ history, order, deposit }: { history: OrderEvent[]; order: Quote; deposit?: string | null }) {
  return (
    <>
    {order.confirmed_at && <div className={styles.original}>
      <p>Confirmado el {date(order.confirmed_at)}</p>
      {order.delivered_at && <p>Entregado el {date(order.delivered_at)}</p>}
      {deposit && <p>Adelanto original ({order.deposit_percentage_applied} %) · {money(deposit)}</p>}
    </div>}
    {!history.length && <p className={styles.hint}>No hay operaciones registradas todavía.</p>}
    <ol className="order-history">{history.map(e => (
      <li key={e.event_id}>
        <strong>{events[e.action] ?? "Operación registrada"}</strong>
        <span>{date(e.happened_at)} · {e.actor}</span>
        {e.from_state && e.to_state &&
          <span>{orderStates[e.from_state as keyof typeof orderStates]} → {orderStates[e.to_state as keyof typeof orderStates]}</span>}
        {e.reason && <p>{e.reason}</p>}
      </li>
    ))}</ol>
    </>
  );
}
