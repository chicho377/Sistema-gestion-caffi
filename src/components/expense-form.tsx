"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, Ban, Upload, Tags, Paperclip, ShoppingBag, NotebookPen, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { reclassifyExpense, registerExpense, editExpenseNotes, voidExpense, previewExpenseRate, expenseOrderOptions, expenseLineOptions, type ExpenseResult } from "@/features/expenses/actions";
import { uploadExpenseFile } from "@/features/expenses/files";
import { type Expense, type ExpenseCategory, type ExpenseRate, type ExpenseFile, fallbackWarning } from "@/features/expenses/domain";
import { cents, businessDate, orderLabel, money } from "@/features/orders/domain";
import { paymentMethods } from "@/features/manual-income/domain";
import { ActionDialog } from "./action-dialog";
import { ExpenseCategoryForm } from "./expense-category-form";
import entry from "./money-entry.module.css";
import styles from "./expense-form.module.css";

type OrderOption = { id: string; order_name: string | null; order_number: string | null; order_date: string; client_name: string | null };
type LineOption = { id: string; product_name_snapshot: string };
type ExpenseFormProps = {
  id: string;
  admin: boolean;
  categories: ExpenseCategory[];
  newCategoryId?: string;
  expense?: Expense;
  files?: ExpenseFile[];
  initialOrder?: OrderOption;
  initialLines?: LineOption[];
};

function ExpenseCategoryPicker({ categories, newCategoryId }: Pick<ExpenseFormProps, "categories" | "newCategoryId">) {
  const [value, setValue] = useState("");
  const [created, setCreated] = useState<ExpenseCategory[]>([]);
  const [nextId, setNextId] = useState(newCategoryId);
  const rows = [...categories, ...created.filter(item => !categories.some(row => row.id === item.id))];
  return <div className={styles.category}>
    <label>Categoría
      <select name="category_id" required value={value} onChange={e => setValue(e.target.value)}>
        <option value="">{rows.length ? "Selecciona" : "Usa el botón +"}</option>
        {rows.filter(c => c.is_active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
    {nextId && <ExpenseCategoryForm id={nextId} onCreate={item => {
      setCreated(current => [...current, item]);
      setNextId(crypto.randomUUID());
      setValue(item.id);
    }}/>}
  </div>;
}

function LinkedOrder({ initialOrder, initialLines = [], onError, lookup }: {
  initialOrder?: OrderOption; initialLines?: LineOption[]; onError: (error: string) => void;
  lookup: (fn: () => Promise<void>) => void;
}) {
  const [search,setSearch] = useState("");
  const [searchOpen,setSearchOpen] = useState(false);
  const [retry,setRetry] = useState(0);
  const [result,setResult] = useState<{query:string; orders:OrderOption[]; error?:string} | null>(null);
  const [order,setOrder] = useState(initialOrder);
  const [lines,setLines] = useState(initialLines);
  // Una búsqueda nueva mantiene el pedido y la pieza elegidos hasta que se cambie la selección.
  const response = searchOpen && result?.query === search ? result : null;
  const choices = response?.orders ?? [];
  const options = order ? [order, ...choices.filter(item => item.id !== order.id)] : choices;
  useEffect(() => {
    if (!searchOpen) return;
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await expenseOrderOptions(search);
        if (current) setResult({query:search, orders:response.orders ?? [], error:response.error});
      } catch {
        if (current) setResult({query:search, orders:[], error:"No se pudieron consultar los pedidos."});
      }
    }, search.trim() ? 250 : 0);
    return () => { current=false; window.clearTimeout(timer); };
  }, [searchOpen, search, retry]);

  function chooseOrder(value: string) {
    onError("");
    const next = options.find(item => item.id === value);
    if (!next) {
      setOrder(undefined);
      setLines([]);
      return;
    }
    lookup(async () => {
      try {
        const result = await expenseLineOptions(next.id);
        if (result.error) onError(result.error);
        else {
          setOrder(next);
          setLines(result.lines ?? []);
        }
      } catch {
        onError("No se pudieron consultar las piezas del pedido.");
      }
    });
  }

  return <section className={entry.sheet} aria-label="Pedido asociado">
    <details onToggle={event => {setSearchOpen(event.currentTarget.open); setResult(null);}}>
      <summary><ShoppingBag size={17} aria-hidden/>{order ? "Buscar otro pedido" : "Vincular a un pedido"}</summary>
      <label>Nombre del pedido, cliente o número
        <input type="search" value={search} onChange={e => setSearch(e.target.value)}
          maxLength={100} enterKeyHint="search" autoComplete="off"
          onKeyDown={event => {if(event.key === "Enter") event.preventDefault();}}/>
      </label>
      {response?.error ? <>
        <p role="alert" className="message error">{response.error}</p>
        <button type="button" className="button secondary" onClick={() => {setResult(null); setRetry(n => n + 1);}}>Reintentar</button>
      </> : <p role="status" className={entry.hint}>
        {!response ? "Buscando pedidos…" : !choices.length
          ? search.trim() ? "Sin coincidencias. Prueba con otro nombre o número." : "Todavía no hay pedidos."
          : search.trim() ? "Elige un pedido de la lista." : "Pedidos recientes, hasta 25 resultados."}
      </p>}
    </details>
    {options.length > 0 && <div className={entry.fields}>
      <label>Pedido
        <select name="order_id" value={order?.id ?? ""} onChange={e => chooseOrder(e.target.value)}>
          <option value="">Sin pedido</option>
          {options.map(o => <option key={o.id} value={o.id}>{orderLabel(o)} · {o.order_date}</option>)}
        </select>
      </label>
      {order && <label>Pieza (opcional)
        <select key={order.id} name="order_item_id">
          <option value="">Todo el pedido</option>
          {lines.map(line => <option key={line.id} value={line.id}>{line.product_name_snapshot}</option>)}
        </select>
      </label>}
    </div>}
    {order && <p className={entry.hint} role="status">Pedido vinculado · {orderLabel(order)}</p>}
  </section>;
}

