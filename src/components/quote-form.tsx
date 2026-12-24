"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Plus, Save, Ban, ImagePlus, RotateCcw, UserRoundPlus, X, Check, Minus, ReceiptText, UserRound, ShoppingBag, CircleAlert, ChevronDown } from "lucide-react";
import Swal from "sweetalert2";
import { toast } from "sonner";
import { saveQuote, cancelQuote, operateOrder } from "@/features/orders/actions";
import { uploadQuoteFile } from "@/features/orders/files";
import { totals, money, validateDates, type Quote, type QuoteLine, type ClientOption, type ProductOption, type QuoteFile } from "@/features/orders/domain";

import { saveCatalog } from "@/features/catalog/actions";
import "./quote-form.css";
import { HandHeart, Store, Truck } from "lucide-react";
import { cents, deliveryNames, pieceLabel, type DeliveryType } from "@/features/orders/domain";

const deliveryChoices = [["pickup", Store], ["personal_delivery", HandHeart], ["shipping", Truck]] as const;

type QuoteFormProps = {
  order: Quote;
  initialLines: QuoteLine[];
  clients: ClientOption[];
  products: ProductOption[];
  admin: boolean;
  today: string;
  hasValidPayments?: boolean;
};

function QuickClient({ dialog, onCreated }: {
  dialog: React.RefObject<HTMLDialogElement | null>;
  onCreated: (client: ClientOption) => void;
}) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name")).trim();
    if (!name) return setError("Escribe el nombre del cliente.");
    setError("");
    start(async () => {
      try {
        const result = await saveCatalog("clientes", null, data);
        if (!result.id || result.error) {
          setError(result.error ?? "No se pudo crear el cliente.");
          return;
        }
        onCreated({ id: result.id, name, is_active: true });
        dialog.current?.close();
        toast.success("Cliente guardado y seleccionado");
      } catch {
        setError("Se perdió la conexión. Comprueba si el cliente ya aparece antes de volver a guardarlo.");
      }
    });
  }

  return (
    <dialog ref={dialog} className="quick-client" aria-labelledby="quick-client-title"
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      onClose={() => { dialog.current?.querySelector("form")?.reset(); setError(""); }}>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="quick-client-heading">
          <h2 id="quick-client-title">Nuevo cliente</h2>
          <button type="button" aria-label="Cerrar" className="icon-button" disabled={pending}
            onClick={() => dialog.current?.close()}><X size={20}/></button>
        </div>
        <p>Se guardará en Clientes. Tu pedido seguirá abierto con lo que ya escribiste.</p>
        <label>Nombre del cliente
          <input name="name" maxLength={120} required autoComplete="off" disabled={pending}/>
        </label>
        <label>Teléfono / WhatsApp (opcional)
          <input name="phone" type="tel" maxLength={25} autoComplete="off" disabled={pending}/>
        </label>
        {error && <p role="alert" className="message error">{error}</p>}
        <button className="button primary" disabled={pending}><Check size={18}/>{pending ? "Guardando…" : "Guardar y seleccionar"}</button>
      </form>
    </dialog>
  );
}

