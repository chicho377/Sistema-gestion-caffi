// Only imported by the local HTTP fixture. Standalone timer data is opt-in.
const order = {
  id: "76000100-0000-4000-8000-000000000001",
  order_name: "Bufanda de flores",
  order_number: "PED-2026-00123",
  client_name: "María López",
  client_snapshot: { name: "María López" },
  production_status: "in_production",
  requested_delivery_date: "2026-12-05",
};
const line = {
  id: "76000100-0000-4000-8000-000000000002",
  order_id: order.id,
  product_name_snapshot: "Bufanda de flores",
  is_active: true,
};
const anotherOrder = {
  ...order,
  id: "76000100-0000-4000-8000-000000000003",
  order_name: "Manta de estrellas",
  order_number: "PED-2026-00124",
  requested_delivery_date: "2026-12-06",
};
const anotherLine = {
  ...line,
  id: "76000100-0000-4000-8000-000000000004",
  order_id: anotherOrder.id,
  product_name_snapshot: anotherOrder.order_name,
};
let options = {};
let sessions = [];

function elapsed(session, now) {
  const paused = session.pauses.reduce((sum, p) =>
    sum + (Date.parse(p.resumed_at ?? now) - Date.parse(p.paused_at)), 0);
  return Math.floor((Date.parse(session.finished_at ?? now) - Date.parse(session.started_at) - paused) / 1000);
}

export const timerFixture = {
  reset(newState = {}) {
    options = newState;
    sessions = [];
  },
  rpc(url, body, actor, reply) {
    const now = new Date().toISOString();
    if (url.pathname.endsWith("/work_read")) {
      reply(200, {
        server_now: now,
        can_start: options.can_start ?? false,
        sessions: sessions.filter((s) =>
          body.target_order ? s.order_id === body.target_order : s.user_id === actor.id && s.status !== "finished"
        ).map((s) => ({ ...s, elapsed_seconds: elapsed(s, now) })),
      });
      return true;
    }
    if (!url.pathname.endsWith("/work_operate")) return false;
    const { target, operation, payload } = body;
    const session = sessions.find((s) => s.id === target);
    const open = sessions.filter((s) => s.user_id === actor.id && s.status !== "finished");
    const running = open.some((s) => s.status === "running");
    const duplicate = open.some((s) => s.order_id === payload.order_id);
    if (operation === "start" && options.can_start && !session && !running && !duplicate) {
      sessions.unshift({
        id: target,
        ...payload,
        worker_name: actor.full_name,
        user_id: actor.id,
        revision: 1,
        status: "running",
        started_at: now,
        finished_at: null,
        worked_seconds: null,
        pauses: [],
      });
    } else if (session && session.revision === body.expected_revision && session.user_id === actor.id &&
        !(operation === "resume" && running) &&
        (session.status === "running" ? ["pause", "finish"] : session.status === "paused" ? ["resume", "finish"] : []).includes(operation)) {
      session.revision++;
      session.status = { pause: "paused", resume: "running", finish: "finished" }[operation];
      if (operation === "pause") session.pauses.push({ paused_at: now, resumed_at: null });
      else if (session.pauses.at(-1)?.resumed_at === null) session.pauses.at(-1).resumed_at = now;
      if (operation === "finish") {
        session.finished_at = now;
        session.worked_seconds = elapsed(session, now);
      }
    } else {
      reply(409, { code: "PT409", message: "Recarga la sesión." });
      return true;
    }
    reply(200, target);
    return true;
  },
  table(table, req, url, actor, reply) {
    if (table === "work_session_rates_read" && actor.role === "admin") {
      reply(200, sessions.map((s) => ({ work_session_id: s.id, hourly_rate_applied: "3250.75" })));
    } else if (table === "work_sessions" && actor.role === "admin") {
      reply(200, sessions.filter((s) => s.status !== "finished"));
    } else if (options.standalone && table === "quotes_read") {
      const id = url.searchParams.get("id");
      const ids = id?.startsWith("in.(") ? id.slice(4,-1).split(",") : [];
      const rows = (options.multiple ? [order, anotherOrder] : [order]).filter((item) =>
        !id || id === "eq." + item.id || ids.includes(item.id));
      reply(200, req.headers.accept?.includes("vnd.pgrst.object") ? rows[0] : rows);
    } else if (options.standalone && table === "quote_items_read") {
      reply(200, (options.multiple ? [line, anotherLine] : [line]).filter((item) =>
        !url.searchParams.has("order_id") || url.searchParams.get("order_id") === "eq." + item.order_id));
    } else return false;
    return true;
  },
};
