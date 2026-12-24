"use client";
import Link from "next/link";
import {ActionDialog} from "./action-dialog";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, Ban, Upload, Tags, Paperclip, ShoppingBag, NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { reclassifyExpense, registerExpense, editExpenseNotes, voidExpense, previewExpenseRate, expenseOrderOptions, expenseLineOptions, type ExpenseResult } from "@/features/expenses/actions";
import { uploadExpenseFile } from "@/features/expenses/files";
import { type Expense, type ExpenseCategory, type ExpenseRate, type ExpenseFile, fallbackWarning } from "@/features/expenses/domain";
import { cents, businessDate, orderLabel } from "@/features/orders/domain";
import { paymentMethods } from "@/features/manual-income/domain";
import styles from "./expense-form.module.css";

type OrderOption = { id: string; order_name: string | null; order_number: string | null; order_date: string; client_name: string | null };
type LineOption = { id: string; product_name_snapshot: string };
type ExpenseFormProps = {
  id: string;
  admin: boolean;
  categories?: ExpenseCategory[];
  expense?: Expense;
  files?: ExpenseFile[];
  initialOrder?: OrderOption;
  initialLines?: LineOption[];
};

export function ExpenseForm({ id, admin, categories = [], expense, files = [], initialOrder, initialLines = [] }: ExpenseFormProps) {
  const router=useRouter(); const [pending,start]=useTransition(); const [error,setError]=useState(""); const errorRef=useRef<HTMLParagraphElement>(null);
  const [currency,setCurrency]=useState("CRC"); const [date,setDate]=useState(""); const [rate,setRate]=useState<ExpenseRate|null|undefined>();
  const [activeTool,setActiveTool] = useState("");
  const [edited,setEdited] = useState(false);
  const warning = error && <p className="message error" role="alert" tabIndex={-1} ref={errorRef}>{error}</p>;
  function tool(name:string) {
    return {
      open: activeTool === name,
      disabled: pending,
      onOpenChange: (show:boolean) => {
        if(pending) return;
        setEdited(false);
        setError("");
        setActiveTool(show ? name : "");
      },
    };
  }
  const [search,setSearch]=useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<{query:string; orders:OrderOption[]; error?:string} | null>(null);
  const [order,setOrder]=useState(initialOrder);
  const [lines,setLines]=useState(initialLines);
  const [lookingUp, startLookup]=useTransition();
  const busy=pending||lookingUp;
  // Una búsqueda nueva no cambia el pedido o la pieza que se enviarán al guardar.
  const lookup=searchOpen && result?.query===search ? result : null;
  const choices=lookup?.orders??[];
  const options=order ? [order,...choices.filter(item=>item.id!==order.id)] : choices;
  const historical=!!date && date.slice(0,10)<businessDate();
  useEffect(()=>{if(error)errorRef.current?.focus();},[error]);
  function run(action:()=>Promise<ExpenseResult>, label:string) {
    setError("");start(async()=>{try { const result=await action();if(result.error){setError(result.error);return;}setActiveTool(""); setEdited(false); toast.success(label);router.replace(`/gastos/${id}`);router.refresh(); }catch{setError("No se pudo conectar. Conservamos tus datos; consulta el gasto antes de reintentar.");}});
  }
  // El filtro no bloquea el formulario. Solo la consulta vigente puede mostrar resultados.
  useEffect(()=>{
    if (!searchOpen) return;
    let current=true;
    const timer=window.setTimeout(async()=>{
      try {
        const response=await expenseOrderOptions(search);
        if(current) setResult({query:search,orders:response.orders??[], error:response.error});
      } catch {
        if(current) setResult({query:search,orders:[], error:"No se pudieron consultar los pedidos."});
      }
    }, search.trim() ? 250 : 0);
    return ()=>{current=false; window.clearTimeout(timer);};
  },[searchOpen,search,retry]);
  function chooseOrder(value: string) {
    setError("");
    const next=options.find(item=>item.id===value);
    if(!next) {
      setOrder(undefined);
      setLines([]);
      return;
    }
    startLookup(async()=>{
      try {
        const result=await expenseLineOptions(next.id);
        if(result.error) setError(result.error);
        else {
          setOrder(next);
          setLines(result.lines??[]);
        }
      } catch {
        setError("No se pudieron consultar las líneas.");
      }
    });
  }
  return <div className="quote-form" aria-busy={busy}>
    {!activeTool && warning}
    {!expense ? <form className={`panel ${styles.entry}`} onSubmit={event=>{
      event.preventDefault();const data=new FormData(event.currentTarget);const value=(key:string)=>String(data.get(key)??"");
      try {if(cents(value("amount"))<=BigInt(0))throw Error();}catch{setError("Usa un monto positivo con máximo dos decimales.");return;}
      const payload=Object.fromEntries(["category_id","amount","description","notes","supplier","payment_method","order_item_id","historical_rate","rate_source","rate_reason"].map(key=>[key,value(key)]));
      run(()=>registerExpense(id,{...payload,currency,order_id:order?.id??"",expense_date:date?`${date}-06:00`:""}),"Gasto registrado");
    }}>
      <fieldset className={styles.fields} disabled={busy}>
        <div className={styles.pair}>
          <div className={styles.amount}>
            <label>Monto original<input name="amount" required inputMode="decimal" onChange={event=>{event.target.value=event.target.value.replace(",",".");}} pattern="[0-9]+([.][0-9]{1,2})?" maxLength={100} placeholder="0.00"/></label>
            <label>Moneda<select value={currency} onChange={e=>{setCurrency(e.target.value);setRate(undefined);}}><option value="CRC">CRC</option><option value="USD">USD</option></select></label>
          </div>
          <label>Categoría<select name="category_id" required><option value="">Selecciona una categoría</option>{categories.filter(c=>c.is_active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        <label>Descripción<textarea name="description" required maxLength={3000} rows={2} placeholder="Ej. Cinta para los empaques"/></label>
        {admin ? <details>
          <summary>Fecha del gasto · {date ? date.replace("T"," ") : "Ahora"}</summary>
          <label>Fecha efectiva · Costa Rica<input type="datetime-local" value={date} onChange={e=>{setDate(e.target.value);setRate(undefined);}}/></label>
          <p className={styles.hint}>Déjala en blanco para usar la hora actual. Puedes elegir una fecha anterior.</p>
        </details> : <p className={styles.hint}>Se registrará con la hora actual de Costa Rica.</p>}
        {currency==="USD" && <div className={styles.fields}><button type="button" className="button secondary" onClick={()=>{setError("");startLookup(async()=>{try{const result=await previewExpenseRate(date?date.slice(0,10):businessDate());if(result.error)setError(result.error);else setRate(result.rate);}catch{setError("No se pudo consultar la tasa.");}});}}>Consultar tasa aplicable</button>
          {rate ? <><p className="break-word">Tasa de venta: {rate.rate} CRC/USD · fecha real {rate.date} · {rate.source}</p>{rate.fallback && <p className="message" role="status">{fallbackWarning}</p>}</> : rate===null ? <p className="message">No hay tasa válida para esta fecha. {admin&&historical?"Puedes aportar la referencia histórica faltante con motivo.":"El gasto USD no se registrará sin una referencia válida."}</p> : <p className="muted">Al guardar, el servidor comprobará la tasa aplicable. Puedes consultarla antes.</p>}
          {admin&&historical&&rate===null && <div className="quote-fields"><label>Tasa histórica faltante<input name="historical_rate" required inputMode="decimal" pattern="[0-9]+([.][0-9]+)?" maxLength={100}/></label><label>Fuente histórica<input name="rate_source" required maxLength={300}/></label><label className="quote-wide">Motivo del aporte<textarea name="rate_reason" required maxLength={1000}/></label></div>}
        </div>}
        <section className={styles.linkOrder} aria-label="Pedido asociado">
          <details onToggle={event=>{setSearchOpen(event.currentTarget.open);setResult(null);}}>
            <summary><ShoppingBag size={17}/>{order?"Buscar otro pedido":"Vincular a un pedido (opcional)"}</summary>
            <label>Nombre del pedido, cliente o número
              <input type="search" value={search} onChange={e=>setSearch(e.target.value)}
                maxLength={100} enterKeyHint="search" autoComplete="off"
                onKeyDown={event=>{if(event.key==="Enter") event.preventDefault();}}/>
            </label>
            {lookup?.error ? <>
              <p role="alert" className="message error">{lookup.error}</p>
              <button type="button" className="button secondary" onClick={()=>{setResult(null);setRetry(n=>n+1);}}>Reintentar</button>
            </> : <p role="status" className={styles.hint}>
              {!lookup ? "Buscando pedidos…" : !choices.length
                ? search.trim() ? "Sin coincidencias. Prueba con otro nombre o número." : "Todavía no hay pedidos."
                : search.trim() ? "Elige un pedido de la lista." : "Pedidos recientes, hasta 25 resultados."}
            </p>}
          </details>
          {options.length>0&&<div className={styles.pair}>
            <label>Pedido
              <select name="order_id" value={order?.id??""} onChange={e=>chooseOrder(e.target.value)}>
                <option value="">Sin pedido</option>
                {options.map(o=><option key={o.id} value={o.id}>{orderLabel(o)} · {o.order_date}</option>)}
              </select>
            </label>
            {order&&<label>Línea (opcional)
              <select key={order.id} name="order_item_id">
                <option value="">Todo el pedido</option>
                {lines.map(line=><option key={line.id} value={line.id}>{line.product_name_snapshot}</option>)}
              </select>
            </label>}
          </div>}
          {order&&<p className="small break-word" role="status">Pedido vinculado · {orderLabel(order)}</p>}
        </section>
        <details>
          <summary><NotebookPen size={17}/>Método de pago, proveedor y notas</summary>
          <div className={styles.fields}>
            <div className={styles.pair}>
              <label>Método (opcional)<select name="payment_method"><option value="">Sin especificar</option>{Object.entries(paymentMethods).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
              <label>Proveedor (opcional)<input name="supplier" maxLength={300}/></label>
            </div>
            <label>Notas (opcional)<textarea name="notes" maxLength={3000} rows={2}/></label>
          </div>
        </details>
        <p className={styles.hint}>Cambiar el monto, la fecha o el pedido requiere anular el gasto y volver a registrarlo. Solo Administración puede anularlo o corregir la categoría con motivo.</p>
        <div className={styles.actions}>
          <button className="button primary"><Save size={18}/>{pending?"Guardando…":lookingUp?"Consultando…":"Registrar gasto"}</button>
          <p className={styles.hint}><Paperclip size={16}/>Puedes agregar un comprobante después de guardar.</p>
        </div>
      </fieldset>
    </form> : expense.status==="valid" && <>
      <div className={styles.tools}>
      <ActionDialog {...tool("Editar notas")} title="Descripción y notas" label="Editar notas" trigger={<><NotebookPen size={18}/>Editar notas</>}>
        {warning}
        <form aria-busy={pending} data-unsaved={edited} onChange={()=>setEdited(true)} onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);run(()=>editExpenseNotes(id,expense.revision,String(data.get("description")??""),String(data.get("notes")??"")),"Descripción y notas guardadas");}}><fieldset className="quote-fields" disabled={pending}><label className="quote-wide">Descripción<textarea name="description" required maxLength={3000} defaultValue={expense.description}/></label><label className="quote-wide">Notas<textarea name="notes" maxLength={3000} defaultValue={expense.notes??""}/></label><button className="button primary"><Save size={18}/>Guardar notas</button></fieldset></form>
      </ActionDialog>
      <ActionDialog {...tool("Agregar comprobante")} title="Agregar comprobante privado" label="Agregar comprobante" trigger={<><Paperclip size={18}/>Agregar comprobante</>}>
        {warning}
        <form aria-busy={pending} data-unsaved={edited} onChange={()=>setEdited(true)} onSubmit={async event=>{event.preventDefault();const form=event.currentTarget;const data=new FormData(form);if(data.get("replaces")){const Swal=(await import("sweetalert2")).default;const answer=await Swal.fire({title:"Reemplazar comprobante",text:"La versión anterior se conservará en el historial privado.",showCancelButton:true,confirmButtonText:"Conservar y reemplazar",cancelButtonText:"Volver",confirmButtonColor:"#DD0675"});if(!answer.isConfirmed)return;}run(async()=>{const result=await uploadExpenseFile(id,expense.revision,data);if(result.success)form.reset();return result;},"Comprobante guardado");}}><fieldset className="quote-fields" disabled={pending}><label>Imagen<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required/></label><label>Descripción<input name="caption" maxLength={300}/></label><label>Versión que reemplaza<select name="replaces"><option value="">Nuevo comprobante</option>{files.filter(f=>f.is_active).map(f=><option key={f.id} value={f.id}>{f.caption||f.id}</option>)}</select></label><p className="muted">JPEG, PNG o WebP sin animación. Máximo 5 MiB y 25 megapíxeles. La versión anterior se conserva.</p><button className="button primary"><Upload size={18}/>Guardar comprobante</button></fieldset></form>
      </ActionDialog>
      {admin&&<ActionDialog {...tool("Cambiar categoría")} title="Reclasificación administrativa" label="Cambiar categoría" trigger={<><Tags size={18}/>Cambiar categoría</>}>
        {warning}
        <form aria-busy={pending} data-unsaved={edited} onChange={()=>setEdited(true)} onSubmit={async event=>{event.preventDefault();const data=new FormData(event.currentTarget);const category=String(data.get('new_category')??'');const reason=String(data.get('category_reason')??'').trim();if(!category||category===expense.category_id||!reason||reason.length>1000){setError('Selecciona una categoría diferente y escribe un motivo de 1–1000 caracteres.');return;}const Swal=(await import('sweetalert2')).default;const answer=await Swal.fire({title:'Reclasificar gasto',text:'Se conservarán los importes, la tasa y los comprobantes. La categoría anterior y el motivo quedarán en auditoría.',showCancelButton:true,confirmButtonText:'Reclasificar',cancelButtonText:'Volver',confirmButtonColor:'#DD0675'});if(answer.isConfirmed)run(()=>reclassifyExpense(id,expense.revision,category,reason),'Categoría corregida; historial conservado');}}><fieldset className="quote-fields" disabled={pending}><label>Nueva categoría<select name="new_category" required><option value="">Selecciona una categoría diferente</option>{categories.filter(c=>c.is_active&&c.id!==expense.category_id).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="quote-wide">Motivo de reclasificación<textarea name="category_reason" required maxLength={1000}/></label><button className="button secondary"><Tags size={18}/>Reclasificar gasto</button></fieldset></form>
      </ActionDialog>}
      </div>
      {admin&&<button className="button secondary danger-action" disabled={pending} onClick={async()=>{const Swal=(await import("sweetalert2")).default;const answer=await Swal.fire({title:"Anular gasto",text:"Se conservarán el gasto, su tasa y todos los comprobantes. No se genera devolución.",input:"textarea",inputLabel:"Motivo obligatorio",inputAttributes:{maxlength:"1000"},inputValidator:(value:string)=>!value.trim()?"Escribe el motivo":undefined,showCancelButton:true,confirmButtonText:"Anular gasto",cancelButtonText:"Volver",confirmButtonColor:"#D92D47"});if(answer.isConfirmed)run(()=>voidExpense(id,expense.revision,answer.value),"Gasto anulado; historial conservado");}}><Ban size={18}/>Anular gasto</button>}
    </>}
    {error && <Link className="button secondary" href={`/gastos/${id}`}>Consultar estado del gasto</Link>}
  </div>;
}
