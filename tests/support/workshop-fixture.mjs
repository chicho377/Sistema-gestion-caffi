// Only the local test server has access to this small collection.
const id = n => "41000000-0000-4000-8000-" + String(n).padStart(12, "0");
const effective_at = "2026-09-22T14:00:00.000Z";
const materials = [
  { id:id(1), name:"Algodón rosa", code:"HR01", unit:"gramos", min_stock:"30", category:"Hilo", is_active:true },
  { id:id(2), name:"Ojos de seguridad", code:"OJ02", unit:"pares", min_stock:"1", category:"Accesorios", is_active:true },
  { id:id(3), name:"Cinta", code:"CT03", unit:"metros", min_stock:"1", category:"Accesorios", is_active:false },
];
const tables = {
  materials,
  material_costs:[{material_id:id(1),amount:"19.1234",currency:"CRC"}],
  inventory_stock_read:materials.map((m,i)=>({...m,stock:["25.5000","8","0"][i],revision:"2",low_stock:i!==1})),
  inventory_valuations_read:[{material_id:id(1),value_crc:"982.12345678",average_unit_cost_crc:"38.51464536"}],
  inventory_operations_read:[{
    id:id(4), material_id:id(1), movement_type:"consumption", quantity:"4.5", order_id:id(5), order_item_id:id(6),
    attribution_revision:"0",returnable_quantity:"4.5",effective_at,created_at:effective_at,reason:null,
    stock_before:"30",stock_after:"25.5",material_sequence:"2",unit_snapshot:"gramos",request_id:null,
  }],
  inventory_operation_costs_read:[{movement_id:id(4),assigned_value_crc:"173.31590412",unit_cost_applied_crc:"38.51464536",rounding_delta_crc:"0"}],
  inventory_receipts:[{id:id(10),effective_at,source_reference:"Tienda de lanas",receipt_kind:"purchase",created_at:effective_at,revision:1}],
  inventory_receipt_expenses:[],
  inventory_receipt_items_read:[{id:id(13),receipt_id:id(10),material_id:id(1),material_name_snapshot:"Algodón rosa",
    material_code_snapshot:"HR01",quantity:"30",unit_snapshot:"gramos",amount_crc:"3000.00",unit_cost_crc:"100.00",currency:"CRC"}],
  inventory_movements:[{id:id(14),receipt_item_id:id(13)}],
  inventory_movement_costs_read:[{movement_id:id(14),value_before_crc:"0",value_after_crc:"3000.00",average_cost_before_crc:null,
    average_cost_after_crc:"100.00",rounding_delta_crc:"0"}],
  shipment_finances_read:[{expense_id:id(12)}],
  expenses_read:[
    {id:id(11),amount:"3000.00",description:"Compra de lanas",currency:"CRC",status:"valid",expense_date:"2026-09-22"},
    {id:id(12),amount:"1200.00",description:"Mensajería",currency:"CRC",status:"valid",expense_date:"2026-09-22"},
  ],
  quotes_read:[{id:id(5),order_number:"PED-2026-00005",order_name:"Conejito",client_name:"Rosa",client_snapshot:{name:"Rosa"},
    requested_delivery_date:"2026-09-30",production_status:"in_production",revision:1}],
  quote_items_read:[{id:id(6),order_id:id(5),product_name_snapshot:"Conejito",is_delivery:false,is_active:true,size_cm:"15"}],
  products:[
    {id:id(7),sku:"CO-1",name:"Conejito",category_id:id(8),base_price:"14000",is_active:true,customizable:true,estimated_minutes:40},
    {id:id(9),sku:"LL-1",name:"Llavero",category_id:null,base_price:"4000",is_active:true},
  ],
  product_categories:[{id:id(8),name:"Amigurumis",is_active:true}],
  product_materials:[], product_images:[],
};
export function resetWorkshop() {
  materials.splice(3);
  tables.inventory_stock_read.splice(3);
}

export function addMaterial(body) {
  const item = {id:id(20), name:body.material_name, code:body.material_code, unit:body.material_unit,
    category:body.material_category,min_stock:body.minimum,is_active:true};
  materials.push(item);
  tables.inventory_stock_read.push({...item,stock:"0",revision:"0",low_stock:true});
  return item.id;
}
export function workshopTable(table,req,res,url,reply) {
  if (!Object.hasOwn(tables,table) || req.method!=="GET") return false;
  const params=url.searchParams;
  const rows=tables[table].filter(row=>[...params].every(([key,value])=>{
    if(value.startsWith("eq."))return value==="eq."+row[key];
    if(value.startsWith("ilike."))return row[key]?.toLowerCase().includes(value.split("%")[1].toLowerCase());
    if(value.startsWith("in.("))return value.slice(4,-1).split(",").includes(row[key]);
    if(key==="or"){
      const term = value.split("%")[1].toLowerCase();
      return [row.name,row.sku,row.code].some(field=>field?.toLowerCase().includes(term));
    }
    return true;
  }));
  res.setHeader("content-range",rows.length ? "0-"+(rows.length-1)+"/"+rows.length : "*/0");
  reply(200,req.headers.accept?.includes("object") ? rows[0] ?? null : rows);
  return true;
}
