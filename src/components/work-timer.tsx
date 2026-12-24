"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronRight, CirclePause, History, Pause, Play, Plus, Settings2, Square, Timer, TimerOff, X } from "lucide-react";
import Swal from "sweetalert2";
import { toast } from "sonner";
import { readWork, operateWork, workLines } from "@/features/work/actions";
import { duration, focusedSession, type WorkOrder, type WorkRead, type WorkSession, type WorkOperation } from "@/features/work/types";
import { orderLabel, orderStates, type Quote } from "@/features/orders/domain";
import { ActionDialog } from "@/components/action-dialog";
import { CollapsibleRow } from "@/components/collapsible-row";
import "./work-timer.css";

export type OrderOption = WorkOrder & Pick<Quote, "id" | "production_status" | "requested_delivery_date">;
type Line = {id: string; product_name_snapshot: string; is_active: boolean};
type TeamMember = {id: string; full_name: string; status: string};
type Controls = {userId: string; admin: boolean};
const names = {running: "Trabajando", paused: "En pausa", finished: "Finalizada"};
const notices = {
  start: "Cronómetro iniciado", pause: "Cronómetro pausado", resume: "Cronómetro reanudado",
  finish: "Tiempo guardado", correct: "Sesión corregida", historical: "Sesión guardada",
};
const date = (value: string) => new Intl.DateTimeFormat("es-CR", {
  timeZone: "America/Costa_Rica", dateStyle: "short", timeStyle: "medium", hourCycle: "h23",
}).format(new Date(value));
const day = (value: string) => new Intl.DateTimeFormat("es-CR", {
  timeZone: "America/Costa_Rica", day: "numeric", month: "short",
}).format(new Date(value + "T12:00:00Z"));
const local = (value: string | null) => value ? new Date(new Date(value).getTime()-6*3600000).toISOString().slice(0,23) : "";
const instant = (value: string) => value ? value + "-06:00" : null;

function orderTitle(order?: WorkOrder) {
  return order?.order_name || order?.client_name || order?.order_number || "Pedido";
}

function orderDetails(order?: WorkOrder) {
  return [order?.order_name && order.client_name, (order?.order_name || order?.client_name) && order.order_number]
    .filter(Boolean).join(" · ");
}

// Only the server's elapsed_seconds is persisted. The interval animates that reading.
function useWork(order: string | null, initial?: WorkRead, enabled = true) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const anchor = useRef<number | null>(null);
  const sequence = useRef(0);
  const running = data?.sessions.some((s) => s.status === "running");
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const current = ++sequence.current;
    try {
      const result = await readWork(order);
      if (current !== sequence.current) return;
      if (!result.data) {
        setError(result.error || "No se pudo verificar el cronómetro.");
        return;
      }
      setData(result.data);
      anchor.current = performance.now();
      setTick(0);
      setError("");
      return result.data;
    } catch {
      if (current === sequence.current) setError("Sin conexión. Vuelve a consultar el cronómetro cuando recuperes la señal.");
    }
  }, [enabled, order]);

  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const first = setTimeout(sync, 0);
    const interval = setInterval(sync, 15000);
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [refresh, enabled]);

  useEffect(() => {
    if (!running || error) return;
    anchor.current ??= performance.now();
    const clock = setInterval(() => {
      if (anchor.current !== null) setTick(Math.max(0, Math.floor((performance.now()-anchor.current)/1000)));
    }, 1000);
    return () => clearInterval(clock);
  }, [running, error]);

  return {
    data, error, refresh,
    seconds: (s: WorkSession) => s.elapsed_seconds + (s.status === "running" && !error ? tick : 0),
  };
}

const TimerContext = createContext<ReturnType<typeof useWork> | null>(null);

export function WorkProvider({children}: {children: ReactNode}) {
  const clock = useWork(null);
  return <TimerContext.Provider value={clock}>{children}</TimerContext.Provider>;
}

export function WorkIndicator() {
  const clock = useContext(TimerContext)!;
  if (!clock.data?.sessions.length && !clock.error) return null;
  return <TimerPopover clock={clock}/>;
}

