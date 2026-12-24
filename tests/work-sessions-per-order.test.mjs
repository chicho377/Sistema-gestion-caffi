import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const migration = "20261017000000_work_sessions_per_order.sql";
const conflict = { code: "PT409" };

test("D-27: alternar pedidos conserva tiempo y tarifa por sesión y protege el trabajo efectivo", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const read = file => readFile(file, "utf8");
  const one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const auth = async user => {
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  };
  const operate = (action, id, revision, payload = {}, request = randomUUID()) =>
    one("select public.work_operate($1,$2,$3,$4,$5) id", [request, action, id, revision, payload]);
  const open = async () => (await one("select public.work_read() result")).result.sessions;
  const session = id => one("select * from public.work_sessions where id=$1", [id]);
  const snapshot = () => one(`select
    (select jsonb_agg(to_jsonb(s) order by id) from public.work_sessions s) sessions,
    (select jsonb_agg(to_jsonb(p) order by id) from public.work_pauses p) pauses,
    (select jsonb_agg(to_jsonb(r) order by work_session_id) from public.work_session_rates r) rates,
    (select jsonb_agg(to_jsonb(q) order by id) from public.work_session_requests q) requests,
    (select jsonb_agg(to_jsonb(a) order by id) from public.audit_log a where entity_type='work_sessions') audit`);
  const reconstructed = await read("tests/sql/phase4c-reconstruction.sql");

  // Apply the upgrade to the previous schema WITH a paused session and another
  // worker's running session. All records live in this isolated PostgreSQL instance.
  await db.exec((await read("tests/phase3a.test.mjs")).match(/await db.exec\(`([\s\S]*?)`\);/)[1]);
  const files = (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort();
  for (const file of files.filter(f => f < migration)) await db.exec(await read("supabase/migrations/" + file));
  const admin = randomUUID(), member = randomUUID();
  await db.query("insert into auth.users(id,email) values($1,'admin@example.test'),($2,'worker@example.test')", [admin, member]);
  await db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await auth(admin);
  const client = await one("insert into public.clients(name) values('Prueba de cronómetros') returning id");
  const order = async name => {
    const id = randomUUID();
    await db.query("select public.save_quote($1,0,$2)", [id, {
      client_id: client.id, order_date: "2025-01-01", requested_delivery_date: "2025-02-01", discount_amount: "0",
      items: [{ id: randomUUID(), product_name_snapshot: name, quantity: "1", unit_price: "1", discount_amount: "0", is_active: true }],
    }]);
    await db.query("select public.confirm_order($1,1,$2)", [id, { confirmed_at: "2025-01-01T12:00:00Z", deposit_percentage: "0" }]);
    await db.query("select public.transition_order($1,2,$2)", [id, { state: "in_production" }]);
    return id;
  };
  const a = await order("Gorro"), b = await order("Bolso");
  const first = randomUUID(), second = randomUUID(), other = randomUUID();
  await db.exec("update public.settings set hourly_rate=1111.11");
  await operate("start", other, null, { order_id: a });
  await auth(member);
  await operate("start", first, null, { order_id: a, activity: "Borde" });
  await operate("pause", first, 1);
  const [frozen] = await open();
  await db.exec("reset role");
  const original = await snapshot();
  await db.exec(await read("supabase/migrations/" + migration));
  assert.deepEqual(await snapshot(), original);
  assert.equal((await one("select has_function_privilege('authenticated','private.work_segments(public.work_sessions)','EXECUTE') allowed")).allowed, false);
  // Prove the indexes themselves still reject conflicts outside of RPC guards.
  const duplicate = (user, orderId) => db.query(`insert into public.work_sessions
    (id, order_id, user_id, status, started_at, source, created_by, updated_by)
    values (gen_random_uuid(), $1, $2, 'running', clock_timestamp(), 'timer', $2, $2)`, [orderId, user]);
  await assert.rejects(duplicate(member, a), { code: "23505", constraint: "work_sessions_one_open_per_order" });
  await assert.rejects(duplicate(admin, b), { code: "23505", constraint: "work_sessions_one_running" });
  await auth(admin);
  await operate("finish", other, 1);
  await db.exec("update public.settings set hourly_rate=2222.22");
  await auth(member);
  await assert.rejects(operate("start", randomUUID(), null, { order_id: a }), conflict);
  const request = randomUUID();
  await operate("start", second, null, { order_id: b }, request);
  assert.equal((await operate("start", second, null, { order_id: b }, request)).id, second);
  await assert.rejects(operate("resume", first, 2), conflict);
  assert.deepEqual((await open()).find(s => s.id === first), frozen);
  await operate("pause", second, 1);
  assert.deepEqual((await open()).map(s => s.status), ["paused", "paused"]);
  await assert.rejects(operate("resume", first, 1), conflict);
  await operate("resume", first, 2);
  await assert.rejects(operate("resume", second, 2), conflict);
  assert.equal(Number((await one(reconstructed)).overlaps), 0);
  assert.equal((await db.query("select * from public.work_session_rates")).rows.length, 0);
  await assert.rejects(db.exec("update public.work_sessions set activity='Cambio directo'"), { code: "42501" });
  await auth(admin);
  for (const orderId of [a, b]) {
    await assert.rejects(db.query("select public.transition_order($1,3,$2)", [orderId, { state: "ready" }]), conflict);
  }
  await assert.rejects(operate("finish", second, 2), { code: "22023" });
  await operate("finish", second, 2, { reason: "Intervención administrativa" });
  assert.equal((await session(first)).status, "running");
  await auth(member);
  await operate("finish", first, 3);
  assert.deepEqual(await open(), []);
  await auth(admin);
  const completed = await snapshot();
  assert.equal(completed.rates.find(r => r.work_session_id === first).hourly_rate_applied, 1111.11);
  assert.equal(completed.rates.find(r => r.work_session_id === second).hourly_rate_applied, 2222.22);
  assert.equal(completed.sessions.find(s => s.id === first).activity, "Borde");
  assert.equal(completed.pauses.find(p => p.work_session_id === second).resumed_at,
    completed.sessions.find(s => s.id === second).finished_at);
  assert.ok(completed.audit.some(e => e.action === "work_session.admin_finished" && e.entity_id === second && e.reason));

  // A works [0,2) and [8,10). B works [2,3) and [7,8). Touching boundaries
  // are legal. A one-microsecond overlap must fail even if FLOOR yields zero.
  const at = seconds => "2025-01-02T12:00:" + seconds + "Z";
  const reason = "Reconstrucción con pausas";
  const history = (order_id, start, end, pauses = []) => ({
    order_id, user_id: member, started_at: at(start), finished_at: at(end), hourly_rate: "100", pauses, reason,
  });
  const pause = (from, to) => ({ paused_at: at(from), resumed_at: at(to) });
  const ha = randomUUID(), hb = randomUUID();
  await operate("historical", ha, null, history(a, "00", "10", [pause("02", "08")]));
  await operate("historical", hb, null, history(b, "02", "08", [pause("03", "07")]));
  assert.equal(Number((await session(ha)).worked_seconds), 4);
  assert.equal(Number((await session(hb)).worked_seconds), 2);
  const before = await snapshot();
  await assert.rejects(operate("historical", randomUUID(), null, history(b, "01.999999", "02")), conflict);
  await assert.rejects(operate("correct", ha, 1, { pauses: [], reason }), conflict);
  await assert.rejects(operate("correct", hb, 1, { finished_at: at("08.000001"), reason }), conflict);
  assert.deepEqual(await snapshot(), before);
  await operate("correct", hb, 1, { pauses: [], reason });
  assert.equal(Number((await session(hb)).worked_seconds), 6);
  const summary = await one(reconstructed);
  assert.equal(Number(summary.open_sessions), 0);
  assert.equal(Number(summary.mismatches), 0);
  assert.equal(Number(summary.overlaps), 0);
  assert.equal(Number(summary.missing_rates), 0);
});
