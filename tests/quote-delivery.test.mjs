import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const denied = { code: "42501" };
const conflict = { code: "PT409" };
const invalid = error => ["22023", "23514", "23503", "42501", "PT409"].includes(error.code);

test("D-27: cotización, línea comercial de entrega, anticipo y modificaciones", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const read = file => readFile(file, "utf8");
  await db.exec((await read("tests/phase3a.test.mjs")).match(/await db.exec\(`([\s\S]*?)`\);/)[1]);
  for (const file of (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort()) {
    await db.exec(await read("supabase/migrations/" + file));
  }
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const admin = randomUUID(), member = randomUUID(), disabled = randomUUID();
  await db.query("insert into auth.users(id,email) values ($1,'admin@example.test'),($2,'member@example.test'),($3,'disabled@example.test')",
    [admin, member, disabled]);
  await db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await db.query("update public.profiles set status='inactive' where id=$1", [disabled]);
  const as = async user => {
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  };
  await as(admin);
  const client = await one("insert into public.clients(name) values('Prueba de entrega') returning id");
  const { today } = await one("select (now() at time zone 'America/Costa_Rica')::date::text today");
  const orderId = randomUUID();
  const item = {
    id: randomUUID(), product_name_snapshot: "Gorro", quantity: "2",
    unit_price: "1000.25", discount_amount: "100.50", is_active: true,
  };
  const delivery = {
    id: randomUUID(), product_name_snapshot: "Entrega", quantity: "1",
    unit_price: "300.01", discount_amount: "0", is_active: true,
  };
  const base = { client_id: client.id, order_date: today, requested_delivery_date: today, discount_amount: "100" };
  const quote = {
    ...base, items: [item, delivery], order_name: "Gorros de invierno",
    quoted_delivery_type: "shipping", delivery_item_id: delivery.id,
  };
  const save = (id, revision, value, operation = "save_quote") =>
    one("select public.save_daily_order($1,$2,$3,$4) id", [id, revision, value, operation]);
  const row = (id = orderId) => one("select * from public.quotes_read where id=$1", [id]);
  const lines = async () => (await db.query("select * from public.quote_items_read where order_id=$1 order by id", [orderId])).rows;
  const confirm = (id, revision) => db.query("select public.confirm_order($1,$2,$3)", [id, revision, { deposit_percentage: "50" }]);

  await db.exec("set role anon");
  await assert.rejects(save(orderId, 0, quote), denied);
  await as(disabled);
  await assert.rejects(save(orderId, 0, quote), denied);
  await as(member);
  await assert.rejects(db.exec("update public.orders set order_name='Directo'"), denied);
  await assert.rejects(save(orderId, 0, quote, "confirm_order"), invalid);
  for (const change of [
    { order_name: "x".repeat(121) },
    { quoted_delivery_type: undefined }, { quoted_delivery_type: "otro" },
    { quoted_delivery_type: "pickup" }, { delivery_item_id: randomUUID() },
    { items: [item, delivery, delivery] },
  ]) {
    await assert.rejects(save(orderId, 0, { ...quote, ...change }), invalid, JSON.stringify(change));
  }
  for (const change of [
    { quantity: "2" }, { discount_amount: "0.01" }, { unit_price: "0" },
    { product_name_snapshot: "Gorro" }, { product_id: randomUUID() },
  ]) {
    await assert.rejects(save(orderId, 0, { ...quote, items: [item, { ...delivery, ...change }] }), invalid, JSON.stringify(change));
  }
  assert.equal(await row(), undefined);
  for (const size_cm of ["0", "-5", "5cm", "NaN", "Infinity", "0.0"]) {
    await assert.rejects(save(orderId, 0, { ...quote, items:[{...item,size_cm},delivery] }),invalid);
  }
  await assert.rejects(save(orderId,0,{ ...quote, items:[item,{...delivery,size_cm:"12"}] }),invalid);
  await save(orderId, 0, {...quote,items:[{...item,size_cm:"5"},delivery]});
  const created = await row();
  assert.equal(created.revision, 1);
  assert.equal(created.order_name, quote.order_name);
  assert.equal(created.quoted_delivery_type, "shipping");
  assert.equal(created.delivery_item_id, delivery.id);
  assert.equal(created.subtotal, "2200.01");
  assert.equal(created.total, "2100.01");
  const initialLines = await lines();
  assert.equal(initialLines.length, 2);
  assert.equal(initialLines.find(i => i.id === item.id).size_cm,"5");
  assert.equal(initialLines.find(i => i.id === delivery.id).is_delivery,true);
  assert.equal(initialLines.find(i => i.id === delivery.id).line_total, "300.01");
  await assert.rejects(save(orderId, 0, quote), conflict);
  await assert.rejects(confirm(orderId, 1), denied);

  // A product already saved on an order cannot be reclassified as its delivery.
  // A line from a different order cannot be reused either.
  const another = randomUUID(), product = { ...item, id: randomUUID() };
  const pickup = { ...base, items: [product], quoted_delivery_type: "pickup" };
  await save(another, 0, pickup);
  assert.equal((await row(another)).order_name, null);
  assert.equal((await row(another)).delivery_item_id, null);
  assert.equal((await row(another)).total, "1800.00");
  for (const id of [product.id, delivery.id]) {
    const disguised = { ...delivery, id };
    await assert.rejects(save(another, 1, {
      ...pickup, quoted_delivery_type: "shipping", delivery_item_id: id,
      items: id === product.id ? [disguised] : [product, disguised],
    }), invalid);
  }
  const replacement = { ...delivery, id: randomUUID() };
  await assert.rejects(save(orderId, 1, {
    ...quote, delivery_item_id: replacement.id, items: [item, delivery, replacement],
  }), invalid);
  await assert.rejects(db.query("select public.save_quote($1,1,$2)", [
    orderId, { ...base, items: [item, { ...delivery, quantity: "2" }] },
  ]), invalid);
  assert.deepEqual(await row(), created);
  assert.deepEqual(await lines(), initialLines);

  const removed = { ...quote, order_name: "Gorros", quoted_delivery_type: "pickup", items: [item, { ...delivery, is_active: false }] };
  await save(orderId, 1, removed);
  assert.equal((await row()).total, "1800.00");
  assert.equal((await row()).delivery_item_id, delivery.id);
  assert.equal((await lines()).find(i => i.id === delivery.id).is_active, false);
  const edited = { ...removed, quoted_delivery_type: "personal_delivery", items: [{...item,size_cm:"15.5"}, { ...delivery, unit_price: "400.01" }] };
  await save(orderId, 2, edited);
  assert.equal((await row()).total, "2200.01");
  assert.equal((await row()).order_name, "Gorros");
  assert.equal((await lines()).length, 2);
  await as(disabled);
  assert.equal(await row(), undefined);
  await as(admin);
  await confirm(orderId, 3);
  const confirmed = await row();
  assert.equal(confirmed.production_status, "confirmed");
  assert.equal((await lines()).find(i=>i.id===item.id).size_cm,"15.5");
  assert.equal(confirmed.deposit_required_amount, "1100.01");
  assert.equal(confirmed.revision, 4);
  assert.equal((await one("select count(*)::int n from public.shipments where order_id=$1", [orderId])).n, 0);
  assert.equal((await one("select count(*)::int n from public.payments where order_id=$1", [orderId])).n, 0);
  await assert.rejects(save(orderId, 4, { ...edited, quoted_delivery_type: "shipping" }, "amend_order"), invalid);
  await assert.rejects(db.query("select public.amend_order($1,4,$2)", [
    orderId, { ...base, items: [item, { ...delivery, quantity: "2" }] },
  ]), invalid);
  assert.deepEqual(await row(), confirmed);
  const amendment = { ...edited, items: [item, { ...delivery, unit_price: "500" }], reason: "Cambio de importe acordado" };
  await save(orderId, 4, amendment, "amend_order");
  const amended = await row();
  assert.equal(amended.total, "2300.00");
  assert.equal(amended.deposit_required_amount, confirmed.deposit_required_amount);
  assert.equal(amended.revision, 5);
  assert.equal(amended.order_number, confirmed.order_number);
  assert.equal(amended.delivery_item_id, delivery.id);
  assert.equal(amended.quoted_delivery_type, "personal_delivery");
  await assert.rejects(save(orderId, 4, amendment, "amend_order"), conflict);
  const changes = await db.query("select metadata from public.audit_log where entity_type='orders' and entity_id=$1 and user_id=$2", [orderId, member]);
  assert.ok(changes.rows.some(({ metadata }) =>
    metadata.before?.quoted_delivery_type === "shipping" &&
    metadata.after.quoted_delivery_type === "pickup" &&
    metadata.after.delivery_item_id === delivery.id &&
    metadata.after.order_name === "Gorros"
  ));
  await db.query("select public.register_payment($1,5,$2)", [orderId, { amount: "2000", payment_method: "cash" }]);
  const paid = await row();
  await assert.rejects(save(orderId, 6, { ...amendment, items: removed.items }, "amend_order"), conflict);
  assert.deepEqual(await row(), paid);
  assert.equal((await lines()).find(i => i.id === delivery.id).is_active, true);
  assert.equal((await one("select balance from public.order_payment_summary where order_id=$1", [orderId])).balance, "300.00");
  const onlyDelivery = randomUUID(), lone = { ...delivery, id: randomUUID() };
  await save(onlyDelivery, 0, { ...quote, delivery_item_id: lone.id, items: [lone], discount_amount: "0" });
  await assert.rejects(confirm(onlyDelivery, 1), invalid);
  assert.equal((await row(onlyDelivery)).production_status, "quote");
});