function TimerPopover({clock}: {clock: ReturnType<typeof useWork>}) {
  const [expanded, setExpanded] = useState(false);
  const container = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const sessions = clock.data?.sessions ?? [];
  const running = sessions.find(item => item.status === "running");
  const paused = sessions.filter(item => item.status === "paused");
  const ordered = running ? [running, ...paused] : paused;
  const summary = [
    running && "1 en marcha",
    paused.length && (paused.length === 1 ? "1 pedido en pausa" : `${paused.length} pedidos en pausa`),
  ].filter(Boolean).join(" y ");

  useEffect(() => {
    if (!expanded) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpanded(false);
        trigger.current?.focus();
      }
    };
    const close = () => setExpanded(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("popstate", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("popstate", close);
    };
  }, [expanded]);

  const label = clock.error ? "Cronómetro sin sincronizar" : "Cronómetro · " + summary;
  const Icon = clock.error ? TimerOff : running ? Timer : CirclePause;
  return <aside className="work-indicator timer-indicator" ref={container} aria-label="Tu cronómetro">
    <button type="button" ref={trigger} className="timer-trigger" aria-expanded={expanded}
      aria-controls={panelId} aria-label={label} title={label}
      data-state={clock.error ? "error" : running ? "running" : "paused"}
      onClick={() => setExpanded(value => !value)}>
      <Icon size={21} aria-hidden/>
      <span aria-hidden>{clock.error ? "!" : sessions.length > 99 ? "99+" : sessions.length}</span>
    </button>
    <div id={panelId} className="timer-popover" hidden={!expanded}>
      <div className="timer-popover-header">
        <strong>Mis cronómetros</strong>
        <button type="button" className="icon-button" aria-label="Cerrar cronómetros" onClick={() => {
          setExpanded(false);
          trigger.current?.focus();
        }}><X size={18} aria-hidden/></button>
      </div>
      {clock.error && <p role="alert">{clock.error}</p>}
      <ul>{ordered.map(session => {
        const order = clock.data?.open_orders?.[session.order_id];
        return <li key={session.id}>
          <Link href={`/tiempo?order=${session.order_id}`} prefetch={false} onClick={() => setExpanded(false)}>
            <span className="timer-identity">
              <strong>{orderTitle(order)}</strong>
              <small>{orderDetails(order)}</small>
            </span>
            <span className="timer-reading" data-state={session.status}>
              <strong>{duration(clock.seconds(session))}</strong>
              <small>{session.status === "running" ? <Play size={12} aria-hidden/> : <Pause size={12} aria-hidden/>}
                {names[session.status]}</small>
            </span>
          </Link>
        </li>;
      })}</ul>
      <Link href="/tiempo" onClick={() => setExpanded(false)}>
        Ver todos los tiempos <ArrowRight size={16} aria-hidden/>
      </Link>
    </div>
  </aside>;
}

function useTimerActions(userId: string, history?: ReturnType<typeof useWork>) {
  const clock = useContext(TimerContext)!;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const request = useRef<{signature: string; id: string} | null>(null);
  const newSession = useRef<string | null>(null);

  async function refresh() {
    const [state] = await Promise.all([clock.refresh(), history?.refresh()]);
    if (state?.sessions.some((item) => item.id === newSession.current)) newSession.current = null;
  }

  function run(operation: WorkOperation, target: string, revision: number | null, payload: Record<string,unknown>, onSuccess?: () => void) {
    const signature = JSON.stringify({operation, target, revision, payload});
    if (request.current?.signature !== signature) request.current = {signature, id: crypto.randomUUID()};
    const id = request.current.id;
    setError("");
    start(async () => {
      try {
        const result = await operateWork(id, operation, target, revision, payload);
        if (result.error) {
          setError(result.error);
          await refresh();
          return;
        }
        request.current = null;
        newSession.current = null;
        onSuccess?.();
        toast.success(notices[operation]);
        await refresh();
        router.refresh();
      } catch {
        setError("Acción no confirmada. Recarga el estado antes de reintentar.");
      }
    });
  }

  async function control(op: "pause" | "resume" | "finish", session: WorkSession) {
    let reason: string | undefined;
    if (session.user_id !== userId) {
      const result = await Swal.fire({
        title: op === "pause" ? "Pausar sesión ajena" : "Finalizar sesión ajena",
        text: `Esta acción afecta a ${session.worker_name}.`,
        input: "textarea", inputLabel: "Motivo obligatorio", inputAttributes: {maxlength: "1000"},
        inputValidator: (v) => !v.trim() ? "Indica un motivo" : undefined,
        showCancelButton: true, confirmButtonText: "Confirmar", cancelButtonText: "Volver",
        confirmButtonColor: "#A70459",
      });
      if (!result.isConfirmed) return;
      reason = result.value;
    } else if (op === "finish") {
      const result = await Swal.fire({
        title: "Finalizar sesión", text: "Se guardará el tiempo trabajado sin contar las pausas.",
        showCancelButton: true, confirmButtonText: "Finalizar", cancelButtonText: "Volver", confirmButtonColor: "#A70459",
      });
      if (!result.isConfirmed) return;
    }
    run(op, session.id, session.revision, reason ? {reason} : {});
  }

  function create(operation: "start" | "historical", payload: Record<string,unknown>, onSuccess?: () => void) {
    newSession.current ??= crypto.randomUUID();
    run(operation, newSession.current, null, payload, onSuccess);
  }

  const message = error || history?.error || clock.error;
  const warning = message && <div role="alert" className="message error timer-error">
    <p>{message}</p>
    <button type="button" className="button secondary" disabled={pending} onClick={() => {
      setError("");
      void refresh();
    }}>Recargar estado</button>
  </div>;
  return {clock, create, run, control, pending, warning, userId};
}

