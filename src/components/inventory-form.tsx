"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, ClipboardList, Link2, Plus, Save, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { inventoryRate, registerInventory, linkInventoryExpense } from "@/features/inventory/actions";
import { type InventoryMaterial, type InventoryLine, type InventoryPayload, validateInventory } from "@/features/inventory/domain";
import { quantity } from "@/features/inventory/presentation";
import { businessDate, cents, decimal, money } from "@/features/orders/domain";
import { incomeDate } from "@/features/manual-income/domain";
import { receiptExpenses, type ExpenseOption } from "@/app/(private)/inventario/recepciones/expense-options";
import { ActionDialog } from "./action-dialog";
import { CatalogForm } from "./catalog-forms";
import styles from "./inventory-form.module.css";

function expenseDetail(expense: ExpenseOption) {
  const amount = expense.currency === "USD" ? money(expense.amount).replace("₡","US$") : money(expense.amount);
  return [amount, incomeDate(expense.expense_date), expense.status === "voided" && "Anulado",
    expense.usedForShipping && "Ya vinculado a un envío"].filter(Boolean).join(" · ");
}

function ExpenseResults({choose}: {choose: (expense: ExpenseOption) => void}) {
  const [search,setSearch] = useState("");
  const [page,setPage] = useState(0);
  const [retry,setRetry] = useState(0);
  const [result,setResult] = useState<{
    key: string; options: ExpenseOption[]; more: boolean; error?: string;
  }>();
  const key = JSON.stringify([search,page,retry]);
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await receiptExpenses(search,page);
        if (current) setResult({key,...response});
      } catch {
        if (current) setResult({key,options:[],more:false,error:"No se pudieron cargar los gastos."});
      }
    },search ? 240 : 0);
    return () => { current = false; window.clearTimeout(timer); };
  },[search,page,retry,key]);
  const shown = result?.key === key ? result : null;
  return <div className={styles.stack}>
    <label>Buscar gasto
      <input type="search" maxLength={120} placeholder="Descripción o identificador" value={search}
        onKeyDown={event=>{ if(event.key === "Enter") event.preventDefault(); }}
        onChange={event=>{ setSearch(event.target.value); setPage(0); }}/>
    </label>
    {!shown ? <p role="status">Buscando gastos…</p> : shown.error ? <>
      <p className="message error" role="alert">{shown.error}</p>
      <button type="button" className="button secondary" onClick={()=>setRetry(retry+1)}>Reintentar</button>
    </> : <>
      {!shown.options.length && <p role="status">{search ? "Sin coincidencias. Prueba otra descripción." : "Aún no hay gastos registrados."}</p>}
      <div>{shown.options.map(expense=>
        <button type="button" key={expense.id} className={styles.pick} disabled={expense.usedForShipping} onClick={()=>choose(expense)}>
          <span>{expense.description}<small>{expenseDetail(expense)}</small></span>
          {!expense.usedForShipping && <ChevronRight size={18} aria-hidden/>}
        </button>
      )}</div>
      {(page>0 || shown.more) && <div className={styles.actions}>
        {page>0 && <button type="button" className="text-link" onClick={()=>setPage(page-1)}>Anterior</button>}
        {shown.more && <button type="button" className="text-link" onClick={()=>setPage(page+1)}>Siguiente</button>}
      </div>}
    </>}
  </div>;
}

function ExpensePicker({expense,choose,disabled}: {
  expense: ExpenseOption | null; choose: (expense: ExpenseOption | null) => void; disabled: boolean;
}) {
  const [open,setOpen] = useState(false);
  const label = expense ? "Cambiar gasto" : "Elegir gasto";
  return <div className={styles.selection}>
    {expense && <div>
      <strong>{expense.description}</strong>
      <small>{expenseDetail(expense)}</small>
    </div>}
    <div className={styles.actions}>
      <ActionDialog title="Elegir gasto" label={label} className={styles.link}
        trigger={<><Link2 size={17} aria-hidden/>{label}</>} disabled={disabled} open={open} onOpenChange={setOpen}>
        <ExpenseResults choose={item=>{ choose(item); setOpen(false); }}/>
      </ActionDialog>
      {expense && <button className="text-link" disabled={disabled} type="button" onClick={()=>choose(null)}>Quitar selección</button>}
    </div>
  </div>;
}

