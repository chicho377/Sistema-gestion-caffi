import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("D-28 · reinicio controlado, reversión ante fallos y archivos separados", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const read = file => readFile(file, "utf8");
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  await db.exec((await read("tests/phase3a.test.mjs")).match(/await db.exec\(`([\s\S]*?)`\);/)[1]);
  for (const file of (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort())
    await db.exec(await read("supabase/migrations/" + file));
  const admin = randomUUID(), member = randomUUID(), inactive = randomUUID();
  await db.query("insert into auth.users(id,email) values ($1,'admin@example.test'),($2,'member@example.test'),($3,'off@example.test')",[admin,member,inactive]);
  await db.query("update public.profiles set role='admin', status=case when id=$2 then 'inactive' else status end where id in ($1,$2)",[admin,inactive]);
  const rpc = async (op, revision = null, actor = admin, ids = []) =>
    (await one("select public.commercial_maintenance($1,$2,$3,$4) result", [actor,op,revision,ids])).result;
  const snapshot = async () => one(`select
    (select jsonb_agg(to_jsonb(u) order by id) from auth.users u) users,
    (select jsonb_agg(to_jsonb(p) order by id) from public.profiles p) profiles,
    (select jsonb_agg(to_jsonb(s)) from public.settings s) settings,
    (select jsonb_agg(id order by id) from public.audit_log where entity_type in ('settings','profiles','exchange_rates')) events,
    (select jsonb_agg(tgname order by tgname) from pg_trigger where not tgisinternal and tgenabled='O') guards`);
  const denied = {code:"42501"};
  for (const role of ["anon","authenticated"]) {
    await db.exec("set role "+role);
    await assert.rejects(rpc("preview"),denied);
    await assert.rejects(rpc("reset","abc"),denied);
    await assert.rejects(db.exec("select * from private.cleanup_files"),denied);
  }
  await db.exec("set role service_role");
  for(const actor of [member,inactive,null]) await assert.rejects(rpc("reset","abc",actor),denied);
  await assert.rejects(db.exec("select private.commercial_maintenance(null,'preview',null,'{}')"),denied);
  await db.exec("reset role");
  const mat=randomUUID(), order=randomUUID(), line=randomUUID(), fee=randomUUID();
  await db.query("insert into public.materials(id,code,name,category,unit,min_stock) values ($1,'INV-1','Prueba','Hilo','gramos',2)",[mat]);
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
  const client=await one("insert into public.clients(name) values('Prueba') returning id");
  const quote={ client_id:client.id,order_date:"2026-01-01",requested_delivery_date:"2026-02-01",discount_amount:"0",
    order_name:"Prueba",quoted_delivery_type:"shipping",delivery_item_id:fee,
    items:[{id:line,product_name_snapshot:"Pieza",quantity:"1",unit_price:"10",discount_amount:"0",is_active:true},
           {id:fee,product_name_snapshot:"Entrega",quantity:"1",unit_price:"1",discount_amount:"0",is_active:true}]};
  await db.query("select public.save_daily_order($1,0,$2,'save_quote')",[order,quote]);
  await db.query("select public.confirm_order($1,1,$2)",[order,{confirmed_at:"2026-01-01T12:00:00Z",deposit_percentage:"0"}]);
  await db.query("select public.register_payment($1,2,$2)",[order,{amount:"1",payment_method:"cash"}]);
  await db.query("select public.work_operate($1,'historical',$2,null,$3)",[randomUUID(),randomUUID(),{order_id:order,order_item_id:line,user_id:admin,started_at:"2026-01-03T12:00:00Z",finished_at:"2026-01-03T14:00:00Z",hourly_rate:"600",reason:"Ensayo",pauses:[]}]);
  await db.query("select public.register_inventory_receipt($1,$2,$3)",[randomUUID(),{kind:"purchase",source_reference:"Ensayo",lines:[{material_id:mat,unit:"gramos",quantity:"3",amount:"10",currency:"CRC"}]},{[mat]:"0"}]);
  await db.query("select public.register_manual_income($1,$2)",[randomUUID(),{amount:"10"}]);
  const category=randomUUID();
  await db.query("select public.save_expense_category($1,0,$2)",[category,{name:"Prueba",is_active:true}]);
  await db.query("select public.register_expense($1,$2)",[randomUUID(),{amount:"5",currency:"CRC",category_id:category,description:"Ensayo"}]);
  await db.exec("reset role");
  const path="orders/"+order+"/"+randomUUID()+".webp";
  await db.query("insert into storage.objects(bucket_id,name) values('catalog-images','branding/logo.webp'),('order-references',$1)",[path]);
  const protectedData=await snapshot();
  await db.exec("set role service_role");
  const first=await rpc("preview");
  assert.equal(first.counts.files,1);
  assert.equal(first.counts.payments,1);
  assert.equal(first.counts.work_sessions,1);
  await db.exec("reset role; update public.clients set name='Cambio' ; set role service_role");
  await assert.rejects(rpc("reset",first.revision),{code:"PT409"});
  const {revision,counts}=await rpc("preview");
  await db.exec("begin; reset role; alter table public.audit_log add constraint reject_cleanup check(action <> 'maintenance.commercial_reset'); set role service_role");
  await assert.rejects(rpc("reset",revision),{code:"23514"});
  await db.exec("rollback");
  assert.deepEqual((await rpc("preview")).counts,counts);
  await db.exec("reset role");
  assert.deepEqual(await snapshot(),protectedData);
  await db.exec("set role service_role");
  const result=await rpc("reset",(await rpc("preview")).revision);
  assert.deepEqual(result,{done:true,pending:1});
  await assert.rejects(rpc("reset",revision),{code:"PT409"});
  const files=await rpc("files");
  assert.equal(files.length,1);
  assert.equal(files[0].path,path);
  const ack=()=>rpc("files",null,admin,[files[0].id]);
  assert.deepEqual(await ack(),files);
  await db.exec("reset role");
  await db.query("delete from storage.objects where name=$1",[path]); // Simula respuesta de Storage local.
  assert.deepEqual(await ack(),[]);
  assert.equal((await one("select name from storage.objects")).name,"branding/logo.webp");
  assert.deepEqual(await snapshot(),protectedData);
  const final=await rpc("preview");
  for(const [k,n] of Object.entries(final.counts)) assert.equal(n,0,k);
  assert.equal((await one("select count(*)::int n from public.expense_categories")).n,8);
  assert.equal((await one("select user_id from public.audit_log where action='maintenance.commercial_reset'")).user_id,admin);
  await assert.rejects(rpc("reset",revision),{code:"PT409"});
  await db.exec("set role authenticated");
  await assert.rejects(db.exec("delete from public.manual_income"),denied);
});
