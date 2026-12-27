// Simulación local de un ingreso para pruebas del formulario y su historial.
import { businessDate, cents, decimal } from "../../src/features/orders/domain.ts";

let income;
const events = [];

export const incomeFixture = {
  reset() {
    income = undefined;
    events.length = 0;
  },
  rpc(url, body, actor, reply) {
    const operation = url.pathname.split("/").at(-1);
    if (!["register_manual_income", "void_manual_income"].includes(operation)) return false;
    const now = new Date().toISOString();
    const { target, reason, payload } = body;
    if (operation === "register_manual_income") {
      const amount = cents(payload.amount);
      const date = payload.income_date || now;
      if (income?.id === target) {
        reply(409, { message: "El ingreso ya existe", code: "PT409" });
        return true;
      }
      if (amount <= 0n || payload.currency !== "CRC" || !Number.isFinite(Date.parse(date)) || Date.parse(date) > Date.now()) {
        reply(400, { message: "Ingreso inválido", code: "22023" });
        return true;
      }
      income = {
        ...payload, amount: decimal(amount), id: target, status: "valid", created_at: now,
        description: payload.description?.trim() || null,
        income_type: payload.income_type || null, payment_method: payload.payment_method || null,
        created_by: actor, income_date: date, is_historical: businessDate(new Date(date)) < businessDate(),
      };
    } else {
      if (!income || target !== income.id || !reason?.trim() || income.status !== "valid") {
        reply(409, { message: "Revisa el registro", code: "PT409" });
        return true;
      }
      Object.assign(income, { status: "voided", voided_at: now, voided_by: actor, void_reason: reason });
    }
    events.push({
      id: crypto.randomUUID(), created_at: now, user_id: actor, reason,
      action: income.status === "valid" ? "manual_income.created" : "manual_income.voided",
    });
    reply(200, target);
    return true;
  },
  table(table, req, res, url, reply) {
    if (!income) return false;
    const params = url.searchParams;
    if (table === "audit_log" && params.get("entity_id") === "eq." + income.id) {
      reply(200, events);
      return true;
    }
    if (table !== "manual_income_read") return false;
    const matches = ["id", "status", "income_type"].every(key => !params.has(key) || params.get(key) === "eq." + income[key]);
    const term = params.get("description")?.slice(7, -1).toLowerCase() ?? "";
    const row = matches && (!term || income.description?.toLowerCase().includes(term)) ? income : null;
    res.setHeader("content-range", row ? "0-0/1" : "*/0");
    reply(200, req.headers.accept?.includes("object") ? row : row ? [row] : []);
    return true;
  },
};