export function InventoryExpenseLink({id}: {id:string}) {
  const [pending,start] = useTransition();
  const [error,setError] = useState("");
  const [expense,setExpense] = useState<ExpenseOption | null>(null);
  const router = useRouter();
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(()=>{ if (error) ref.current?.focus(); },[error]);
  return <form aria-busy={pending} onSubmit={async event=>{
    event.preventDefault();
    if (!expense || pending) return;
    const Swal = (await import("sweetalert2")).default;
    const answer = await Swal.fire({
      title:"¿Vincular este gasto?", text:expense.description + " · " + expenseDetail(expense) +
        ". El vínculo se conservará en el historial. No se cambiará el importe del gasto.",
      showCancelButton:true, confirmButtonText:"Vincular gasto", cancelButtonText:"Volver", confirmButtonColor:"#DD0675",
    });
    if (!answer.isConfirmed) return;
    setError("");
    start(async()=>{
      try {
        const result = await linkInventoryExpense(id,expense.id);
        if (result.error) setError(result.error);
        else { toast.success("Gasto vinculado"); router.refresh(); }
      } catch { setError("Conexión interrumpida. Consulta el vínculo antes de reintentar."); }
    });
  }}>
    <p className={styles.help}>Esta entrada no creó un gasto. Si ya lo registraste, puedes vincularlo aquí.</p>
    <ExpensePicker expense={expense} choose={item=>{setExpense(item);setError("");}} disabled={pending}/>
    {expense && <button className="button secondary" disabled={pending}>{pending ? "Vinculando…" : "Vincular gasto"}</button>}
    {error && <p role="alert" className="message error" tabIndex={-1} ref={ref}>{error}</p>}
  </form>;
}

const blankRate = {historical_rate:"",rate_reason:"",rate_source:""};
function emptyLine(material?: InventoryMaterial): InventoryLine {
  return {material_id:material?.id ?? "",unit:material?.unit ?? "",quantity:"",amount:"",currency:"CRC"};
}

function totals(lines: InventoryLine[]) {
  if (lines.some(line=>!/^\d+(?:\.\d{1,2})?$/.test(line.amount) || line.amount.length>100)) return "";
  const sums = {CRC:BigInt(0),USD:BigInt(0)};
  for(const line of lines) sums[line.currency] += cents(line.amount);
  // Keep the original currencies separate until the server fixes the CRC equivalent.
  return [sums.CRC && money(decimal(sums.CRC)), sums.USD && money(decimal(sums.USD)).replace("₡","US$")]
    .filter(Boolean).join(" + ");
}