type Actions = ReturnType<typeof useTimerActions>;

function SetupHint({admin}: {admin: boolean}) {
  return <div className="timer-setup">
    <p>Falta configurar una tarifa válida para iniciar el cronómetro.</p>
    {admin ? <Link href="/configuracion#valor-hora"><Settings2 size={17} aria-hidden/>Configurar valor por hora</Link>
      : <p>Pide a la persona administradora que la configure.</p>}
  </div>;
}

function SessionButtons({session, actions}: {session: WorkSession; actions: Actions}) {
  const {pending, control, userId} = actions;
  const own = session.user_id === userId;
  const pause = session.status === "running";
  const blocked = !pause && actions.clock.data?.sessions.some((item) => item.status === "running");
  return <div className="timer-actions">
    {(own || pause) && <button type="button" className={own ? "button primary" : "button secondary"}
      disabled={pending || blocked} onClick={() => void control(pause ? "pause" : "resume", session)}>
      {pause ? <Pause size={18} aria-hidden/> : <Play size={18} aria-hidden/>}
      {pause ? "Pausar" : "Reanudar"}
    </button>}
    <button type="button" className="button secondary" disabled={pending} onClick={() => void control("finish", session)}>
      <Square size={16} aria-hidden/>Finalizar
    </button>
  </div>;
}

function StartForm({orderId, lines, actions, initialLine, compact}: {
  orderId: string; lines: Line[]; actions: Actions; initialLine?: string; compact?: boolean;
}) {
  const ready = actions.clock.data?.can_start;
  const optional = <>
    <label>Producto
      <select name="line" defaultValue={initialLine ?? ""}>
        <option value="">Pedido completo</option>
        {lines.map((line) => <option key={line.id} value={line.id}>
          {line.product_name_snapshot}{!line.is_active ? " (histórica)" : ""}
        </option>)}
      </select>
    </label>
    <label>Actividad
      <input name="activity" maxLength={1000} placeholder="Tejido, acabados…"/>
    </label>
  </>;
  return <form className="timer-start" onSubmit={(e) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    actions.create("start", {order_id: orderId, order_item_id: fields.get("line") || null, activity: fields.get("activity") || null});
  }}>
    {compact ? <details>
      <summary>Producto o actividad opcional</summary>
      <div className="timer-fields">{optional}</div>
    </details> : <div className="timer-fields">{optional}</div>}
    <button className="button primary" disabled={actions.pending || !ready}>
      <Play size={18} aria-hidden/>Iniciar
    </button>
  </form>;
}

