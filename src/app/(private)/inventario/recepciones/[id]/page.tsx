import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Undo2 } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/features/catalog/schema";
import { cents, decimal, money } from "@/features/orders/domain";
import { incomeDate } from "@/features/manual-income/domain";
import { quantity } from "@/features/inventory/presentation";
import { InventoryExpenseLink } from "@/components/inventory-form";
import styles from "@/components/inventory-form.module.css";

export default async function ReceiptDetail({params}:{params:Promise<{id:string}>}) {
  await requireAdmin();
  const {id} = await params;
  if (!uuid.test(id)) notFound();
  const client = await createClient();
  const receipt = await client.from("inventory_receipts")
    .select("receipt_kind,source_reference,effective_at,reason,notes").eq("id",id).maybeSingle();
  if (receipt.error) return <p role="alert" className="message error">No se pudo consultar la entrada. Intenta recargar.</p>;
  if (!receipt.data) notFound();
  const record = receipt.data;
  const [items,link] = await Promise.all([
    client.from("inventory_receipt_items_read").select("*").eq("receipt_id",id).order("position"),
    client.from("inventory_receipt_expenses").select("expense_id").eq("receipt_id",id).maybeSingle(),
  ]);
  const lines = items.data ?? [];
  const itemIds = lines.map(i=>i.id);
  const movements = itemIds.length ? await client.from("inventory_movements")
    .select("id,receipt_item_id").in("receipt_item_id",itemIds) : {data:[],error:null};
  const costs = movements.data?.length ? await client.from("inventory_movement_costs_read")
    .select("*").in("movement_id",movements.data.map(m=>m.id)) : {data:[],error:null};
  const incomplete = items.error || movements.error || costs.error || !lines.length ||
    movements.data?.length !== lines.length || costs.data?.length !== lines.length;
  const total = lines.reduce((sum,i)=>sum+cents(i.amount_crc),BigInt(0));

  return <div className={styles.page}>
    <header>
      <Link className={styles.back} href="/inventario/recepciones"><ArrowLeft size={17} aria-hidden/>Historial de entradas</Link>
      <h1>{record.receipt_kind==="opening_balance" ? "Saldo inicial" : "Compra"} · {record.source_reference}</h1>
      <p className={styles.help}>{incomeDate(record.effective_at)} · Hora de Costa Rica</p>
    </header>
    <section className={styles.record}>
      {!items.error && !!lines.length && <p className={styles.total}>Total en colones <strong>{money(decimal(total))}</strong></p>}
      {record.reason && <p>Motivo · {record.reason}</p>}
      {record.notes && <p>Notas · {record.notes}</p>}
      <details className={styles.technical}><summary>Referencia de la entrada</summary>{id}</details>
    </section>
    {incomplete && <p className="message error" role="alert">Faltan datos de la entrada. Recarga para ver el detalle completo.</p>}
    {lines.map(i=>{
      const movement = movements.data?.find(m=>m.receipt_item_id===i.id);
      const cost = costs.data?.find(c=>c.movement_id===movement?.id);
      return <section className={styles.record} key={i.id}>
        <h2>{i.material_name_snapshot}</h2>
        <small>{i.material_code_snapshot}</small>
        <dl>
          <div><dt>Cantidad</dt><dd>{quantity(i.quantity)} {i.unit_snapshot}</dd></div>
          {i.currency==="USD" && <div><dt>Importe original</dt><dd>{money(i.amount_original).replace("₡","US$")}</dd></div>}
          <div><dt>{i.currency==="USD" ? "Equivalente en colones" : "Total del material"}</dt><dd>{money(i.amount_crc)}</dd></div>
          <div><dt>Costo por unidad</dt><dd>₡{quantity(i.unit_cost_crc)}</dd></div>
        </dl>
        {i.currency==="USD" && <div className={i.rate_is_fallback ? "message" : styles.help}>
          {i.rate_is_fallback && <p>Se usó una tasa anterior porque la fuente no estaba disponible.</p>}
          <p>Venta · ₡{quantity(i.exchange_rate_applied)} por USD · {i.exchange_rate_date}</p>
          <p>{i.exchange_rate_source} · {i.rate_origin==="admin_historical" ? "Aportada por Administración" : "Referencia del proveedor"}</p>
          {i.rate_override_reason && <p>Motivo de la tasa histórica · {i.rate_override_reason}</p>}
        </div>}
        {cost && <details className={styles.technical}>
          <summary>Cómo cambió el valor del inventario</summary>
          <dl>
            <div><dt>Valor anterior</dt><dd>₡{quantity(cost.value_before_crc)}</dd></div>
            <div><dt>Valor posterior</dt><dd>₡{quantity(cost.value_after_crc)}</dd></div>
            <div><dt>Promedio anterior</dt><dd>{cost.average_cost_before_crc == null ? "Sin existencias" : "₡"+quantity(cost.average_cost_before_crc)}</dd></div>
            <div><dt>Promedio posterior</dt><dd>₡{quantity(cost.average_cost_after_crc)}</dd></div>
            <div><dt>Diferencia de redondeo</dt><dd>{quantity(cost.rounding_delta_crc)} CRC</dd></div>
          </dl>
          <small>La diferencia solo documenta el redondeo y no genera un gasto.</small>
        </details>}
        <Link className={styles.link} href={`/inventario/${i.material_id}`}>Historial del material <ArrowRight size={16} aria-hidden/></Link>
      </section>;
    })}
    <section className={styles.record}>
      <h2>Gasto vinculado</h2>
      {link.error ? <p className="message error" role="alert">No se pudo consultar el vínculo con gasto.</p> :
        link.data ? <>
          <p className={styles.help}>Los cambios del gasto no modifican esta entrada.</p>
          <Link className={styles.link} href={`/gastos/${link.data.expense_id}`}>Consultar gasto y su estado <ArrowRight size={16} aria-hidden/></Link>
        </> : <InventoryExpenseLink id={id}/>}
    </section>
    {!incomplete && <details className={styles.more}>
      <summary>Corregir esta entrada</summary>
      <p className={styles.help}>Puedes revertir la entrada completa si los materiales no tuvieron movimientos posteriores. El historial se conserva.</p>
      <Link className={styles.link} href={`/inventario/operaciones?action=receipt_reversal&receipt=${id}`}>
        <Undo2 size={16} aria-hidden/>Revisar reversión
      </Link>
    </details>}
  </div>;
}
