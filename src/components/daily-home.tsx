import { FoldCard } from "./fold-card";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChartNoAxesCombined, ChevronRight, PackageCheck, Plus, Receipt, Timer, UserRoundPlus, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { businessDate } from "@/features/orders/domain";
import { DailyOrders, dailyColumns, type DailyOrder } from "./daily-orders";

function Yarn() {
  return <svg viewBox="0 0 204 144" aria-hidden className="yarn">
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 126C20 106 53 137 81 119S150 127 181 105Q204 89 185 82T160 113" stroke="#bc3973" strokeWidth="3"/>
      <path d="M117 77L162 18Q168 10 175 15Q182 21 173 27" stroke="#5c2441" strokeWidth="6"/>
      <path d="M116 78L152 31" stroke="#e79645" strokeWidth="10"/>
      <ellipse cx="105" cy="82" rx="56" ry="51" fill="#f689ac" stroke="#a70459" strokeWidth="2.6"/>
      <path d="M50 81Q91 87 128 35M50 90Q99 94 137 42M54 99Q99 105 144 50M60 109Q109 115 150 58M71 121Q124 120 156 68M89 130Q134 123 160 80M124 129Q147 117 157 100" stroke="#b92167" strokeWidth="3.8"/>
      <path d="M56 66Q71 66 86 75M65 48Q86 55 99 66M79 38Q105 47 110 55M98 32L120 44" stroke="#fff0f6" strokeWidth="6"/>
      <path d="M63 60Q80 62 92 70M74 43Q93 46 105 60M90 34Q108 40 115 50" stroke="#b92167" strokeWidth="3"/>
      <path d="M29 30v16m-8-8h16m151 12v11m-6-5h12" stroke="#dd0675" strokeWidth="3"/>
    </g>
  </svg>;
}

const shortcuts = [
  ["/tiempo",Timer,"Cronómetro"],
  ["/pedidos?mode=collect",Wallet,"Cobrar"],
  ["/clientes/nuevo",UserRoundPlus,"Nuevo cliente"],
  ["/gastos/nuevo",Receipt,"Anotar gasto"],
] as const;

export function HomeTabs({summary=false}:{summary?:boolean}) {
  return <nav className="home-tabs" aria-label="Vistas de inicio">
    <Link aria-current={!summary?"page":undefined} href="/dashboard"><CalendarDays size={17}/>Mi día</Link>
    <Link aria-current={summary?"page":undefined} href="/dashboard?view=summary"><ChartNoAxesCombined size={17}/>Resumen</Link>
  </nav>;
}

export async function DailyHome({forbidden}:{forbidden:boolean}) {
  const client=await createClient();
  const today=businessDate();
  const states=["quote","confirmed","in_production","ready"];
  const [upcoming, working, ready, late]=await Promise.all([
    client.from("quotes_read").select(dailyColumns).in("production_status",states).order("requested_delivery_date").order("id").limit(6),
    client.from("quotes_read").select("id",{count:"exact",head:true}).eq("production_status","in_production"),
    client.from("quotes_read").select("id",{count:"exact",head:true}).eq("production_status","ready"),
    client.from("quotes_read").select("id",{count:"exact",head:true}).in("production_status",states).lt("requested_delivery_date",today),
  ]);
  const rows=(upcoming.data??[]) as DailyOrder[];
  const day=new Date(today+"T12:00:00Z").toLocaleDateString("es-CR",{weekday:"long",day:"numeric",month:"long",timeZone:"America/Costa_Rica"});
  return <div className="daily-home">
    <HomeTabs/>
    {forbidden && <p className="message error" role="alert">Tu rol no permite acceder a esa sección.</p>}
    <section className="today-banner">
      <div>
        <h1>Mi taller</h1>
        <time dateTime={today}>{day}</time>
      </div>
      <Yarn/>
      <Link className="button primary" href="/pedidos/nuevo"><Plus size={18}/>Nuevo pedido</Link>
    </section>
    <nav className="daily-shortcuts" aria-label="Acciones rápidas">
      {shortcuts.map(([href,Icon,title])=><Link key={href} href={href}><Icon size={19} aria-hidden/>{title}</Link>)}
    </nav>
    <div className="today-work">
      <FoldCard expanded className="agenda" title="Por entregar">

        {upcoming.error ? <p role="alert">No se pudo cargar la agenda. <Link className="underline" href="/pedidos">Abrir pedidos</Link></p>
          : rows.length ? <DailyOrders rows={rows}/>
          : <div className="agenda-empty">
              <PackageCheck size={34}/><h3>Sin entregas pendientes</h3>
              <p>Aquí verás tus pedidos y cotizaciones por fecha de entrega.</p>
              <Link href="/pedidos" className="text-link">Consultar historial de pedidos</Link>
            </div>}
      {rows.length > 0 && <div className="agenda-head"><Link href="/pedidos?state=open">Ver todos <ArrowRight size={16}/></Link></div>}
      </FoldCard>
      <FoldCard expanded className="daily-states" title="Estado de pedidos">
        {([["late","Atrasados",late],["in_production","En producción",working],["ready","Listos para entregar",ready]] as const).map(([key,title,result])=>
          <Link key={key} href={"/pedidos?state="+key}>
            <span className="count-tile" data-state={result.count ? key : undefined}>
              {result.error || result.count==null?<><span aria-hidden>—</span><span className="sr-only">Cantidad no disponible</span></>:result.count}
            </span>
            {title}<ChevronRight size={17}/>
          </Link>)}
        <Link href="/envios"><span className="count-tile"><PackageCheck size={19}/></span>Envíos y retiros<ChevronRight size={17}/></Link>
      </FoldCard>
    </div>
  </div>;
}