function TimerControls({orderId, lines, admin, actions, initialLine, compact}: {
  orderId: string; lines: Line[]; admin: boolean; actions: Actions; initialLine?: string; compact?: boolean;
}) {
  const {clock, pending} = actions;
  if (!clock.data) return clock.error ? null : <p role="status">Consultando tu sesión…</p>;
  const session = clock.data.sessions.find((item) => item.order_id === orderId);
  const other = clock.data.sessions.find((item) => item.status === "running" && item.order_id !== orderId);
  const activity = session?.activity || lines.find((item) => item.id === session?.order_item_id)?.product_name_snapshot;
  return <>
    {session && <div className="timer-display" data-state={session.status}>
      <span role="status">{names[session.status]}</span>
      <strong role="timer" aria-label="Tiempo trabajado" className="work-clock">{duration(clock.seconds(session))}</strong>
      {activity && <span>{activity}</span>}
    </div>}
    {other && <div className="timer-setup timer-switch">
      <p>Para {session ? "reanudar" : "iniciar"} aquí, pausa el otro pedido.</p>
      <button type="button" className="button secondary" disabled={pending}
        onClick={() => void actions.control("pause", other)}>
        <Pause size={18} aria-hidden/>Pausar {orderTitle(clock.data.open_orders?.[other.order_id])}
      </button>
    </div>}
    {session ? <SessionButtons session={session} actions={actions}/> : !other && <>
      {!clock.data.can_start && <SetupHint admin={admin}/>}
      <StartForm orderId={orderId} lines={lines} actions={actions} initialLine={initialLine} compact={compact}/>
    </>}
  </>;
}

export function OrderTimer({orderId, lines, userId, admin}: Controls & {orderId: string; lines: Line[]}) {
  const history = useWork(orderId);
  const actions = useTimerActions(userId, history);
  const total = history.data && duration(history.data.sessions.reduce((sum, session) => sum + history.seconds(session), 0));
  return <details open className="panel timer-card" aria-busy={actions.pending}>
    <summary><Timer size={20} aria-hidden/>Cronómetro{total && <small>Total {total}</small>}</summary>
    <div className="timer-focus timer-order-body">
      {actions.warning}
      <TimerControls orderId={orderId} lines={lines} admin={admin} actions={actions} compact/>
      <Link className="timer-total-link" href={`/tiempo?order=${orderId}`} aria-label={`Tiempo acumulado ${total ?? ""}, consultar sesiones`}>
        <History size={17} aria-hidden/>Total {total ?? "…"}
      </Link>
    </div>
  </details>;
}

function PausedOrders({orders, paused, actions}: {orders: OrderOption[]; paused: WorkSession[]; actions: Actions}) {
  if (!paused.length) return null;
  const running = actions.clock.data?.sessions.some((session) => session.status === "running");
  return <section aria-label="Mis pedidos en pausa" className="timer-picker">
    <h2><Pause size={20} aria-hidden/>En pausa</h2>
    <ul className="timer-paused">
      {paused.map((session) => {
        const item = orders.find((entry) => entry.id === session.order_id);
        return <li key={session.id}>
          <Link href={`/tiempo?order=${session.order_id}`}>
            <span>
              <strong>{orderTitle(item)}</strong>
              <small>{orderDetails(item)}</small>
              {session.activity && <small>{session.activity}</small>}
            </span>
            <span className="work-clock">{duration(session.elapsed_seconds)}</span>
            <ChevronRight size={18} aria-hidden/>
          </Link>
          {!running && <button type="button" className="button secondary" disabled={actions.pending}
            aria-label={`Reanudar ${item ? orderLabel(item) : "pedido"}`}
            onClick={() => void actions.control("resume", session)}>
            <Play size={18} aria-hidden/><span>Reanudar</span>
          </button>}
        </li>;
      })}
    </ul>
  </section>;
}

