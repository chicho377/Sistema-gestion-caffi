"use server";
import {pieceLabel} from '@/features/orders/domain';
import {requireProfile} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {revalidatePath} from 'next/cache';
import {uuid} from '@/features/catalog/schema';
import type {WorkRead, WorkOperation} from './types';

export async function readWork(order: string | null): Promise<{data?: WorkRead; error?: string}> {
  await requireProfile();
  if (order && !uuid.test(order)) return {error: "Pedido inválido."};
  try {
    const client = await createClient();
    const {data, error} = await client.rpc("work_read", {target_order: order});
    if (error) return {error: "No se pudo consultar el tiempo. Reintenta al recuperar conexión."};
    const result = data as WorkRead;
    if (!order && result.sessions.length) {
      // work_read(null) limits the list to this worker's open sessions.
      // Resolve names in batches, without amounts or other order details.
      result.open_orders = {};
      const ids = result.sessions.map(session => session.order_id);
      for (let start = 0; start < ids.length; start += 80) {
        const identity = await client.from("quotes_read")
          .select("id,order_name,order_number,client_name:client_snapshot->>name")
          .in("id", ids.slice(start, start + 80));
        if (identity.error) return {error: "No se pudieron identificar los pedidos abiertos."};
        for (const {id, order_name, order_number, client_name} of identity.data) {
          result.open_orders[id] = {order_name, order_number, client_name};
        }
      }
    }
    return {data: result};
  } catch {
    return {error: "Sin conexión. El cronómetro conserva su estado en servidor."};
  }
}
export async function workLines(order:string){
 await requireProfile();if(!uuid.test(order))return {error:'Pedido inválido.'};
 const client=await createClient(),lines:{id:string;product_name_snapshot:string;is_active:boolean}[]=[];
 for(let offset=0;;offset+=500){const r=await client.from('quote_items_read').select('id,product_name_snapshot,is_active,size_cm,is_delivery').eq('order_id',order).order('id').range(offset,offset+499);if(r.error)return {error:'No se pudieron cargar las líneas.'};lines.push(...r.data.filter(item=>!item.is_delivery).map(item=>({id:item.id,product_name_snapshot:pieceLabel(item),is_active:item.is_active})));if(r.data.length<500)break;}
 return {lines};
}
export async function operateWork(request:string,operation:WorkOperation,target:string,revision:number|null,payload:Record<string,unknown>){
 await requireProfile();if(!uuid.test(request)||!uuid.test(target))return {error:'Identificador inválido.'};
 try{const {error}=await(await createClient()).rpc('work_operate',{request_id:request,operation,target,expected_revision:revision,payload});
 if(error)return {error:['22023','PT409','42501'].includes(error.code)?error.message:'No se pudo guardar. Revisa los datos de la sesión.',conflict:error.code==='PT409'};
 revalidatePath('/tiempo');revalidatePath('/pedidos','layout');return {success:true};
 }catch{return {error:'Acción no confirmada por falta de conexión. Consulta el estado real antes de reintentar.'};}
}
