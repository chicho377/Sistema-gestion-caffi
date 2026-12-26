"use server";

import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/features/catalog/schema";
import type { Expense } from "@/features/expenses/domain";

export type ExpenseOption = Pick<Expense, "id" | "description" | "amount" | "currency" | "expense_date" | "status"> & {
  usedForShipping: boolean;
};

export async function receiptExpenses(search: string, page: number) {
  await requireAdmin();
  const client = await createClient();
  const term = String(search).slice(0,120).trim();
  const offset = Number.isSafeInteger(page) && page > 0 && page < 100000 ? page*10 : 0;
  let query = client.from("expenses_read").select("id,description,amount,currency,expense_date,status")
    .order("expense_date",{ascending:false}).order("id").range(offset,offset+10);
  if (uuid.test(term)) query = query.eq("id",term);
  else if (term) query = query.ilike("description",`%${term.replace(/[%_*\\]/g,"")}%`);
  const {data,error} = await query;
  if (error) throw Error("No se pudieron consultar los gastos.");
  const rows = data.slice(0,10);
  if (!rows.length) return {options:[],more:false};
  const shipping = await client.from("shipment_finances_read").select("expense_id").in("expense_id",rows.map(e=>e.id));
  if (shipping.error) throw Error("No se pudieron comprobar los vínculos de los gastos.");
  const used = new Set(shipping.data.map(s=>s.expense_id));
  const options: ExpenseOption[] = rows.map(row=>({...row,usedForShipping:used.has(row.id)}));
  return {options, more:data.length > 10};
}
