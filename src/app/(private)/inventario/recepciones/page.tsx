import { CollapsibleRow } from "@/components/collapsible-row";
import Link from 'next/link';
import {requireAdmin} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
export default async function Receipts({searchParams}:{searchParams:Promise<{page?:string}>}){
 await requireAdmin();const page=Math.max(1,Math.min(100000,Math.trunc(Number((await searchParams).page))||1));const {data,error,count}=await(await createClient()).from('inventory_receipts').select('*',{count:'exact'}).order('created_at',{ascending:false}).order('id').range((page-1)*25,page*25-1);
 return <><h1>Compras y saldos iniciales</h1><Link className="button primary" href="/inventario/nueva">Registrar entrada</Link>{error?<p role="alert" className="message error">No se pudieron consultar las recepciones.</p>:!data?.length?<p className="message">Sin recepciones registradas.</p>:<div className="catalog-table-wrap"><table className="catalog-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Procedencia</th><th>Detalle</th></tr></thead><tbody>{data.map(r => {
   const type = r.receipt_kind==='opening_balance' ? 'Saldo inicial' : 'Compra';
   const date = new Date(r.effective_at).toLocaleString('es-CR',{timeZone:'America/Costa_Rica'});
   return <CollapsibleRow key={r.id} title={type} label={`Detalles de ${type} · ${date}`} subtitle={date}>
     <td data-label="Fecha" data-summary>{date}</td>
     <td data-label="Tipo" data-summary>{type}</td>
     <td data-label="Procedencia">{r.source_reference}</td>
     <td><Link className="button secondary" href={`/inventario/recepciones/${r.id}`}>Ver recepción</Link></td>
   </CollapsibleRow>;
 })}</tbody></table></div>}<nav className="catalog-pagination">{page>1&&<Link href={`?page=${page-1}`}>Anterior</Link>}<span>Página {page}</span>{page*25<(count??0)&&<Link href={`?page=${page+1}`}>Siguiente</Link>}</nav></>;
}