function LineEditor({ line, index, pending, editable, stored, amount, update, remove }: {
  line: QuoteLine;
  index: number;
  pending: boolean;
  editable: boolean;
  stored: boolean;
  amount?: string;
  update: (patch: Partial<QuoteLine>) => void;
  remove: () => void;
}) {
  const number = index + 1;
  const qty = Number(line.quantity);
  const [more, setMore] = useState(Boolean(line.notes || line.customization || /[1-9]/.test(line.discount_amount)));
  return (
    <fieldset className={`quote-line ${line.is_active ? "" : "quote-line-inactive"}`} disabled={!editable || pending}>
      <legend>Pieza {number} · {line.product_id ? line.product_sku_snapshot || "Catálogo" : "Personalizada"}{!line.is_active && " · Inactiva"}</legend>
      <div className="piece-fields">
        <div className="piece-size">
        <label>Nombre de la pieza
          <input id={`piece-${number}`} aria-label={`Nombre línea ${number}`} placeholder="Ej. Conejito tejido" value={line.product_name_snapshot}
            readOnly={!!line.product_id} required maxLength={120} onChange={(e) => update({ product_name_snapshot: e.target.value })}/>
        </label>
        <label>Tamaño (cm)
          <input aria-label={`Tamaño en centímetros línea ${number}`} inputMode="decimal" placeholder="Ej. 15"
            value={line.size_cm?.replace(".", ",") ?? ""} maxLength={100} onChange={event => update({size_cm: event.target.value.replace(",", ".")})}/>
        </label>
        </div>
        <div className="piece-price">
          <div>
            <label htmlFor={`qty-${number}`}>Cantidad</label>
            <div className="piece-stepper">
              {editable && <button type="button" aria-label={`Restar una unidad de la línea ${number}`} disabled={!(qty > 1)}
                onClick={() => update({ quantity: String(qty - 1) })}><Minus size={16}/></button>}
              <input id={`qty-${number}`} aria-label={`Cantidad línea ${number}`} inputMode="numeric" pattern="[1-9][0-9]*" required
                maxLength={10} value={line.quantity} onChange={(e) => update({ quantity: e.target.value })}/>
              {editable && <button type="button" aria-label={`Sumar una unidad a la línea ${number}`} disabled={!(qty < 2147483647)}
                onClick={() => update({ quantity: String(qty + 1) })}><Plus size={16}/></button>}
            </div>
          </div>
          <label>Precio (₡) c/u
            <input aria-label={`Precio línea ${number}`} inputMode="decimal" required value={line.unit_price}
              onFocus={(e) => e.target.select()} onChange={(e) => update({ unit_price: e.target.value.replace(",", ".") })}/>
          </label>
        </div>
        <details open={more} onToggle={(event) => setMore(event.currentTarget.open)}>
          <summary>Personalización, descuento y notas <ChevronDown size={17}/></summary>
          <div className="piece-fields">
          <label>Descuento CRC
            <input aria-label={`Descuento línea ${number}`} inputMode="decimal" required value={line.discount_amount}
              onFocus={(e) => e.target.select()} onChange={(e) => update({ discount_amount: e.target.value.replace(",", ".") })}/>
          </label>
            <label>Personalización
              <textarea aria-label={`Personalización línea ${number}`} placeholder="Colores, tamaño, bordado…" rows={2} maxLength={3000}
                value={line.customization} onChange={(e) => update({ customization: e.target.value })}/>
            </label>
            <label>Descripción
              <textarea aria-label={`Descripción línea ${number}`} value={line.description_snapshot} readOnly={!!line.product_id} rows={2}
                maxLength={3000} onChange={(e) => update({ description_snapshot: e.target.value })}/>
            </label>
            <label>Notas de esta pieza
              <textarea aria-label={`Notas línea ${number}`} rows={2} maxLength={3000} value={line.notes} onChange={(e) => update({ notes: e.target.value })}/>
            </label>
          </div>
        </details>
      </div>
      <div className="quote-line-footer">
        <strong>{line.is_active ? "Total" : "Fuera del total"} · {amount ? money(amount) : "Revisa los importes"}</strong>
        {editable && <button type="button" className="piece-toggle" onClick={() => update({ is_active: !line.is_active })}>
          {line.is_active ? <Ban size={16}/> : <RotateCcw size={16}/>} {line.is_active ? "Quitar" : "Recuperar"} pieza {number}
        </button>}
        {editable && !stored && !line.is_active && <button type="button" className="piece-toggle" onClick={remove}>
          <X size={16}/>Descartar pieza sin guardar
        </button>}
      </div>
    </fieldset>
  );
}

