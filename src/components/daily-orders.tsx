import Link from "next/link";
import { CalendarDays, ChevronRight, Timer, Wallet } from "lucide-react";
import { QuoteAlert } from "@/features/orders/alert";
import { businessDate, money, orderStates, type Quote } from "@/features/orders/domain";

export type DailyOrder = Pick<Quote, "id" | "client_snapshot" | "order_number" | "production_status" | "requested_delivery_date"> & {total?:string};
export const dailyColumns = "id,client_snapshot,order_number,production_status,requested_delivery_date";

export function localDay(day: string, year=false) {
  return new Date(day+"T12:00:00Z").toLocaleDateString("es-CR",{
    day:"numeric",month:"short",year:year?"numeric":undefined,timeZone:"America/Costa_Rica"
  });
}

export function DailyOrders({rows,balances}:{rows:DailyOrder[]; balances?:Record<string,string>}) {
  const today=businessDate();
  return <ul className="daily-orders">
    {rows.map(({id,client_snapshot,order_number,production_status:state,requested_delivery_date:date,total})=>{
      const href="/pedidos/"+id;
      const balance=balances?.[id];
      const canPay=state!=="quote" && state!=="cancelled" && balance!=null && !/^0([.]0+)?$/.test(balance);
      return <li key={id}>
        <Link className="order-main-link" href={href}>
          <span className="order-person">
            <strong>{client_snapshot.name}</strong>
            <small>{order_number || (state==="cancelled"?"Cotización cancelada":"Sin confirmar")}</small>
          </span>
          <span className="state-tag" data-state={state}>{orderStates[state]}</span>
          <span className="order-deadline">
            {(date!==today || state==="delivered" || state==="cancelled") && <span><CalendarDays size={16} aria-hidden/>Entrega {localDay(date, date.slice(0,4)!==today.slice(0,4))}</span>}
            <QuoteAlert today={today} date={date} status={state}/>
          </span>
          {balances && total!=null && <span className="order-money">Total {money(total)}
            {balance!=null && state!=="cancelled" && state!=="quote" &&
              <small>{canPay?"Saldo "+money(balance):"Pagado"}</small>}
          </span>}
          <ChevronRight className="go-order" size={19} aria-hidden/>
        </Link>
        {(state==="in_production" || canPay) && <div className="order-jumps">
          {state==="in_production" && <Link href={href+"#tiempo"}><Timer size={17}/>Cronómetro</Link>}
          {canPay && <Link href={href+"#pago"}><Wallet size={17}/>Registrar pago</Link>}
        </div>}
      </li>;
    })}
  </ul>;
}
