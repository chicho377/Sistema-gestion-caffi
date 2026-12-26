import { ArrowRight, Boxes, History, PackageOpen, PackagePlus, Plus, RotateCcw, Scissors, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { CollapsibleRow } from "@/components/collapsible-row";
import { LiveFilters } from "@/components/live-filters";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { InventoryMaterial } from "@/features/inventory/domain";
import { quantity, hasQuantity, stockLabel } from "@/features/inventory/presentation";
import styles from "@/features/catalog/workshop.module.css";

type Params = { q?: string; page?: string; level?: string };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Params> }) {
  const actor = await requireProfile();
  const admin = actor.role === "admin";
  const client = await createClient();
  const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Math.trunc(Number(params.page)) || 1));
  const q = typeof params.q === "string" ? params.q.slice(0,100).replace(/[%_,()\\"]/g,"").trim() : "";
  const level = params.level === "low" || params.level === "ok" ? params.level : "all";
  const filtered = !!q || level !== "all" || page > 1;
  let query = client.from("inventory_stock_read")
    .select("id,name,code,stock,min_stock,unit,is_active,low_stock,revision",{ count:"exact" });
  if (q) query = query.or(`name.ilike.%${q}%,code.ilike.%${q}%`);
  if (level !== "all") query = query.eq("low_stock",level === "low");
  const {data,error,count} = await query.order("name").order("id").range((page-1)*25,page*25-1);
  const rows = (data ?? []) as InventoryMaterial[];
  const first = !error && !filtered && !rows.length;
  const href = (n: number) => "?" + new URLSearchParams({q,level,page:String(n)});

  return <>
    <header className={styles.heading}>
      <div>
        <Link href="/materiales" className={styles.related}>Catálogo de materiales <ArrowRight size={15}/></Link>
        <h1>Inventario</h1>
      </div>
      {first ? <Link className="button primary" href="/materiales/nuevo"><Plus size={18}/>Crear material</Link>
        : admin ? <Link href="/inventario/nueva" className="button primary"><PackagePlus size={18}/>Registrar entrada</Link>
        : <Link href="/inventario/operaciones" className="button primary"><Scissors size={18}/>Usar material</Link>}
    </header>
    {!first && <nav className={styles.actions} aria-label="Movimientos de inventario">
      {admin && <Link href="/inventario/operaciones"><Scissors size={17}/>Usar material</Link>}
      <Link href="/inventario/operaciones?action=return"><RotateCcw size={17}/>Devolver</Link>
      {admin && <Link href="/inventario/recepciones"><History size={17}/>Entradas</Link>}
      <Link href="/materiales/nuevo"><Plus size={17}/>Crear material</Link>
    </nav>}
    {first ? <section className={styles.empty}>
      <Boxes size={34} aria-hidden/>
      <h2>¿Qué tienes en el taller?</h2>
      <p>Crea tu primer material, por ejemplo, hilo de algodón. Elige cómo lo mides y la cantidad mínima que quieres mantener.</p>
      <p>{admin ? "Después, registra lo que ya tienes como saldo inicial o añade una compra." : "Administración podrá registrar las cantidades disponibles."}</p>
      {admin && <Link href="/inventario/recepciones" className={styles.related}><History size={16}/>Historial de entradas</Link>}
    </section> : <>
      <LiveFilters className={styles.filters}>
        <label>Buscar material<input type="search" name="q" maxLength={100} defaultValue={q} placeholder="Nombre o código"/></label>
        <label>Existencias<select name="level" defaultValue={level}>
          <option value="all">Todas</option>
          <option value="low">En el mínimo o por debajo</option>
          <option value="ok">Sobre el mínimo</option>
        </select></label>
      </LiveFilters>
      {error ? <p role="alert" className="message error">No se pudo consultar el inventario. Intenta recargar.</p> :
        !rows.length ? <section className={styles.empty}>
          <PackageOpen size={32} aria-hidden/>
          <h2>{!q && level==="low" && page===1 ? "Todo está por encima del mínimo" : "Sin materiales para esta búsqueda"}</h2>
          <Link href="/inventario" className="button secondary">Quitar filtros</Link>
        </section> :
        <div className={"catalog-table-wrap " + styles.list + " " + styles.stock}>
          <table className="catalog-table">
            <thead><tr><th>Material</th><th>Disponible</th><th>Mínimo</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>{rows.map(m => {
              const amount = quantity(m.stock) + " " + m.unit;
              const minimum = quantity(m.min_stock) + " " + m.unit;
              const label = stockLabel(m.stock,m.low_stock);
              const status = <span className={styles.level} data-low={m.low_stock}>
                {m.low_stock && <TriangleAlert size={15} aria-hidden/>}{label}
              </span>;
              const code = m.code + (m.is_active ? "" : " · Inactivo");
              return <CollapsibleRow key={m.id} label={`Detalles de ${m.name}`} title={m.name}
                badge={<span className={styles.amount}>{amount}</span>}
                subtitle={<>{code} · Mín. {minimum}{m.low_stock && <><br/>{status}</>}</>}>
                <td data-label="Material" data-summary><Link className={styles.name} href={`/inventario/${m.id}`}>{m.name}</Link><small>{code}</small></td>
                <td data-label="Disponible" data-summary><strong>{amount}</strong></td>
                <td data-label="Mínimo" data-summary>{minimum}</td>
                <td data-label="Estado" data-summary>{status}</td>
                <td><div className={styles.rowActions}>
                  <Link className={styles.related} href={`/inventario/${m.id}`}>Ver historial</Link>
                  {admin && m.is_active && <Link className="button secondary" href={`/inventario/nueva?material=${m.id}`}><Plus size={16}/>Entrada</Link>}
                  {hasQuantity(m.stock) && <Link className="button secondary" href={`/inventario/operaciones?material=${m.id}`}><Scissors size={16}/>Usar</Link>}
                </div></td>
              </CollapsibleRow>;
            })}</tbody>
          </table>
        </div>}
      {!error && (page>1 || (count ?? 0)>25) && <nav className="catalog-pagination" aria-label="Paginación">
        {page>1 && <Link href={href(page-1)} className="button secondary">Anterior</Link>}
        <span>Página {page} · {count ?? 0} materiales</span>
        {page*25<(count ?? 0) && <Link href={href(page+1)} className="button secondary">Siguiente</Link>}
      </nav>}
    </>}
  </>;
}
