// Servidor HTTP SOLO de pruebas. No es Supabase real ni se importa desde src.
import http from "node:http";
import { timerFixture } from "./timer-fixture.mjs";
import { addMaterial, resetWorkshop, workshopTable } from "./workshop-fixture.mjs";
import { dailyFixture } from "./daily-fixture.mjs";
import { incomeFixture } from "./income-fixture.mjs";
const identities = {
  admin: {
    id: "00000000-0000-4000-8000-000000000001",
    role: "admin",
    status: "active",
    full_name: "Administradora de prueba",
  },
  member: {
    id: "00000000-0000-4000-8000-000000000002",
    role: "collaborator",
    status: "active",
    full_name: "Colaboradora de prueba",
  },
  inactive: {
    id: "00000000-0000-4000-8000-000000000003",
    role: "collaborator",
    status: "inactive",
    full_name: "Cuenta inactiva",
  },
};
const token = (key) =>
  `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: identities[key].id, exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated" })).toString("base64url")}.fixture-${key}`;
const user = (key) => ({
  id: identities[key].id,
  email: `${key}@example.test`,
  aud: "authenticated",
  role: "authenticated",
  app_metadata: { provider: "email" },
  user_metadata: { full_name: identities[key].full_name },
  created_at: "2026-01-01T00:00:00Z",
});
const session = (key) => ({
  access_token: token(key),
  refresh_token: `refresh-${key}`,
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: "bearer",
  user: user(key),
});
let revoked = new Set();
let catalogFailure = false;
let catalogDelay = 0;
let workshop = false;
let expensePreview = null;
let dashboardShipments = {};
let cleanupRevision = 1;
let cleanupRuns = 0;
const dailyClients = [];
let daily = null;
const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "http://localhost:3000");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "authorization,apikey,content-type,x-client-info,x-supabase-api-version",
  );
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const url = new URL(req.url, "http://localhost:54329");
  const key = Object.keys(identities).find((k) =>
    req.headers.authorization?.endsWith(`fixture-${k}`),
  );
  const reply = (status, data) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (url.pathname === "/health") return reply(200, { ok: true });
  if (url.pathname === "/test/timer-state") {
    timerFixture.reset(body);
    return reply(200, {});
  }
  if (url.pathname === "/test/daily-state") {
    daily = dailyFixture(dailyClients);
    timerFixture.reset({ can_start: body.can_start === true });
    return reply(200, {});
  }
  if (url.pathname === "/test/reset") {
    cleanupRevision = 1;
    cleanupRuns = 0;
    workshop = false;
    resetWorkshop();
    daily = null;
    timerFixture.reset();
    revoked = new Set();
    catalogFailure = false;
    catalogDelay = 0;
    expensePreview = null;
    dashboardShipments = {};
    dailyClients.length = 0;
    incomeFixture.reset();
    return reply(200, {});
  }
  if (url.pathname === "/test/daily-client") {
    dailyClients.push(body);
    return reply(200, {});
  }
  if (url.pathname === "/test/dashboard-state") {
    dashboardShipments = body.shipments ?? {};
    return reply(200, {});
  }
  if (url.pathname === "/test/workshop") {
    workshop = true;
    return reply(200, {});
  }
  if (url.pathname === "/test/catalog-state") {
    catalogFailure = body.fail === true;
    catalogDelay = Math.min(3000, Math.max(0, Number(body.delay) || 0));
    return reply(200, {});
  }
  if (url.pathname === "/test/expense-preview") {
    expensePreview = body.expense ?? null;
    return reply(200, {});
  }
  if (url.pathname === "/test/revoke") {
    revoked.add(body.key);
    return reply(200, {});
  }
  if (url.pathname === "/auth/v1/token") {
    const k = String(body.email || "").split("@")[0];
    if (!identities[k] || body.password !== "Test-password-123!")
      return reply(400, {
        code: "invalid_credentials",
        msg: "Invalid credentials",
      });
    return reply(200, session(k));
  }
  if (url.pathname === "/auth/v1/user") {
    if (!key || revoked.has(key)) return reply(401, { msg: "Expired token" });
    return reply(200, user(key));
  }
  if (url.pathname === "/auth/v1/verify") {
    if (body.token_hash !== "valid-test-token")
      return reply(403, { msg: "Expired token" });
    return reply(200, session("member"));
  }
  if (url.pathname === "/auth/v1/recover") return reply(200, {});
  if (url.pathname === "/auth/v1/logout") {
    return reply(204, null);
  }
  if (url.pathname === "/auth/v1/invite") {
    if (req.headers.authorization !== "Bearer test-server-key")
      return reply(403, {});
    return reply(200, user("member"));
  }
  if (url.pathname === "/rest/v1/profiles") {
    if (!key || revoked.has(key) || identities[key].status !== "active")
      return reply(200, req.headers.accept?.includes("object") ? null : []);
    let rows = Object.entries(identities)
      .filter(([k]) => key === "admin" || k === key)
      .map(([k, p]) => ({
        ...p,
        email: `${k}@example.test`,
        created_at: "2026-01-01T00:00:00Z",
        last_access_at: null,
      }));
    const filter = url.searchParams.get("id");
    if (filter) {
      const ids = filter.startsWith("in.(") ? filter.slice(4, -1).split(",") : [filter.slice(3)];
      rows = rows.filter((p) => ids.includes(p.id));
    }
    if (req.method === "PATCH")
      return reply(key === "admin" ? 200 : 403, key === "admin" ? rows : []);
    return reply(
      200,
      req.headers.accept?.includes("object") ? rows[0] || null : rows,
    );
  }
  if (url.pathname === "/test/cleanup") {
    if (req.method === "POST") cleanupRevision++;
    return reply(200, { cleanupRuns });
  }
  if (url.pathname === "/rest/v1/rpc/commercial_maintenance") {
    if (req.headers.authorization !== "Bearer test-server-key" || body.actor !== identities.admin.id)
      return reply(403, {});
    const revision = String(cleanupRevision);
    if (body.operation === "preview") return reply(200, {
      counts: { clients: cleanupRuns ? 0 : 3, orders: cleanupRuns ? 0 : 2 },
      revision, pending: 0,
    });
    if (body.operation !== "reset" || body.expected !== revision)
      return reply(409, { code: "PT409" });
    cleanupRuns++;
    cleanupRevision++;
    return reply(200, { done: true, pending: 0 });
  }
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    if (!key || revoked.has(key) || identities[key].status !== "active")
      return reply(403, { message: "Forbidden" });
    if (workshop && url.pathname.endsWith("/save_material")) return reply(200,addMaterial(body));
    if (timerFixture.rpc(url, body, identities[key], reply)) return;
    if (daily?.rpc(url, body, reply)) return;
    if (key === "admin" && incomeFixture.rpc(url, body, identities.admin.id, reply)) return;
    if (url.pathname.endsWith("report_query")) {
      return reply(200,{kind:body.kind,from:body.first_day,to:body.last_day,summary:{},rows:[],count:0,page:body.page_no,page_size:25});
    }
    if (url.pathname.endsWith("report_charts")) return reply(200,{monthly:[],categories:[],products:[]});
    if (url.pathname.endsWith("dashboard_query")) {
      const empty={rows:[],count:0,summary:{registros:0},page:1,page_size:8};
      return reply(200,{current_orders:{...empty,kind:'operation'},low_stock:{...empty,kind:'inventory'},hours:{segundos_periodo:'0',segundos_provisionales:'0'},shipments:{...empty,kind:'shipments'},shipment_current_states:dashboardShipments,alerts:{atrasados:0,proximos:0},...(key==='admin'?{sales:{importe_crc:'0',registros:0},active_sales:{importe_crc:'0',cantidad:0},cash:{payments_crc:'0',manual_income_crc:'0',expenses_crc:'0',movimiento_neto_crc:'0'},profit:{},provisional_profit:{},saldo_actual_crc:'0'}:{})});
    }
    if (url.pathname.endsWith("record_invitation") && key !== "admin")
      return reply(403, { message: "Forbidden" });
    return reply(200, null);
  }
  if (url.pathname.startsWith("/rest/v1/")) {
    if (!key || revoked.has(key)) return reply(403, { message: "Forbidden" });
    const table = url.pathname.split("/").at(-1);
    if (workshop && identities[key].status === "active" && workshopTable(table,req,res,url,reply)) return;
    if (timerFixture.table(table, req, url, identities[key], reply)) return;
    if (daily && identities[key].status === "active" && daily.table(table, req, res, url, reply)) return;
    if (key === "admin" && !catalogFailure && !catalogDelay && incomeFixture.table(table, req, res, url, reply)) return;
    if (expensePreview) {
      if (table === "expenses_read") {
        const detail = url.searchParams.get("id") === "eq." + expensePreview.id;
        const available = key === "admin" || expensePreview.created_by === identities[key].id;
        if (url.searchParams.has("id")) return reply(200, detail && available ? expensePreview : null);
        return reply(200, available ? [expensePreview] : []);
      }
      if (table === "expense_categories") {
        const category = { id: expensePreview.category_id, name: "Materiales", description: null, is_active: true, revision: 1 };
        return reply(200, req.headers.accept?.includes("vnd.pgrst.object") ? category : [category]);
      }
      if (table === "expense_files") return reply(200, []);
    }
    if (table === "settings")
      return reply(
        200,
        key === "admin"
          ? {
              id: "10000000-0000-4000-8000-000000000001",
              business_name: "caffi crochet",
              phone: "83639663",
              email: "test@example.test",
              currency: "CRC",
              deposit_percentage: 50,
              hourly_rate: null,
              order_number_format: "PED-AAAA-00001",
              logo_path: null,
            }
          : null,
      );
    if (table === "clients" && key && !revoked.has(key) && identities[key].status === "active") {
      if (req.method === "POST") {
        const row = { ...body, id: crypto.randomUUID(), is_active: true };
        dailyClients.push(row);
        return reply(201, { id: row.id });
      }
      if (dailyClients.length && !catalogFailure && !catalogDelay) {
        const filter = url.searchParams.get("id");
        const state = url.searchParams.get("is_active");
        const term = url.searchParams.get("or")?.split("name.ilike.%")[1]?.split("%,")[0]?.toLowerCase() ?? "";
        const rows = dailyClients.filter(c=>(!filter || filter === "eq."+c.id)
          && (!state || state === "eq."+c.is_active) && c.name.toLowerCase().includes(term));
        res.setHeader("content-range",rows.length ? "0-"+(rows.length-1)+"/"+rows.length : "*/0");
        return reply(200, req.headers.accept?.includes("object") ? rows[0] ?? null : rows);
      }
    }
    if (table === "exchange_rates")
      return reply(
        200,
        key === "admin"
          ? {
              rate_date: "2026-09-22",
              sell_rate: 450,
              source: "BCCR via tipodecambio.paginasweb.cr",
              fetched_at: new Date().toISOString(),
            }
          : null,
      );
    if (
      [
        "quotes_read",
        "manual_income_read",
        "expenses_read",
        "expense_categories",
        "quote_products_read",
        "clients",
        "products",
        "materials",
        "product_categories",
        "material_costs",
        "inventory_stock_read",
        "inventory_operations_read",
        "quote_items_read",
        "inventory_balances",
        "inventory_receipts",
      ].includes(table)
    ) {
      if (catalogDelay) await new Promise((resolve) => setTimeout(resolve, catalogDelay));
      if (catalogFailure) return reply(503, { message: "Simulated catalog outage" });
      res.setHeader("content-range", "0-0/0");
      return reply(200, []);
    }
  }
  return reply(404, { message: "Unknown fixture route" });
});
server.listen(54329, "127.0.0.1", () =>
  process.stdout.write("Auth fixture ready on 54329\n"),
);
