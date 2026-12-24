import { FoldCard } from "./fold-card";
import Link from 'next/link';
import { LiveFilters } from './live-filters';
import {Download} from 'lucide-react';
import {columns,display,label,reports,type Params,type Report,type Row} from '@/features/reports/model';
export function Series({title,rows,name,value}:{title:string;rows:Row[];name:string;value:string}){const maximum=Math.max(1,...rows.map(r=>Math.abs(Number(r[value]))));return <FoldCard title={title} expanded={!!rows.length}>{!rows.length?<p>Sin datos en el período.</p>:<><ul className="report-series">{rows.slice(0,10).map((r,i)=><li key={i}><span>{display(r[name])}</span><strong>{display(r[value])} CRC</strong><div aria-hidden="true" className="report-bar" style={{width:`${Math.abs(Number(r[value]))/maximum*100}%`}}/></li>)}</ul>{rows.length>10&&<details><summary>Ver los {rows.length-10} grupos restantes</summary>{rows.slice(10).map((r,i)=><p key={i}>{display(r[name])}: {display(r[value])} CRC</p>)}</details>}</>}</FoldCard>;}
export function Filters({params,admin,dashboard=false}:{params:Params;admin:boolean;dashboard?:boolean}) {
  const periods = {today:"Hoy",week:"Esta semana",month:"Este mes",previous:"Mes anterior",year:"Año",custom:"Rango personalizado"};
  return <LiveFilters className="panel report-filters">
    {dashboard && <input type="hidden" name="view" value="summary"/>}
    <label>Período
      <select name="period" data-fallback="month" defaultValue={params.period ?? "month"}>
        {Object.entries(periods).map(([value,name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </label>
    <label className="custom-day">Desde<input type="date" name="from" defaultValue={params.from}/></label>
    <label className="custom-day">Hasta<input type="date" name="to" defaultValue={params.to}/></label>
    {!dashboard && <>
      <label>Reporte
        <select name="kind" defaultValue={params.kind ?? (admin ? "orders":"inventory")}>
          {Object.entries(reports).filter(([key])=>admin || ["inventory","movements","hours","shipments","operation"].includes(key))
            .map(([value,name])=><option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <label>Buscar en el reporte
        <input type="search" name="q" aria-label="Buscar pedido, cliente, trabajador o material"
          placeholder="Pedido, cliente, trabajador o material" maxLength={200} defaultValue={params.q}/>
      </label>
      {admin && <label className="report-source">Fuente
          <select name="source" defaultValue={params.source ?? ""}>
            <option value="">Todas</option>
            <option value="payments">Pagos de pedidos</option>
            <option value="manual_income">Ingresos manuales</option>
            <option value="expenses">Gastos</option>
          </select>
        </label>}
      <details className="report-more" open={!!(params.state || params.entity || params.user || params.record)}>
        <summary>Más filtros</summary>
        <div>
        <label>Estado / acción exacta<input type="search" name="state" defaultValue={params.state}/></label>
      {admin && <>
        <label>Entidad de auditoría<input type="search" name="entity" defaultValue={params.entity}/></label>
        <label>Registro / UUID<input type="search" name="record" defaultValue={params.record}/></label>
        <label>Usuario UUID (auditoría)<input type="search" name="user" defaultValue={params.user}/></label>
      </>}
        </div>
      </details>
    </>}
  </LiveFilters>;
}
function ReportValue({value,field}:{value:unknown;field:string}) {
 if(value!==null && typeof value==='object') {
  const entries=Object.entries(value);
  if(!entries.length) return <span className="muted">{field==='envios_pendientes'?'Sin envíos pendientes':field==='causas'||field==='warnings'?'Sin observaciones':'Sin registros'}</span>;
  if(Array.isArray(value)) return <ul className="report-detail-list">{value.map((item,i)=><li key={i}><ReportValue value={item} field={field}/></li>)}</ul>;
  return <dl className="report-detail">{entries.map(([key,item])=><div key={key}><dt>{label(key)}</dt><dd><ReportValue value={item} field={key}/></dd></div>)}</dl>;
 }
 return <>{['estado','production_status','state','tipo','source_type','metodo','estado_gasto'].includes(field) && typeof value==='string'?label(value):display(value)}</>;
}
export function Values({data}:{data:Row}){return <dl className="report-values">{Object.entries(data).map(([k,v])=><div key={k}><dt>{label(k)}</dt><dd>{<ReportValue value={v} field={k}/>}</dd></div>)}</dl>;}
export function ProfitSummary({data,title="Rentabilidad del conjunto filtrado"}:{data:Row;title?:string}){return <FoldCard title={title} expanded><p>{display(data.estado_costos)}</p><Values data={{global_profit:data.global_profit,global_margin:data.global_margin,materiales_crc:data.materiales_crc,mano_obra_crc:data.mano_obra_crc,otros_gastos_crc:data.otros_gastos_crc}}/><h3>Pedidos con información completa</h3><Values data={{cantidad_pedidos:data.pedidos_completos,ingreso_crc:data.ingreso_completo_crc,costo_crc:data.costo_completo_crc,utilidad_subtotal_crc:data.utilidad_completos_crc,margen_subtotal:data.margen_completos}}/><h3>Excluidos por información incompleta</h3><Values data={{cantidad_pedidos:data.pedidos_incompletos,ingreso_comercial_crc:data.ingreso_incompleto_crc,causas:data.causas}}/></FoldCard>;}
function rowTitle(row: Row, index: number) {
  const first = row.material ?? row.trabajador ?? row.cliente ?? row.client ?? row.usuario ?? row.descripcion;
  const second = row.pedido ?? row.number ?? row.codigo ?? row.accion ?? row.source_type;
  const pieces = [first, second].filter((s): s is string =>
    typeof s === "string" && !!s && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s));
  return pieces.map(s=>s===row.source_type ? label(s) : s).join(" · ") || "Registro " + (index + 1);
}

export function ReportRows({report}:{report:Report}){const keys=columns(report);if(!report.rows.length)return <section className="panel"><h2>Sin resultados</h2><p>No hay registros para estos filtros.</p></section>;return <><div className="report-cards">{report.rows.map((row,i)=><FoldCard title={rowTitle(row,i)} key={String(row.id ?? i)+"-"+i}><Values data={Object.fromEntries(keys.map(k=>[k,row[k]]))}/>{report.kind==='profit'&&<Link href={`/costeo?order=${row.order_id}`} className="text-link">Ver costeo y detalle por línea</Link>}</FoldCard>)}</div><div className="report-table" tabIndex={0} role="region" aria-label="Tabla de resultados"><table><thead><tr>{keys.map(k=><th key={k}>{label(k)}</th>)}</tr></thead><tbody>{report.rows.map((row,i)=><tr key={i}>{keys.map(k=><td key={k}>{typeof row[k]==='object'&&row[k]!==null?<details><summary>Ver detalle</summary><ReportValue value={row[k]} field={k}/></details>:<ReportValue value={row[k]} field={k}/>}{k==='number'&&report.kind==='profit'&&<Link href={`/costeo?order=${row.order_id}`}> Ver detalle</Link>}</td>)}</tr>)}</tbody></table></div></>;}
export function ReportActions({params,report}:{params:Params;report:Report}){const q=new URLSearchParams(Object.entries(params).filter((e):e is [string,string]=>typeof e[1]==='string'));q.set('kind',report.kind);const prev=new URLSearchParams(q),next=new URLSearchParams(q);prev.set('page',String(report.page-1));next.set('page',String(report.page+1));return <div className="order-actions"><a className="button secondary" href={`/reportes/export?${q}&format=xlsx`}><Download size={18}/>Excel</a><a className="button secondary" href={`/reportes/export?${q}&format=pdf`}><Download size={18}/>PDF</a><span>{report.count} registros · Página {report.page}</span>{report.page>1&&<Link className="button secondary" href={`/reportes?${prev}`}>Anterior</Link>}{report.page*report.page_size<report.count&&<Link className="button secondary" href={`/reportes?${next}`}>Siguiente</Link>}</div>;}