export function InventoryForm({id:initialId,materials,initialMaterial}: {
  id:string; materials:InventoryMaterial[]; initialMaterial?:InventoryMaterial;
}) {
  const [id] = useState(initialId);
  const router = useRouter();
  const [pending,start] = useTransition();
  const [consulting,consult] = useTransition();
  const [error,setError] = useState("");
  const ref = useRef<HTMLParagraphElement>(null);
  const [lines,setLines] = useState<InventoryLine[]>(()=>[emptyLine(initialMaterial)]);
  const [newMaterialLine,setNewMaterialLine] = useState<number | null>(null);
  const [reason,setReason] = useState("");
  const [date,setDate] = useState("");
  const [rateText,setRateText] = useState("");
  const [kind,setKind] = useState<InventoryPayload["kind"]>("purchase");
  const [expense,setExpense] = useState<ExpenseOption | null>(null);
  useEffect(()=>{ if(error) ref.current?.focus(); },[error]);
  function update(index:number,patch:Partial<InventoryLine>) {
    setLines(rows=>rows.map((row,i)=>i===index ? {...row,...patch} : row));
  }
  const usd = lines.some(line=>line.currency==="USD");
  const opening = kind==="opening_balance";
  const day = date.slice(0,10) || businessDate();
  const total = totals(lines);
  const stock = new Map(materials.map(material=>[material.id,material]));
  const invalidOpening = opening && lines.some((line,i)=>line.material_id &&
    (stock.get(line.material_id)?.revision !== "0" || lines.findIndex(l=>l.material_id===line.material_id) !== i));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || consulting || invalidOpening) return;
    setError("");
    const data = new FormData(event.currentTarget);
    const value = (key:string)=>String(data.get(key) ?? "");
    const payload = {kind,effective_at:date ? date+"-06:00" : "",source_reference:value("source_reference"),
      reason,notes:value("notes"),expense_id:expense?.id ?? "",lines};
    try { validateInventory(payload); }
    catch (e) { setError((e as Error).message); return; }
    const Swal = (await import("sweetalert2")).default;
    const result = await Swal.fire({
      title: opening ? "¿Guardar el saldo inicial?" : "¿Guardar esta compra?",
      text:[lines.length===1 ? stock.get(lines[0].material_id)?.name + " · " + lines[0].quantity + " " + lines[0].unit :
        lines.length+" líneas",total,expense ? "Se vinculará el gasto «"+expense.description+"»." : "No se creará un gasto."].join(" · "),
      showCancelButton:true,confirmButtonText:"Guardar entrada",cancelButtonText:"Revisar",confirmButtonColor:"#DD0675",
    });
    if (!result.isConfirmed) return;
    const revisions = Object.fromEntries(lines.map(line=>[line.material_id,stock.get(line.material_id)?.revision ?? "0"]));
    start(async()=>{
      try {
        const response = await registerInventory(id,payload,revisions);
        if(response.error) { setError(response.error); return; }
        toast.success("Entrada registrada");
        router.replace("/inventario/recepciones/"+id);
        router.refresh();
      } catch { setError("Conexión interrumpida. Consulta la entrada antes de reintentar."); }
    });
  }
  return <form className={styles.stack} aria-busy={pending} onSubmit={submit}
    onInvalidCapture={event=>{
      if (event.target instanceof HTMLElement) {
        const section = event.target.closest("details");
        if (section) section.open = true;
      }
    }}>
    <fieldset className={styles.group} disabled={pending || consulting}>
      <legend className="sr-only">Tipo de entrada</legend>
      <div className={styles.types}>
        <label>
          <input type="radio" name="kind" checked={!opening} value="purchase" onChange={()=>setKind("purchase")}/>
          <ShoppingBag size={17} aria-hidden/>Compra
        </label>
        <label>
          <input type="radio" name="kind" checked={opening} value="opening_balance" onChange={()=>setKind("opening_balance")}/>
          <ClipboardList size={17} aria-hidden/>Saldo inicial
        </label>
      </div>
      <p className={styles.help}>{opening ?
        "Para lo que ya tenías en el taller antes del primer movimiento de cada material." :
        "Suma lo que compraste al inventario. Si es material que ya tenías, elige saldo inicial."}</p>
      <label>Procedencia / factura
        <input name="source_reference" placeholder={opening ? "Ej. Conteo del taller" : "Tienda o número de factura"} required maxLength={300}/>
      </label>
      {opening && <label>Motivo del saldo inicial
        <input value={reason} onChange={event=>setReason(event.target.value)} required maxLength={1000} placeholder="Ej. Primer recuento de hilos"/>
      </label>}
    </fieldset>
    {lines.map((line,i)=>{
      const current = stock.get(line.material_id);
      return <fieldset key={i} disabled={pending || consulting} className={styles.line}>
        <legend className="sr-only">Material {i+1}</legend>
        {lines.length>1 && <div className={styles.actions}>
          <strong>Material {i+1}</strong>
          <button type="button" className={styles.link} aria-label={"Quitar material "+(i+1)}
            onClick={()=>setLines(rows=>rows.filter((_,j)=>j!==i))}><Trash2 size={16} aria-hidden/>Quitar</button>
        </div>}
        <div className={styles.field}>
          <div className={styles.actions}>
            <label htmlFor={"entry-material-"+i}>Material</label>
            <ActionDialog title="Crear material" className={styles.link} open={newMaterialLine === i}
              disabled={pending || consulting} onOpenChange={open=>setNewMaterialLine(open ? i : null)}
              trigger={<><Plus size={16} aria-hidden/>Crear material</>}>
              <p className={styles.help}>Guardar la ficha conserva la entrada en borrador.</p>
              <CatalogForm kind="materiales" admin onSaved={item=>{
                update(i,{material_id:item.id,unit:item.unit ?? ""});
                setNewMaterialLine(null);
              }}/>
            </ActionDialog>
          </div>
          <select id={"entry-material-"+i} name="material_id" required value={line.material_id} onChange={event=>{
            const material = stock.get(event.target.value);
            update(i,{material_id:material?.id ?? "",unit:material?.unit ?? ""});
          }}>
            <option value="">Selecciona un material</option>
            {!current && line.material_id && <option value={line.material_id} disabled>Material no disponible</option>}
            {materials.map(item=><option value={item.id} key={item.id} label={item.name+" · "+item.code}>
              {item.name} · {item.code} · existencia {quantity(item.stock)} {item.unit}
            </option>)}
          </select>
        </div>
        {current && <p className={styles.help}>Tienes {quantity(current.stock)} {current.unit} en el taller.</p>}
        {opening && current && current.revision !== "0" &&
          <p role="alert" className="message">Este material ya tiene movimientos. Elige Compra o selecciona otro material.</p>}
        {opening && current && lines.findIndex(l=>l.material_id===line.material_id)!==i &&
          <p role="alert" className="message">Reúne todo el saldo inicial de este material en una sola línea.</p>}
        <div className={styles.numbers}>
          <label>{line.unit ? "Cantidad en "+line.unit : "Cantidad"}
            <input required inputMode="decimal" value={line.quantity} onChange={event=>update(i,{quantity:event.target.value.replace(",",".")})}
              placeholder="Ej. 100" pattern="[0-9]+([.][0-9]{1,4})?" title="Cantidad positiva con hasta 4 decimales" maxLength={100}/>
          </label>
          <label>Total del material
            <input required inputMode="decimal" value={line.amount} onChange={event=>update(i,{amount:event.target.value.replace(",",".")})}
              placeholder="Ej. 1500" pattern="[0-9]+([.][0-9]{1,2})?" title="Importe positivo con hasta 2 decimales" maxLength={100}/>
          </label>
          <label>Moneda
            <select value={line.currency} onChange={event=>{
              update(i,{currency:event.target.value as InventoryLine["currency"],...blankRate});
              setRateText("");
            }}>
              <option value="CRC">CRC</option>
              <option value="USD">USD</option>
            </select>
          </label>
        </div>
        <p className={styles.help}>{opening ? "Indica el valor de toda la cantidad inicial." : "Escribe lo que pagaste por toda esta cantidad."}</p>
        {line.currency==="USD" && day<businessDate() && <details>
          <summary>Tasa histórica si falta la de ese día</summary>
          <div className={styles.stack}>
            <label>Tasa histórica (CRC por USD)
              <input inputMode="decimal" value={line.historical_rate ?? ""} onChange={e=>update(i,{historical_rate:e.target.value.replace(",",".")})}/>
            </label>
            <label>Fuente de la tasa
              <input maxLength={300} value={line.rate_source ?? ""} onChange={e=>update(i,{rate_source:e.target.value})}/>
            </label>
            <label>Motivo
              <input maxLength={1000} value={line.rate_reason ?? ""} onChange={e=>update(i,{rate_reason:e.target.value})}/>
            </label>
          </div>
        </details>}
      </fieldset>;
    })}
    <button type="button" className={styles.link} disabled={pending || consulting || lines.length>=100}
      onClick={()=>setLines(rows=>[...rows,emptyLine()])}><Plus size={18} aria-hidden/>Otro material</button>

    <fieldset className={styles.more} disabled={pending || consulting}>
      <legend className="sr-only">Datos opcionales</legend>
      <details>
        <summary>Fecha y notas <small>{date ? date.replace("T"," ") : "Ahora"}</small></summary>
        <div className={styles.stack}>
          <label>Fecha y hora de la entrada (Costa Rica)
            <input type="datetime-local" value={date} onChange={event=>{
              const next = event.target.value;
              if(day !== (next.slice(0,10) || businessDate())) {
                setRateText("");
                setLines(rows=>rows.map(row=>({...row,...blankRate})));
              }
              setDate(next);
            }}/>
          </label>
          <p className={styles.help}>Deja el campo vacío para usar la hora actual. Si eliges otra fecha, debe ser posterior o igual al último movimiento.</p>
          {!opening && <label>Motivo opcional
            <input value={reason} onChange={event=>setReason(event.target.value)} maxLength={1000}/>
          </label>}
          <label>Notas<textarea name="notes" rows={2} maxLength={3000}/></label>
        </div>
      </details>
      <div className={styles.expense}>
        <span>{expense ? "Gasto elegido" : "Gasto opcional"}</span>
        <ExpensePicker expense={expense} choose={setExpense} disabled={pending || consulting}/>
      </div>
    </fieldset>

    {usd && <div className={styles.rate}>
      <p role="status">{rateText || "Se usará el tipo de cambio de venta de la fecha de entrada. Puedes revisarlo antes de guardar."}</p>
      <button type="button" className={styles.link} disabled={pending || consulting} onClick={()=>consult(async()=>{
        try {
          const response = await inventoryRate(day);
          const rate = response.rate;
          setRateText(response.error ?? (rate
            ? (rate.fallback ? "La fuente no está disponible. Se usará la última tasa válida. " : "") +
              "Venta "+rate.rate+" CRC por USD · "+rate.date+" · "+rate.source
            : day < businessDate() ? "No hay tasa para ese día. Completa la tasa histórica de cada material en dólares." :
              "No hay una tasa disponible. No se puede guardar la entrada en dólares."));
        } catch { setRateText("No se pudo consultar el tipo de cambio. Inténtalo de nuevo."); }
      })}>{consulting ? "Consultando…" : "Consultar tipo de cambio"}</button>
    </div>}

    {error && <div>
      <p className="message error" role="alert" tabIndex={-1} ref={ref}>{error}</p>
      <div className={styles.actions}>
        <Link className="text-link" href={`/inventario/recepciones/${id}`}>Consultar si se guardó</Link>
        <button type="button" className="text-link" onClick={()=>router.refresh()}>Recargar existencias</button>
      </div>
    </div>}
    <div className={styles.bottom}>
      <div>
        {total && <p className={styles.total}>Total <strong>{total}</strong></p>}
        <p className={styles.help}>{expense ? "El gasto quedará vinculado sin cambiar su importe." : "Esta entrada no crea un gasto."}</p>
      </div>
      <button className="button primary" disabled={pending || consulting || invalidOpening}>
        {pending ? <Check size={18} aria-hidden/> : <Save size={18} aria-hidden/>}
        {pending ? "Guardando…" : "Guardar entrada"}
      </button>
    </div>
  </form>;
}