export function QuoteForm({order, initialLines, clients, products, admin, today, hasValidPayments}: QuoteFormProps) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [orderId] = useState(order.id);
  const [clientId, setClientId] = useState(order.client_id);
  const [newClients, setNewClients] = useState<ClientOption[]>([]);
  const [title, setTitle] = useState(order.order_name ?? "");
  const [delivery, setDelivery] = useState<DeliveryType | null>(order.quoted_delivery_type ?? null);
  const [savedFee] = useState(() => initialLines.find(line => line.id === order.delivery_item_id));
  const [charge, setCharge] = useState(savedFee?.is_active ?? false);
  const [fee, setFee] = useState(savedFee?.unit_price ?? "");
  const [originalLines] = useState(() => initialLines.filter(line => line.id !== order.delivery_item_id));
  const [lines, setLines] = useState(originalLines);
  const [discount, setDiscount] = useState(order.discount_amount);
  const [date, setDate] = useState(order.order_date);
  const [requested, setRequested] = useState(order.requested_delivery_date);
  const [notes, setNotes] = useState(order.notes);
  const [product, setProduct] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const quote = order.production_status === "quote";
  const editable = order.production_status !== "cancelled";
  const financialEditable = editable && order.production_status !== "delivered";
  const clientEditable = editable && (quote || (admin && !hasValidPayments));
  const historical = admin && date < today;
  const changed = title !== (order.order_name ?? "") || delivery !== (order.quoted_delivery_type ?? null) ||
    charge !== Boolean(savedFee?.is_active) || (charge && fee !== savedFee?.unit_price) ||
    clientId !== order.client_id || discount !== order.discount_amount ||
    date !== order.order_date || requested !== order.requested_delivery_date ||
    notes !== order.notes || lines !== originalLines;
  const availableClients = [...newClients.filter((c) => !clients.some((v) => v.id === c.id)), ...clients]
    .filter((c) => c.id === order.client_id || (clientEditable && (c.is_active || historical)));
  const availableProducts = products.filter((p) => p.is_active || historical);
  const selectedProduct = availableProducts.find((p) => p.id === product);
  const active = lines.filter((l) => l.is_active);
  let preview: ReturnType<typeof totals> | null = null;
  let previewError = "";
  // A single commercial line participates in the same calculations as the pieces.
  // Keep the existing identifier when the charge is removed and later reactivated.
  const feeLine: QuoteLine | undefined = charge || savedFee ? {
    id: savedFee?.id ?? "", product_id: null, product_name_snapshot: "Entrega",
    description_snapshot: "", quantity: "1", unit_price: charge ? fee : savedFee!.unit_price,
    discount_amount: "0", customization: "", notes: "", is_active: charge,
  } : undefined;
  const items = feeLine ? [...lines, feeLine] : lines;
  try {
    if (charge && (!fee || cents(fee) <= 0n)) throw Error("Indica cuánto cobrar por la entrega o desmarca el cobro.");
    preview = totals(items, discount);
  } catch (e) { previewError = (e as Error).message; }

  function addLine() {
    const p = selectedProduct;
    const id = crypto.randomUUID();
    setLines((rows) => [...rows, {
      id, product_id: p?.id ?? null, product_sku_snapshot: p?.sku ?? null,
      product_name_snapshot: p?.name ?? "", description_snapshot: p?.description ?? "",
      quantity: "1", unit_price: p?.base_price ?? "0", discount_amount: "0",
      customization: "", notes: "", is_active: true,
    }]);
    setProduct("");
    const field = p ? `qty-${lines.length + 1}` : `piece-${lines.length + 1}`;
    requestAnimationFrame(() => document.getElementById(field)?.focus());
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    if (!availableClients.some((client) => client.id === clientId)) {
      setError("Elige un cliente disponible para la fecha del pedido.");
      return;
    }
    try {
      if (!preview) throw Error(previewError);
      if (quote && !delivery) throw Error("Elige cómo se entregará el pedido.");
      totals(items, discount);
      validateDates(date, requested, admin, order.revision ? order.order_date : undefined);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    start(async () => {
      const feeId = feeLine ? feeLine.id || crypto.randomUUID() : null;
      const payload = {
        order_name: title.trim(), quoted_delivery_type: delivery, delivery_item_id: feeId,
        client_id: clientId, order_date: date, requested_delivery_date: requested, notes,
        discount_amount: discount,
        items: items.map((line) => ({
          id: line.id || feeId!, product_id: line.product_id, product_name_snapshot: line.product_name_snapshot,
          description_snapshot: line.description_snapshot, quantity: line.quantity,
          unit_price: line.unit_price, discount_amount: line.discount_amount, customization: line.customization,
          notes: line.notes, is_active: line.is_active, size_cm: line.size_cm || null,
        })),
      };
      try {
        const result = quote ? await saveQuote(orderId, order.revision, payload)
          : await operateOrder("amend_order", orderId, order.revision, {
            ...payload, reason: String(data.get("reason") ?? ""), zero_reason: String(data.get("zero_reason") ?? ""),
          });
        if (result.error || !result.id) {
          setError(result.error ?? "No se pudo guardar. Comprueba los datos antes de reintentar.");
          return;
        }
        toast.success(quote ? "Cotización guardada" : "Pedido actualizado");
        router.push("/pedidos/" + result.id);
        router.refresh();
      } catch {
        setError("No se pudo conectar. Tus cambios siguen en pantalla. Verifica el pedido antes de reintentar.");
      }
    });
  }

  return <>
    <form id="quote-editor" onInvalidCapture={event => {if (event.target instanceof HTMLElement) { const fold = event.target.closest("details"); if (fold) fold.open = true; }}} className="quote-form quote-editor" data-unsaved={changed} onSubmit={submit} aria-busy={pending}>
      <div className="quote-body">
        <section className="panel">
          <h2><UserRound size={21}/>Datos del pedido</h2>
          <fieldset className="piece-fields order-data" disabled={!editable || pending}>
            <label>Nombre del pedido
              <input name="order_name" maxLength={120} placeholder="Ej. Conejitos para Sofía" value={title}
                onChange={event => setTitle(event.target.value)}/>
            </label>
            <div className="quote-client-picker">
              <label>Cliente
                <select name="client_id" required value={clientId} disabled={!clientEditable}
                  onChange={(event) => setClientId(event.target.value)}>
                  <option value="">{availableClients.length ? "Selecciona un cliente" : "Sin clientes"}</option>
                  {availableClients.map((c) => <option key={c.id} value={c.id}>{c.name}{!c.is_active ? " · Inactivo" : ""}</option>)}
                </select>
              </label>
              {clientEditable && <button type="button" className="button secondary" aria-haspopup="dialog" title="Nuevo cliente"
                onClick={() => dialog.current?.showModal()}><UserRoundPlus size={19}/><span>Nuevo cliente</span></button>}
            </div>
            {editable && !quote && admin && hasValidPayments && <p className="quote-tip">Hay pagos registrados. El cliente ya no se puede cambiar.</p>}
            {admin && editable && !quote && clientId !== order.client_id && (
              <label>Motivo del cambio de cliente<textarea name="reason" required maxLength={1000}/></label>
            )}
            {quote ? <fieldset className="delivery-picker">
              <legend>¿Cómo lo recibirá?</legend>
              <div>
                {deliveryChoices.map(([mode, Icon]) => <label key={mode}>
                  <input type="radio" name="delivery" value={mode} required checked={delivery === mode}
                    onChange={() => { setDelivery(mode); if (mode === "pickup") setCharge(false); }}/>
                  <Icon size={20} aria-hidden/>{deliveryNames[mode]}
                  {delivery === mode && <Check size={14} aria-hidden/>}
                </label>)}
              </div>
            </fieldset> : delivery && <p className="quote-tip">Modalidad cotizada · {deliveryNames[delivery]}</p>}
            {delivery && delivery !== "pickup" && <div className="delivery-charge">
              <label><input type="checkbox" checked={charge} disabled={!financialEditable}
                onChange={event => setCharge(event.target.checked)}/>Cobrar entrega al cliente</label>
              {charge && <label>Importe de entrega (CRC)
                <input inputMode="decimal" required placeholder="0,00" value={fee} disabled={!financialEditable}
                  onFocus={event => event.target.select()} onChange={event => setFee(event.target.value.replace(",", "."))}/>
              </label>}
            </div>}
            <label>Entrega solicitada
              <input name="requested_delivery_date" type="date" required min={date}
                value={requested} onChange={(event) => setRequested(event.target.value)}/>
            </label>
            <details open={!!order.notes || order.order_date !== today}>
              <summary>Notas y fecha del pedido</summary>
              <div className="piece-fields">
              <label>Fecha del pedido
                <input name="order_date" type="date" required max={today} min={admin ? undefined : order.order_date}
                  value={date} readOnly={!admin} onChange={(event) => setDate(event.target.value)} />
              </label>
            {historical && <p className="quote-tip">Registro histórico. La fecha real de creación se conserva.</p>}
            <label>Observaciones (opcional)
              <textarea name="notes" rows={2} placeholder="Ej. Entregar en bolsa de regalo" maxLength={3000}
                value={notes} onChange={(event) => setNotes(event.target.value)}/>
            </label>
              </div>
            </details>
          </fieldset>
        </section>

        <section className="panel">
          <h2><ShoppingBag size={21}/>{editable ? "¿Qué vas a hacer?" : "Piezas del pedido"}</h2>
          <div className="quote-lines">
            {lines.map((line, index) => (
              <LineEditor key={line.id} line={line} index={index} amount={preview?.lines[index]} pending={pending}
                editable={financialEditable} stored={originalLines.some((l) => l.id === line.id)}
                update={(patch) => setLines((rows) => rows.map((item) => item.id === line.id ? { ...item, ...patch } : item))}
                remove={() => setLines((rows) => rows.filter((item) => item.id !== line.id))}/>
            ))}
          </div>
          {financialEditable && <div className={availableProducts.length ? "piece-picker" : "piece-picker single-choice"}>
            {availableProducts.length > 0 && <label>Elige una pieza o crea una a medida
              <select aria-label="Producto de catálogo" value={selectedProduct?.id ?? ""}
                onChange={(event) => setProduct(event.target.value)} disabled={pending}>
                <option value="">Personalizada · sin catálogo</option>
                {availableProducts.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku}{p.is_active ? "" : " · Inactivo"}</option>)}
              </select>
            </label>}
            <button type="button" className="button secondary" disabled={pending} onClick={addLine}>
              <Plus size={18}/>Agregar pieza
            </button>
          </div>}
          {!active.length && <p className="quote-tip">{quote
            ? "Puedes guardar la cotización sin productos y completarla antes de confirmar."
            : "Este pedido no tiene productos activos."}</p>}
        </section>
      </div>

      <section className="panel quote-summary">
        <h2><ReceiptText size={21}/>Resumen</h2>
        {active.length > 0 && <ul className="piece-list">
          {lines.map((line,index) => line.is_active && <li key={line.id}>
            <span><strong>{line.quantity || "—"} × </strong>{pieceLabel({...line, product_name_snapshot:line.product_name_snapshot || "Pieza personalizada"})}</span>
            {preview && <span>{money(preview.lines[index])}</span>}
          </li>)}
        </ul>}
        <details open={/[1-9]/.test(order.discount_amount)}>
          <summary>Descuento del pedido</summary>
          <label>Descuento general CRC
          <input inputMode="decimal" required disabled={!financialEditable || pending} value={discount}
            onFocus={(event) => event.target.select()} onChange={(event) => setDiscount(event.target.value.replace(",", "."))}/>
          </label>
        </details>
        {preview ? (
          <dl aria-live="polite">
            {charge && <><dt>Entrega</dt><dd>{money(fee)}</dd></>}
            {cents(discount) > 0n && <><dt>Subtotal</dt><dd>{money(preview.subtotal)}</dd><dt>Descuento</dt><dd>−{money(discount)}</dd></>}
            <dt className="piece-total">{quote ? "Total cotizado" : "Total del pedido"}</dt>
            <dd className="piece-total"><strong>{money(preview.total)}</strong></dd>
          </dl>
        ) : <p role="alert" className="message error"><CircleAlert size={16}/>{previewError}</p>}
        {admin && financialEditable && !quote && preview?.total === "0.00" &&
          <label>Motivo de nueva autorización de total cero<textarea name="zero_reason" maxLength={1000}/></label>}
        {error && <p role="alert" className="message error">{error}</p>}
        {quote && <p className="quote-tip">Podrás editarla antes de confirmar el pedido.</p>}
        {editable && <button className="button primary" disabled={pending || !preview}>
          <Save size={18}/>{pending ? "Guardando…" : quote ? "Guardar cotización" : "Guardar cambios"}
        </button>}
      </section>
    </form>
    {clientEditable && <QuickClient dialog={dialog} onCreated={(client) => {
      setNewClients((current) => [...current, client]);
      setClientId(client.id);
    }}/>}
  </>;
}
export function CancelQuoteButton({ id, revision }: { id: string; revision: number }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [error, setError] = useState("");
  return <><button type="button" className="button secondary danger-action" disabled={pending} aria-busy={pending} onClick={async () => {
    const result = await Swal.fire({ title: "Cancelar cotización", text: "Se conservará el historial. Esta acción no permite reactivar la cotización.", input: "textarea", inputLabel: "Motivo obligatorio", inputAttributes: { maxlength: "1000" }, showCancelButton: true, confirmButtonText: "Cancelar cotización", cancelButtonText: "Volver", confirmButtonColor: "#D92D47", inputValidator: (value) => !value.trim() ? "Escribe el motivo" : undefined });
    if (!result.isConfirmed) return;
    start(async () => { try { const response = await cancelQuote(id, revision, result.value); if (response.error) setError(response.error); else { toast.success("Cotización cancelada"); router.refresh(); } } catch { setError("No se pudo conectar. Comprueba el estado antes de reintentar."); } });
  }}><Ban size={18}/>Cancelar cotización</button>{error && <p role="alert" className="message error">{error}</p>}</>;
}
export function QuoteFiles({ id, files, editable }: { id: string; files: QuoteFile[]; editable: boolean }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [error, setError] = useState("");
  return <section><p className="muted">Imágenes privadas JPEG, PNG o WebP. Hasta 5 MB y 25 megapíxeles, sin animación. Reemplazar conserva la versión anterior.</p>
    {!files.length && <p>No hay referencias todavía.</p>}
    <div className="image-grid">{files.map((file) => <figure key={file.id} className="image-card"><a href={`/api/order-file/${file.id}`} target="_blank" rel="noreferrer"><Image unoptimized src={`/api/order-file/${file.id}`} width={400} height={300} alt={file.caption || "Referencia del pedido"}/></a><figcaption>{file.caption || "Referencia"} · {file.is_active ? "Vigente" : "Versión anterior"}</figcaption></figure>)}</div>
    {editable && <form aria-busy={pending}
      onChange={event => { event.currentTarget.dataset.unsaved = "true"; }}
      onReset={event => { delete event.currentTarget.dataset.unsaved; }}
      onSubmit={(event) => { event.preventDefault(); const element = event.currentTarget; const data = new FormData(element); setError(""); start(async () => { try { const result = await uploadQuoteFile(id, data); if (result.error) setError(result.error); else { element.reset(); toast.success("Referencia guardada"); router.refresh(); } } catch { setError("No se pudo conectar. Intenta nuevamente."); } }); }}>
      <fieldset className="quote-fields" disabled={pending}><label>Imagen de referencia<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required /></label><label>Descripción de referencia<input name="caption" maxLength={300}/></label>
        <label>Reemplazar referencia<select name="replaces"><option value="">Agregar nueva referencia</option>{files.filter((f) => f.is_active).map((f) => <option key={f.id} value={f.id}>{f.caption || f.id.slice(0,8)}</option>)}</select></label>
        <button className="button secondary"><ImagePlus size={18}/>{pending ? "Subiendo…" : "Guardar referencia"}</button></fieldset>
    </form>}{error && <p role="alert" className="message error">{error}</p>}
  </section>;
}