export function ExpenseForm({ id, admin, newCategoryId, categories, expense, files = [], initialOrder, initialLines }: ExpenseFormProps) {
  const router = useRouter();
  const [pending,start] = useTransition();
  const [lookingUp,startLookup] = useTransition();
  const [error,setError] = useState("");
  const [invalid,setInvalid] = useState<"amount" | "description" | "date" | null>(null);
  const [checkRecord,setCheckRecord] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [currency,setCurrency] = useState("CRC");
  const [customDate,setCustomDate] = useState(false);
  const [date,setDate] = useState("");
  const [rate,setRate] = useState<ExpenseRate | null>();
  const [activeTool,setActiveTool] = useState("");
  const [edited,setEdited] = useState(false);
  const busy = pending || lookingUp;
  const historical = !!date && date.slice(0,10) < businessDate();
  const warning = error && <p className="message error" id="expense-error" role="alert" tabIndex={-1} ref={errorRef}>{error}</p>;
  useEffect(() => {if(error) errorRef.current?.focus();},[error]);
  function clearValidation(field: typeof invalid) {
    if (invalid !== field) return;
    setInvalid(null);
    setError("");
  }
  function tool(name:string) {
    return {
      open: activeTool === name,
      disabled: busy,
      onOpenChange: (show:boolean) => {
        if (busy) return;
        setEdited(false);
        setError("");
        setActiveTool(show ? name : "");
      },
    };
  }
  function run(action: () => Promise<ExpenseResult>, label: string) {
    if (busy) return;
    setError("");
    start(async () => {
      try {
        const result = await action();
        if (result.error) {
          setError(result.error);
          setCheckRecord(true);
          return;
        }
        setActiveTool("");
        setEdited(false);
        toast.success(label);
        router.replace(`/gastos/${id}`);
        router.refresh();
      } catch {
        setCheckRecord(true);
        setError("No se pudo conectar. Conservamos tus datos. Consulta el gasto antes de reintentar.");
      }
    });
  }
  function checkRate() {
    setError("");
    setInvalid(null);
    startLookup(async () => {
      try {
        const response = await previewExpenseRate(date ? date.slice(0,10) : businessDate());
        if (response.error) setError(response.error);
        else setRate(response.rate);
      } catch {setError("No se pudo consultar la tasa.");}
    });
  }

  if (!expense) return <form className={entry.card} aria-busy={busy} onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const value = (key:string) => String(data.get(key) ?? "");
    const amount = value("amount").trim().replace(",", ".");
    setCheckRecord(false);
    try {
      if (cents(amount) <= BigInt(0)) throw Error();
    } catch {
      setInvalid("amount");
      setError("Usa un monto positivo con máximo dos decimales.");
      return;
    }
    if (!value("description").trim()) {
      setInvalid("description");
      setError("Escribe en qué gastaste el dinero.");
      return;
    }
    const effective = date ? date + "-06:00" : "";
    if (customDate && (!Number.isFinite(Date.parse(effective)) || Date.parse(effective) > Date.now())) {
      setInvalid("date");
      setError("Elige una fecha y hora que ya hayan pasado en Costa Rica.");
      return;
    }
    setInvalid(null);
    const payload = Object.fromEntries(["category_id","description","notes","supplier","payment_method","order_id","order_item_id","historical_rate","rate_source","rate_reason"].map(key => [key,value(key)]));
    run(() => registerExpense(id, {...payload, amount, currency, expense_date:effective}), "Gasto registrado");
  }}>
    <fieldset className={entry.fields + " " + styles.newExpense} disabled={busy}>
      <div className={styles.amount + " " + entry.wide}>
        <label>Monto original
          <span className={entry.currency}>
            <span aria-hidden>{currency === "CRC" ? "₡" : "$"}</span>
            <input name="amount" required inputMode="decimal" maxLength={100} placeholder="0,00"
              aria-invalid={invalid === "amount"} onChange={() => clearValidation("amount")}
              aria-describedby={invalid === "amount" ? "expense-amount-help expense-error" : "expense-amount-help"}/>
          </span>
        </label>
        <label>Moneda
          <select value={currency} onChange={e => {setCurrency(e.target.value); setRate(undefined);}}>
            <option value="CRC">CRC</option><option value="USD">USD</option>
          </select>
        </label>
        <span id="expense-amount-help" className={entry.hint + " " + entry.wide}>Sin separar los miles. Ej. 1250,50</span>
      </div>
      <div className={entry.wide}>
        <ExpenseCategoryPicker categories={categories} newCategoryId={admin ? newCategoryId : undefined}/>
      </div>
      <label className={entry.wide}>Descripción
        <textarea name="description" required maxLength={3000} rows={2} placeholder="Ej. Cinta para los empaques"
          aria-invalid={invalid === "description"} aria-describedby={invalid === "description" ? "expense-error" : undefined}
          onChange={() => clearValidation("description")}/>
      </label>
      {admin ? <div className={entry.wide}>
        <div className={entry.headline}>
          <span className="inline-flex items-center gap-2 text-sm"><CalendarClock size={17} aria-hidden/>{customDate ? "Fecha del gasto" : "Pagado ahora"}</span>
          <button type="button" className={entry.back} aria-expanded={customDate} onClick={() => {
            clearValidation("date");
            setCustomDate(!customDate); setDate(""); setRate(undefined);
          }}>{customDate ? "Usar hora actual" : "Cambiar fecha"}</button>
        </div>
        {customDate && <label>Fecha y hora de Costa Rica
          <input type="datetime-local" value={date} required aria-invalid={invalid === "date"}
            aria-describedby={invalid === "date" ? "expense-error" : undefined}
            onChange={e => {clearValidation("date"); setDate(e.target.value); setRate(undefined);}}/>
        </label>}
      </div> : <p className={entry.hint + " " + entry.wide}>Se registrará con la hora actual de Costa Rica.</p>}
      {currency === "USD" && <div className={styles.rate + " " + entry.wide}>
        <button type="button" className="button secondary" disabled={customDate && !date} onClick={checkRate}>Consultar tasa aplicable</button>
        {rate ? <>
          <p>Tasa de venta: {rate.rate} CRC/USD · fecha real {rate.date} · {rate.source}</p>
          {rate.fallback && <p className="message" role="status">{fallbackWarning}</p>}
        </> : rate === null ? <p className="message">No hay tasa válida para esta fecha. {admin && historical ? "Puedes aportar la referencia histórica faltante." : "Se necesita una tasa para guardar el gasto en dólares."}</p> :
          <p>Al guardar se verificará la tasa y se calculará el equivalente en colones.</p>}
        {admin && historical && rate === null && <div className={entry.fields}>
          <label>Tasa histórica faltante<input name="historical_rate" required inputMode="decimal" pattern="[0-9]+([.][0-9]+)?" maxLength={100}/></label>
          <label>Fuente histórica<input name="rate_source" required maxLength={300}/></label>
          <label className={entry.wide}>Motivo del aporte<textarea name="rate_reason" rows={2} required maxLength={1000}/></label>
        </div>}
      </div>}
      <div className={styles.extras + " " + entry.wide}>
        <LinkedOrder initialOrder={initialOrder} initialLines={initialLines} onError={message => {setInvalid(null); setError(message);}} lookup={startLookup}/>
        <details className={entry.sheet}>
          <summary><NotebookPen size={17} aria-hidden/>Pago, proveedor y notas</summary>
          <div className={entry.fields}>
            <label>Método (opcional)
              <select name="payment_method">
                <option value="">Sin especificar</option>
                {Object.entries(paymentMethods).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label>Proveedor (opcional)<input name="supplier" maxLength={300}/></label>
            <label className={entry.wide}>Notas (opcional)<textarea name="notes" maxLength={3000} rows={2}/></label>
          </div>
        </details>
      </div>
      {warning && <div className={entry.wide}>{warning}</div>}
      {checkRecord && <Link className={entry.back + " " + entry.wide} href={`/gastos/${id}`}>Consultar si el gasto se guardó</Link>}
      <button className={"button primary " + entry.wide}>
        <Save size={18}/>{pending ? "Guardando…" : lookingUp ? "Consultando…" : "Registrar gasto"}
      </button>
    </fieldset>
    <p className={entry.hint}><Paperclip className="inline" size={16} aria-hidden/> Puedes agregar un comprobante después de guardar.</p>
  </form>;

  if (expense.status !== "valid") return null;
  return <div className={styles.options} aria-busy={pending}>
    {!activeTool && warning}
    <div className={styles.tools}>
      <ActionDialog {...tool("Agregar comprobante")} title="Agregar comprobante privado" label="Agregar comprobante"
        trigger={<><Paperclip size={18}/>Agregar comprobante</>}>
        {warning}
        <form aria-busy={pending} data-unsaved={edited} onChange={() => setEdited(true)} onSubmit={async event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          if (data.get("replaces")) {
            const Swal = (await import("sweetalert2")).default;
            const answer = await Swal.fire({
              icon: "question", title: "Reemplazar comprobante",
              text: "La versión anterior se conservará en el historial privado.",
              showCancelButton: true,
              confirmButtonText: "Conservar y reemplazar",
              cancelButtonText: "Volver",
              confirmButtonColor: "#DD0675",
            });
            if (!answer.isConfirmed) return;
          }
          run(() => uploadExpenseFile(id,expense.revision,data), "Comprobante guardado");
        }}>
          <fieldset className={styles.dialogFields} disabled={pending}>
            <label>Imagen<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required/></label>
            <p className={entry.hint}>JPEG, PNG o WebP sin animación. Máximo 5 MiB y 25 megapíxeles.</p>
            <label>Descripción<input name="caption" maxLength={300} placeholder="Opcional"/></label>
            {files.some(f => f.is_active) && <label>Versión que reemplaza
              <select name="replaces">
                <option value="">Nuevo comprobante</option>
                {files.map((f, index) => f.is_active && <option key={f.id} value={f.id}>{f.caption || "Comprobante " + (index + 1)}</option>)}
              </select>
            </label>}
            <button className="button primary"><Upload size={18}/>Guardar comprobante</button>
          </fieldset>
        </form>
      </ActionDialog>
      <ActionDialog {...tool("Editar notas")} title="Descripción y notas" label="Editar notas" trigger={<><NotebookPen size={18}/>Editar notas</>}>
        {warning}
        <form aria-busy={pending} data-unsaved={edited} onChange={() => setEdited(true)} onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          run(() => editExpenseNotes(id,expense.revision,String(data.get("description") ?? ""),String(data.get("notes") ?? "")), "Descripción y notas guardadas");
        }}>
          <fieldset className={styles.dialogFields} disabled={pending}>
            <label>Descripción<textarea name="description" required maxLength={3000} defaultValue={expense.description}/></label>
            <label>Notas<textarea name="notes" maxLength={3000} defaultValue={expense.notes ?? ""}/></label>
            <button className="button primary"><Save size={18}/>Guardar notas</button>
          </fieldset>
        </form>
      </ActionDialog>
      {admin && <ActionDialog {...tool("Cambiar categoría")} title="Cambiar categoría" label="Cambiar categoría"
        trigger={<><Tags size={18}/>Cambiar categoría</>}>
        {warning}
        <form aria-busy={pending} data-unsaved={edited} onChange={() => setEdited(true)} onSubmit={async event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const category = String(data.get("new_category") ?? "");
          const reason = String(data.get("category_reason") ?? "").trim();
          if (!category || category === expense.category_id || !reason || reason.length > 1000) {
            setError("Selecciona una categoría diferente y escribe un motivo de 1–1000 caracteres.");
            return;
          }
          const Swal = (await import("sweetalert2")).default;
          const answer = await Swal.fire({
            icon: "question", title: "Reclasificar gasto",
            text: "Se conservarán los importes, la tasa y los comprobantes. La categoría anterior y el motivo quedarán en auditoría.",
            showCancelButton: true, confirmButtonText: "Reclasificar", cancelButtonText: "Volver", confirmButtonColor: "#DD0675",
          });
          if (answer.isConfirmed) run(() => reclassifyExpense(id,expense.revision,category,reason),"Categoría corregida. Se conserva el historial.");
        }}>
          {categories.some(c => c.is_active && c.id !== expense.category_id) ? <fieldset className={styles.dialogFields} disabled={pending}>
            <label>Nueva categoría
              <select name="new_category" required>
                <option value="">Elige otra categoría</option>
                {categories.filter(c => c.is_active && c.id !== expense.category_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label>Motivo de reclasificación<textarea name="category_reason" required maxLength={1000}/></label>
            <button className="button secondary"><Tags size={18}/>Reclasificar gasto</button>
          </fieldset> : <p>Necesitas otra categoría activa. <Link href="/categorias-gastos" className={entry.back}>Administrar categorías</Link></p>}
        </form>
      </ActionDialog>}
    </div>
    {admin && <div className={entry.headline}>
      <p className={entry.hint}>Para corregir el monto, la fecha o el pedido, anula este gasto y vuelve a registrarlo.</p>
      <button type="button" className="button secondary danger-action" disabled={pending} onClick={async () => {
        const Swal = (await import("sweetalert2")).default;
        const answer = await Swal.fire({
          icon: "warning", title: "¿Anular este gasto?",
          text: "El gasto de " + money(expense.amount_crc) + " dejará de sumar. Se conservarán el historial y los comprobantes. No se genera devolución.",
          input: "textarea", inputLabel: "Motivo obligatorio", inputAttributes: {maxlength:"1000"},
          inputValidator: (value: string) => !value.trim() ? "Escribe el motivo" : undefined,
          showCancelButton: true, focusConfirm: false, confirmButtonText: "Anular gasto", cancelButtonText: "Volver",
          confirmButtonColor: "#D92D47",
        });
        if (answer.isConfirmed) run(() => voidExpense(id,expense.revision,answer.value),"Gasto anulado. Se conserva el historial.");
      }}><Ban size={18}/>Anular gasto</button>
    </div>}
  </div>;
}
