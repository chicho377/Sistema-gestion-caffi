import Link from 'next/link';
import {requireProfile} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {uuid} from '@/features/catalog/schema';
import {ShipmentPanel, ShipmentPicker} from '@/components/shipment-panel';
import {CollapsibleRow} from '@/components/collapsible-row';
import {orderLabel, orderStates} from '@/features/orders/domain';
import {shipmentStates,deliveryTypes,type Shipment,type ShippingFinance} from '@/features/shipping/types';
import styles from '@/components/shipment.module.css';
export default async function ShippingPage({searchParams}:{searchParams:Promise<{order?:string;page?:string}>}){
 const actor=await requireProfile(),client=await createClient(),params=await searchParams,admin=actor.role==='admin';
 const orderId=params.order&&uuid.test(params.order)?params.order:null;
 const page=Math.max(1,Number.parseInt(params.page??'1')||1);
 let content;
 if(orderId){
 const o=await client.from('quotes_read').select('id,order_name,order_number,client_name:client_snapshot->>name,quoted_delivery_type,production_status,confirmed_at').eq('id',orderId).single();if(o.error||!o.data.confirmed_at)throw Error('Pedido confirmado no disponible.');
 const r=await client.from('shipments').select('*').eq('order_id',orderId).maybeSingle();if(r.error)throw Error('No se pudo consultar el envío.');
 let finance:ShippingFinance|null=null;const expenses:{id:string;description:string;amount_crc:string}[]=[];
 if(admin&&r.data){const f=await client.from('shipment_finances_read').select('*').eq('shipment_id',r.data.id).maybeSingle();if(f.error)throw Error('No se pudo consultar el costo.');finance=f.data;
 for(let offset=0;;offset+=500){const e=await client.from('expenses_read').select('id,description,amount_crc').eq('order_id',orderId).eq('currency','CRC').eq('status','valid').order('id').range(offset,offset+499);if(e.error)throw Error('No se pudieron consultar gastos.');expenses.push(...e.data);if(e.data.length<500)break;}}
 content=<><nav className={styles.links} aria-label="Navegación de entregas">
   <Link className="text-link" href="/envios">Todos los envíos</Link>
   <Link className="text-link" href={`/pedidos/${orderId}`}>Volver al pedido · {orderLabel(o.data)}</Link>
 </nav><ShipmentPanel key={`${r.data?.id??orderId}-${r.data?.revision??0}`} order={o.data} shipment={r.data as Shipment|null} admin={admin} finance={finance} expenses={expenses}/></>;
 }else{
 async function orderChoices() {
   const choices:{id:string;label:string}[]=[];
   for (let start=0;;start+=500) {
     const {data,error}=await client.from('quotes_read')
       .select('id,order_name,order_number,client_name:client_snapshot->>name,production_status')
       .not('confirmed_at','is',null).in('production_status',['confirmed','in_production','ready','delivered'])
       .order('confirmed_at',{ascending:false}).order('id').range(start,start+499);
     if (error) throw Error('No se pudieron cargar los pedidos para entrega.');
     for(const item of data) choices.push({
       id:item.id,
       label:`${orderLabel(item)} · ${orderStates[item.production_status as keyof typeof orderStates]}`,
     });
     if(data.length<500) return choices;
   }
 }
 const [r,choices]=await Promise.all([
   client.from('shipments').select('id,order_id,delivery_type,status,delivery_address',{count:'exact'})
     .order('created_at',{ascending:false}).order('id').range((page-1)*25,page*25-1),
   orderChoices(),
 ]);
 if(r.error)throw Error('No se pudieron cargar los envíos.');
 const orders = new Map<string,string>();
 if(r.data.length){
   const links=await client.from('quotes_read').select('id,order_name,order_number,client_name:client_snapshot->>name').in('id',r.data.map(s=>s.order_id));
   if(links.error)throw Error('No se pudieron identificar los pedidos.');
   for(const order of links.data)orders.set(order.id,orderLabel(order));
 }
 content=<>
   {choices.length ? <ShipmentPicker orders={choices}/> :
     <p className="message">Necesitas un <Link href="/pedidos" className="underline">pedido confirmado</Link> para preparar una entrega.</p>}
   <section className={styles.list}>
     <h2>Envíos y retiros</h2>
     {!r.data.length ? <p className="message">Todavía no hay entregas en esta página.</p> :
       <div className="catalog-table-wrap">
         <table className="catalog-table">
           <thead><tr><th>Pedido y cliente</th><th>Tipo</th><th>Estado</th><th>Destino</th><th>Acciones</th></tr></thead>
           <tbody>{(r.data as Shipment[]).map(s=>{
             const name=orders.get(s.order_id) ?? 'Pedido';
             return <CollapsibleRow key={s.id} title={name} label={`Detalles de ${name}`}
               subtitle={deliveryTypes[s.delivery_type]} badge={<span className="status-pill">{shipmentStates[s.status]}</span>}>
               <td data-label="Pedido"><Link className="text-link" href={`/pedidos/${s.order_id}`}>{name}</Link></td>
               <td data-label="Tipo" data-summary>{deliveryTypes[s.delivery_type]}</td>
               <td data-label="Estado" data-summary>{shipmentStates[s.status]}</td>
               <td data-label="Destino">{s.delivery_type==='pickup' ? 'Retiro' : s.delivery_address ?? 'Por indicar'}</td>
               <td><Link className="button secondary" href={`/envios?order=${s.order_id}`}>Abrir envío</Link></td>
             </CollapsibleRow>;
           })}</tbody>
         </table>
       </div>}
     {(page>1 || page*25<(r.count??0)) && <nav className="order-actions" aria-label="Páginas de envíos">
       {page>1&&<Link className="button secondary" href={`/envios?page=${page-1}`}>Anterior</Link>}
       {page*25<(r.count??0)&&<Link className="button secondary" href={`/envios?page=${page+1}`}>Siguiente</Link>}
     </nav>}
   </section>
 </>;
 }
 return <><div className="page-heading"><h1>Envíos y entregas</h1></div>{content}</>;
}
