// Un único pedido por prueba. Los identificadores y datos provienen de los formularios.
import { businessDate, cents, decimal, totals } from "../../src/features/orders/domain.ts";

const tables = new Set([
  "quotes_read", "quote_items_read", "order_files", "order_payment_summary", "payments_read",
  "shipments", "orders", "order_items", "expense_categories", "expenses_read",
]);

export function dailyFixture(clients) {
  let order;
  let lines = [];
  const payments = [];

  function summary() {
    const paid = payments.reduce((sum, payment) => sum + cents(payment.amount), 0n);
    const balance = cents(order.total) - paid;
    return {
      order_id: order.id, total: order.total, paid: decimal(paid), balance: decimal(balance),
      financial_status: balance === 0n ? "paid" : paid ? "partially_paid" : "no_deposit",
      deposit_required_amount: order.deposit_required_amount,
      operational_deposit_required: order.deposit_required_amount,
      deposit_covered: paid >= cents(order.deposit_required_amount ?? "0"),
    };
  }

  return {
    rpc(url, body, reply) {
      const rpc = url.pathname.split("/").at(-1);
      const op = rpc === "save_daily_order" ? body.operation : rpc;
      if (op === "order_history") {
        reply(200, []);
        return true;
      }
      if (op === "order_deposit_default") {
        reply(200, "50");
        return true;
      }
      if (!["save_quote", "confirm_order", "register_payment", "transition_order"].includes(op)) return false;
      const { target, expected_revision, payload } = body;
      const now = new Date().toISOString();
      const reject = () => {
        reply(409, { code: "PT409", message: "La operación no corresponde al estado del pedido." });
        return true;
      };
      if (expected_revision !== (order?.revision ?? 0) || (order && order.id !== target)) return reject();
      if (op === "save_quote") {
        const { items, ...fields } = payload;
        const client = clients.find((row) => row.id === fields.client_id);
        if (!client || order) return reject();
        const { subtotal, total } = totals(items, fields.discount_amount);
        order = {
          ...fields, id: target, created_at: now, client_snapshot: { name: client.name },
          subtotal, total, revision: 0, order_number: null, production_status: "quote",
          confirmed_at: null, deposit_required_amount: null,
        };
        lines = items.map((line) => ({ ...line, order_id: target }));
      } else if (!order) return reject();
      else if (op === "confirm_order") {
        if (order.production_status !== "quote" || !lines.some((line) => line.is_active)) return reject();
        order.production_status = "confirmed";
        order.confirmed_at = now;
        order.order_number = `PED-${businessDate().slice(0, 4)}-00001`;
        order.deposit_percentage_applied = "50";
        order.deposit_required_amount = decimal((cents(order.total) + 1n) / 2n);
      } else if (op === "register_payment") {
        const amount = cents(payload.amount);
        if (!order.confirmed_at || amount <= 0n || amount > cents(summary().balance)) return reject();
        payments.push({ ...payload, id: crypto.randomUUID(), order_id: target, payment_date: now, status: "valid" });
      } else {
        if (order.production_status !== "confirmed" || payload.state !== "in_production" || !summary().deposit_covered) return reject();
        order.production_status = payload.state;
      }
      order.revision++;
      reply(200, target);
      return true;
    },
    table(table, req, res, url, reply) {
      if (!tables.has(table)) return false;
      const params = url.searchParams;
      const id = params.get(["quotes_read", "orders"].includes(table) ? "id" : "order_id");
      const state = params.get("production_status");
      const before = params.get("requested_delivery_date");
      let rows = [];
      if (table === "expense_categories") {
        rows = [{ id: "76000100-0000-4000-8000-000000000003", name: "Materiales", description: null, is_active: true, revision: 1 }];
      } else if (order && (!id || id === "eq." + order.id || id === "in.(" + order.id + ")")) {
        if (table === "quotes_read") {
          const matching = !state || state === "eq." + order.production_status ||
            (state.startsWith("in.(") && state.slice(4, -1).split(",").includes(order.production_status));
          const term = params.get("or")?.split("order_name.ilike.%")[1]?.split("%,")[0]?.toLowerCase() ?? "";
          const named = [order.order_name,order.client_snapshot.name,order.order_number].some(n=>n?.toLowerCase().includes(term));
          if (matching && named && (!before || order.requested_delivery_date < before.slice(3)) &&
              (!params.has("confirmed_at") || order.confirmed_at)) {
            rows = [{ ...order, client_name: order.client_snapshot.name }];
          }
        } else if (table === "quote_items_read") rows = lines;
        else if (table === "orders") rows = [{ id: order.id, client_name: order.client_snapshot.name, order_number: order.order_number, order_date: order.order_date }];
        else if (table === "order_items") rows = lines.map(({ id, product_name_snapshot }) => ({ id, product_name_snapshot }));
        else if (table === "order_payment_summary") rows = [summary()];
        else if (table === "payments_read") rows = payments;
      }
      res.setHeader("content-range", rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0");
      reply(200, req.headers.accept?.includes("vnd.pgrst.object") ? rows[0] ?? null : rows);
      return true;
    },
  };
}