function OrderPicker({orders, order, open}: {orders: OrderOption[]; order: OrderOption | null; open: WorkSession[]}) {
  const router = useRouter();
  const states = new Map(open.map((session) => [session.order_id, names[session.status]]));
  const active = orders.filter((item) => item.production_status === "in_production" && !states.has(item.id));
  return <section className="timer-picker">
    {!order && (active.length ? <>
      <h2>{open.length ? "Otros pedidos en producción" : "Elige un pedido"}</h2>
      <div className="timer-choices">
        {active.slice(0, 4).map((item) => <Link key={item.id} href={`/tiempo?order=${item.id}`}>
          <span><strong>{orderTitle(item)}</strong>
            <small>{orderDetails(item)}</small>
            <small>Entrega {day(item.requested_delivery_date)}</small>
          </span>
          <ChevronRight size={20} aria-hidden/>
        </Link>)}
      </div>
    </> : !open.length && <div className="timer-setup">
      <p>Aún no hay pedidos en producción.</p>
      <Link href="/pedidos">Ir a pedidos<ArrowRight size={16} aria-hidden/></Link>
    </div>)}
    {orders.length > 0 && <label>{order ? "Cambiar de pedido" : "Todos los pedidos e historiales"}
      <select aria-label="Pedido para control de horas" value={order?.id ?? ""} onChange={(event) =>
        router.push(event.target.value ? `/tiempo?order=${event.target.value}` : "/tiempo")}>
        <option value="">{order ? "Mis cronómetros" : "Selecciona un pedido"}</option>
        {orders.map((item) => <option key={item.id} value={item.id}>
          {orderLabel(item)} · {states.get(item.id) ?? orderStates[item.production_status]}
        </option>)}
      </select>
    </label>}
  </section>;
}

export function WorkPanel({initial, order, orders, lines, userId, admin, workers, rates, initialLine}: Controls & {
  initial?: WorkRead;
  order: OrderOption | null;
  orders: OrderOption[];
  lines: Line[];
  workers: TeamMember[];
  rates: Record<string,string>;
  initialLine?: string;
}) {
  const history = useWork(order?.id ?? null, initial, Boolean(order));
  const actions = useTimerActions(userId, history);
  const {pending, clock, warning} = actions;
  const open = clock.data?.sessions ?? [];
  const focus = focusedSession(open);
  const current = order ?? (focus && orders.find((item) => item.id === focus.order_id));
  const paused = open.filter((item) => item.status === "paused" && item.id !== focus?.id);
  const sessions = history.data?.sessions ?? [];

  return <div className="timer-page" aria-busy={pending}>
    {warning}
    {!order && !clock.data && !clock.error && <p role="status">Consultando tus sesiones…</p>}
    {current ? <section className="panel timer-focus">
      <header>
        <h2><Timer size={22} aria-hidden/>{orderTitle(current)}</h2>
        <span className="muted">{orderDetails(current)}</span>
      </header>
      {current.production_status === "in_production"
        ? <TimerControls actions={actions} orderId={current.id} lines={lines} initialLine={initialLine} admin={admin}/>
        : <p>{orderStates[current.production_status]} · Solo puedes iniciar en producción.</p>}
      {!order && <Link className="timer-history-link" href={`/tiempo?order=${current.id}`}>
        <History size={18} aria-hidden/>Ver historial de horas
      </Link>}
    </section> : clock.data && !clock.data.can_start && <SetupHint admin={admin}/>}
    {!order && <PausedOrders orders={orders} paused={paused} actions={actions}/>}
    <OrderPicker orders={orders} order={order} open={open}/>
    {order && <section className="timer-history">
        <h2><History size={22} aria-hidden/>Historial de trabajo</h2>
        {history.data && <div data-testid="work-total" className="timer-total">
          <span>Total del pedido</span>
          <strong>{duration(sessions.reduce((total, item) => total + history.seconds(item), 0))}</strong>
        </div>}
        <p className="muted">Tiempo sin pausas · Hora de Costa Rica</p>
        {!sessions.length ? <p className="message">Todavía no hay sesiones en este pedido.</p>
          : <div className="catalog-table-wrap">
            <table className="catalog-table">
              <thead><tr>
                <th>Persona y actividad</th><th>Inicio y fin</th><th>Tiempo</th>
                {admin && <><th>Tarifa histórica</th><th>Acciones</th></>}
              </tr></thead>
              <tbody>
                {sessions.map((item) => <CollapsibleRow key={item.id} label={`Detalles de ${item.worker_name} · ${date(item.started_at)}`}
                  title={item.worker_name} subtitle={`${names[item.status]} · ${date(item.started_at)}`}
                  badge={<strong className="work-clock">{duration(history.seconds(item))}</strong>}>
                  <td data-label="Persona">
                    <strong>{item.worker_name}</strong>
                    <small>{item.activity || "Sin actividad indicada"}</small>
                    <small>{item.order_item_id ? lines.find((line) => line.id === item.order_item_id)?.product_name_snapshot : "Pedido completo"}</small>
                  </td>
                  <td data-label="Inicio y fin">
                    {date(item.started_at)}
                    <small>{item.finished_at ? date(item.finished_at) : "Abierta"}</small>
                    {item.pauses.length > 0 && <details>
                      <summary>Pausas ({item.pauses.length})</summary>
                      {item.pauses.map((pause, index) => <p key={pause.id ?? index}>
                        {date(pause.paused_at)} → {pause.resumed_at ? date(pause.resumed_at) : "En pausa"}
                      </p>)}
                    </details>}
                  </td>
                  <td data-label="Tiempo" data-summary>
                    <span>{names[item.status]}</span>
                    <strong className="work-clock">{duration(history.seconds(item))}</strong>
                  </td>
                  {admin && <>
                    <td data-label="Tarifa">{rates[item.id] ? `₡${rates[item.id]} / hora` : "Consultar al recargar"}</td>
                    <td>
                      {item.status === "finished" ? <HistoryEditor session={item} orders={orders} lines={lines}
                        workers={workers} actions={actions}/> : item.user_id !== userId
                        ? <SessionButtons session={item} actions={actions}/>
                        : <span className="muted">Tu sesión actual</span>}
                    </td>
                  </>}
                </CollapsibleRow>)}
              </tbody>
            </table>
          </div>}
        {admin && <HistoryEditor orders={orders} lines={lines} workers={workers} actions={actions} defaultOrder={order.id}/>}
    </section>}
  </div>;
}

