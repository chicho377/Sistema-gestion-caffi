// Integration exercise for the dedicated DEV project. Never touches production
// or changes accounts. Only test orders from this run are closed.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {devHarness} from "./support/real-session.mjs";
import {businessDate} from "../src/features/orders/domain.ts";

const h = await devHarness();
const stamp = "D27-DEV-" + randomUUID().slice(0,8);
const orders = [], own = [], today = businessDate();
let admin, worker, temporaryRate = false;
const ok = async promise => {
  const {error, data} = await promise;
  if (error) throw Error("Operación de prueba rechazada " + error.code);
  return data;
};
const read = async () => (await ok(worker.rpc("work_read"))).sessions;
const args = (operation,target,expected_revision,payload={}) =>
  ({request_id:randomUUID(),operation,target,expected_revision,payload});
const control = async (operation,id) => {
  const current = (await read()).find(s=>s.id===id);
  if (current) await ok(worker.rpc("work_operate",args(operation,id,current.revision)));
};
const pause = () => new Promise(resolve=>setTimeout(resolve,1200));
try {
  admin = (await h.login(process.env.SIGCA_TEST_ADMIN_EMAIL)).client;
  worker = (await h.login(process.env.SIGCA_TEST_MEMBER_EMAIL)).client;
  const second = (await h.login(process.env.SIGCA_TEST_MEMBER_EMAIL)).client;
  assert.equal((await read()).length,0);
  const row = await ok(admin.from("settings").select("hourly_rate").single());
  if (row.hourly_rate === null) {
    await ok(admin.from("settings").update({hourly_rate:"600"}).eq("singleton",true)
      .is("hourly_rate",null).select("singleton").single());
    temporaryRate = true;
  }
  const client = await ok(admin.from("clients").insert({name:stamp}).select("id").single());
  for (const measure of ["5","15"]) {
    const id = randomUUID(), item = randomUUID(), fee = randomUUID();
    const shipped = measure === "15";
    const payload = {client_id:client.id, order_date:today, requested_delivery_date:today,
      order_name:stamp+" "+measure, quoted_delivery_type:shipped ? "shipping":"pickup",
      delivery_item_id:shipped ? fee:null, discount_amount:"0",
      items:[{id:item,product_name_snapshot:"Amigurumi",size_cm:measure,
        quantity:"1",unit_price:shipped?"5000":"2000",discount_amount:"0",is_active:true}]};
    if (shipped) payload.items.push({id:fee,product_name_snapshot:"Entrega",quantity:"1",
      unit_price:"1250",discount_amount:"0",is_active:true});
    await ok(worker.rpc("save_daily_order",{operation:"save_quote",target:id,expected_revision:0,payload}));
    orders.push(id);
    const q = await ok(worker.from("quotes_read").select("total,order_name,quoted_delivery_type").eq("id",id).single());
    assert.equal(q.order_name,payload.order_name);
    assert.equal(q.quoted_delivery_type,payload.quoted_delivery_type);
    assert.equal(q.total,shipped?"6250.00":"2000.00");
    const line = await ok(worker.from("quote_items_read").select("size_cm,is_delivery").eq("id",item).single());
    assert.equal(line.size_cm,measure);assert.equal(line.is_delivery,false);
    await ok(admin.rpc("confirm_order",{target:id,expected_revision:1,payload:{deposit_percentage:"0"}}));
    await ok(admin.rpc("transition_order",{target:id,expected_revision:2,payload:{state:"in_production"}}));
    const sid = randomUUID();
    await ok(worker.rpc("work_operate",args("start",sid,null,{order_id:id,order_item_id:item})));
    own.push(sid);
    await pause();
    await control("pause",sid);
    console.log("OK",measure,"cm, importe y pausa de su pedido");
  }
  const paused=await read();
  assert.equal(paused.length,2);
  assert.ok(paused.every(s=>s.status==="paused" && s.elapsed_seconds>0 && s.order_id===orders[own.indexOf(s.id)]));
  assert.ok(!JSON.stringify(paused).includes("hourly_rate"));
  const timeA=paused.find(s=>s.id===own[0]).elapsed_seconds;
  await pause();
  assert.equal((await read()).find(s=>s.id===own[0]).elapsed_seconds,timeA);
  const race=await Promise.all(paused.map((s,i)=>(i ? worker:second).rpc("work_operate",args("resume",s.id,s.revision))));
  assert.equal(race.filter(r=>!r.error).length,1);
  assert.equal(race.filter(r=>r.error?.code==="PT409").length,1);
  const now = await read();
  assert.equal(now.filter(s=>s.status==="running").length,1);
  await control("pause",now.find(s=>s.status==="running").id);
  await control("resume",own[0]);
  await pause();
  await control("pause",own[0]);
  assert.ok((await read()).find(s=>s.id===own[0]).elapsed_seconds>timeA);
  console.log("OK pausa independiente, reanudación, concurrencia, permisos");
} finally {
  try {
    for(const id of own) await control("finish",id);
    for(const id of orders) {
      const q=await ok(admin.from("orders").select("production_status,revision").eq("id",id).single());
      const params={target:id,expected_revision:q.revision};
      if(q.production_status==="quote") await ok(admin.rpc("cancel_quote",{...params,reason:stamp}));
      else await ok(admin.rpc("transition_order",{...params,payload:{state:"cancelled",reason:stamp}}));
    }
  } finally {
    try {
      if(temporaryRate) await ok(admin.from("settings").update({hourly_rate:null}).eq("singleton",true)
        .eq("hourly_rate","600").select("singleton").single());
    } finally { await h.close(); }
  }
}
console.log("PASS · DEV, sesiones finalizadas y pedidos de prueba cancelados");
