import Link from "next/link";
import { ArrowLeft, PackageOpen, PackagePlus } from "lucide-react";
import { CollapsibleRow } from "@/components/collapsible-row";
import { LiveFilters } from "@/components/live-filters";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { incomeDate } from "@/features/manual-income/domain";
import styles from "@/components/inventory-form.module.css";

type Filters = {page?:string; q?:string; kind?:string};

export default async function Receipts({searchParams}:{searchParams:Promise<Filters>}) {
  await requireAdmin();
  const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Math.trunc(Number(params.page)) || 1));
  const q = typeof params.q === "string" ? params.q.slice(0,120).replace(/[%_*\\]/g,"").trim() : "";
  const kind = params.kind === "opening_balance" || params.kind === "purchase" ? params.kind : "";
  const client = await createClient();
  let query = client.from("inventory_receipts")
    .select("id,source_reference,effective_at,receipt_kind",{count:"exact"});
  if (q) query = query.ilike("source_reference",`%${q}%`);
  if (kind) query = query.eq("receipt_kind",kind);
  const {data,error,count} = await query.order("created_at",{ascending:false})
    .order("id").range((page-1)*25,page*25-1);
  const href = (p:number) => "?" + new URLSearchParams({q,kind,page:String(p)});
  const filtered = !!q || !!kind || page > 1;
  return <>
    <header>
      <Link className={styles.back} href="/inventario"><ArrowLeft size={17} aria-hidden/>Inventario</Link>
      <div className={styles.actions}>
        <h1>Historial de entradas</h1>
        <Link className="button primary" href="/inventario/nueva"><PackagePlus size={18} aria-hidden/>Registrar entrada</Link>
      </div>
    </header>
    {(filtered || !!data?.length) && <LiveFilters className={styles.filters}>
      <label>Buscar entrada
        <input name="q" type="search" placeholder="Procedencia o factura" maxLength={120} defaultValue={q}/>
      </label>
      <label>Tipo
        <select name="kind" defaultValue={kind}>
          <option value="">Todos</option>
          <option value="purchase">Compra</option>
          <option value="opening_balance">Saldo inicial</option>
        </select>
      </label>
    </LiveFilters>}
    {error ? <p role="alert" className="message error">No se pudieron cargar las entradas. Intenta recargar.</p>
      : !data?.length ? <section className="panel empty-catalog">
        <PackageOpen size={30} aria-hidden/>
        <h2>{filtered ? "Sin coincidencias" : "Aún no hay entradas"}</h2>
        {filtered ? <Link className="button secondary" href="/inventario/recepciones">Quitar filtros</Link>
          : <p>Las compras y los saldos iniciales que registres aparecerán aquí.</p>}
      </section>
      : <div className="catalog-table-wrap">
        <table className={"catalog-table " + styles.entryList}>
          <thead><tr><th>Procedencia / factura</th><th>Tipo</th><th>Fecha de entrada</th><th>Detalle</th></tr></thead>
          <tbody>{data.map(r => {
            const type = r.receipt_kind==="opening_balance" ? "Saldo inicial" : "Compra";
            const date = incomeDate(r.effective_at);
            return <CollapsibleRow key={r.id} title={r.source_reference} label={`Detalles de ${r.source_reference} · ${date}`}
              subtitle={date} badge={<span className="status-pill">{type}</span>}>
              <td data-label="Procedencia / factura" data-summary><strong>{r.source_reference}</strong></td>
              <td data-label="Tipo" data-summary>{type}</td>
              <td data-label="Fecha de entrada" data-summary>{date}</td>
              <td><Link className="button secondary" href={`/inventario/recepciones/${r.id}`}>Ver entrada</Link></td>
            </CollapsibleRow>;
          })}</tbody>
        </table>
      </div>}
    {!error && (page > 1 || (count ?? 0) > 25) && <nav className="catalog-pagination" aria-label="Paginación">
      {page > 1 && <Link className="button secondary" href={href(page-1)}>Anterior</Link>}
      <span>Página {page} · {count} entradas</span>
      {page*25 < (count ?? 0) && <Link className="button secondary" href={href(page+1)}>Siguiente</Link>}
    </nav>}
  </>;
}