function HistoryEditor({session, orders, lines, workers, actions, defaultOrder}: {
  session?: WorkSession; orders: OrderOption[]; lines: Line[]; workers: TeamMember[]; actions: Actions; defaultOrder?: string;
}) {
  // Keep the revision opened by the administrator even when the timer refreshes.
  const [editing, setEditing] = useState<WorkSession | "new" | null>(null);
  const title = session ? "Corregir sesión" : "Registrar sesión histórica";
  function close() { setEditing(null); }
  return <ActionDialog title={title} wide open={editing !== null} disabled={actions.pending}
    onOpenChange={value => { if (!actions.pending) setEditing(value ? session ?? "new" : null); }}
    className={session ? "timer-edit-link" : "timer-edit-link timer-manual"}
    trigger={<>{!session && <Plus size={17} aria-hidden/>}{title}</>}>
    {editing && <>
      {actions.warning}
      <WorkEdit orders={orders} lines={lines} workers={workers} pending={actions.pending}
        defaultOrder={defaultOrder} session={editing === "new" ? undefined : editing}
        onSave={data => editing === "new" ? actions.create("historical", data, close)
          : actions.run("correct", editing.id, editing.revision, data, close)}/>
    </>}
  </ActionDialog>;
}
function WorkEdit({session,orders,lines,workers,pending,defaultOrder,onSave}:{session?:WorkSession;orders:OrderOption[];lines:Line[];workers:{id:string;full_name:string;status:string}[];pending:boolean;defaultOrder?:string;onSave:(p:Record<string,unknown>)=>void}){
 const [lineOptions,setLineOptions]=useState(lines),[selectedLine,setSelectedLine]=useState(session?.order_item_id??''),[loadingLines,setLoadingLines]=useState(false);
 const initialPauses=(session?.pauses??[]).map(p=>({paused_at:local(p.paused_at),resumed_at:local(p.resumed_at),original:p as {paused_at:string;resumed_at:string|null}|undefined}));const [pauses,setPauses]=useState(initialPauses);const [formError,setFormError]=useState('');
 return <form aria-busy={pending} onChange={e=>{e.currentTarget.dataset.unsaved='true';}} data-unsaved={JSON.stringify(pauses)!==JSON.stringify(initialPauses)||undefined} onSubmit={async e=>{e.preventDefault();setFormError('');const f=new FormData(e.currentTarget),p:Record<string,unknown>={reason:f.get('reason')};for(const k of ['order_id','order_item_id','activity','started_at','finished_at']){const value=String(f.get(k)??'');const original=session?(k==='started_at'||k==='finished_at'?local(session[k]):String(session[k as 'order_id'|'order_item_id'|'activity']??'')):undefined;if(value!==original)p[k]=k.endsWith('_at')?instant(value):value||null;}if(!session){p.user_id=f.get('user_id');p.hourly_rate=f.get('hourly_rate');}if(!session||JSON.stringify(pauses)!==JSON.stringify(initialPauses))p.pauses=pauses.map(x=>({paused_at:x.original&&x.paused_at===local(x.original.paused_at)?x.original.paused_at:instant(x.paused_at),resumed_at:x.original&&x.resumed_at===local(x.original.resumed_at)?x.original.resumed_at:instant(x.resumed_at)}));if(p.hourly_rate&&(!/^\d+(\.\d{1,2})?$/.test(String(p.hourly_rate))||!/[1-9]/.test(String(p.hourly_rate)))){setFormError('Tarifa positiva con máximo dos decimales.');return;}const r=await Swal.fire({title:session?'Corregir historia':'Registrar historia',text:'Se conservarán el motivo y los datos en auditoría.',showCancelButton:true,confirmButtonText:'Guardar',cancelButtonText:'Volver',confirmButtonColor:'#A70459'});if(r.isConfirmed)onSave(p);}}>
 <fieldset className="quote-fields work-edit" disabled={pending}><p className="muted">Fechas en Costa Rica. La tarifa y el trabajador de una sesión existente nunca cambian.</p>{formError&&<p role="alert">{formError}</p>}
 {!session&&<><label>Trabajador<select name="user_id" required>{workers.map(w=><option key={w.id} value={w.id}>{w.full_name}{w.status==='inactive'?' (inactivo)':''}</option>)}</select></label><label>Tarifa histórica CRC<input name="hourly_rate" inputMode="decimal" required pattern="[0-9]+([.][0-9]{1,2})?"/></label></>}
 <label>Pedido<select name="order_id" required disabled={loadingLines} defaultValue={session?.order_id??defaultOrder} onChange={async e=>{setSelectedLine('');setLineOptions([]);setLoadingLines(true);try{const r=await workLines(e.target.value);if(r.error)setFormError(r.error);else setLineOptions(r.lines??[]);}catch{setFormError('Sin conexión: vuelve a seleccionar el pedido.');}finally{setLoadingLines(false);}}}>{orders.map(o=><option key={o.id} value={o.id}>{orderLabel(o)}</option>)}</select></label>
 <label>Línea (opcional)<select name="order_item_id" disabled={loadingLines} value={selectedLine} onChange={e=>setSelectedLine(e.target.value)}><option value="">Pedido completo</option>{lineOptions.map(l=><option key={l.id} value={l.id}>{l.product_name_snapshot}{!l.is_active?' (histórica)':''}</option>)}</select></label>
 <label>Actividad<input name="activity" maxLength={1000} defaultValue={session?.activity??''}/></label><label>Inicio<input type="datetime-local" step="0.001" name="started_at" required defaultValue={local(session?.started_at??null)}/></label><label>Fin<input type="datetime-local" step="0.001" name="finished_at" required defaultValue={local(session?.finished_at??null)}/></label>
 {pauses.map((p,i)=><div className="work-pause" key={i}><label>Inicio pausa {i+1}<input type="datetime-local" step="0.001" required value={p.paused_at} onChange={e=>setPauses(pauses.map((v,j)=>j===i?{...v,paused_at:e.target.value}:v))}/></label><label>Fin pausa {i+1}<input type="datetime-local" step="0.001" required value={p.resumed_at} onChange={e=>setPauses(pauses.map((v,j)=>j===i?{...v,resumed_at:e.target.value}:v))}/></label><button type="button" className="button secondary" aria-label={`Quitar pausa ${i+1}`} onClick={()=>setPauses(pauses.filter((_,j)=>j!==i))}><X size={18}/></button></div>)}
 <button type="button" className="button secondary" onClick={()=>setPauses([...pauses,{paused_at:'',resumed_at:'',original:undefined}])}><Plus size={18}/>Agregar pausa</button><label>Motivo<textarea name="reason" required maxLength={1000}/></label><button className="button primary" disabled={loadingLines}>Guardar historia</button></fieldset></form>;
}
