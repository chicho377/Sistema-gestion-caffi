import "server-only";
import { createClient } from "@/lib/supabase/server";
import { catalogs, type Catalog } from "./schema";
export function columns(kind: Catalog) {
  return [
    "id",
    ...catalogs[kind].fields.map((f) => f.name),
    "is_active",
    "created_at",
    "updated_at",
  ].join(",");
}
export type CatalogOption = { id: string; name: string; code?: string; unit?: string };

export async function allOptions(table: "product_categories" | "materials") {
  const client = await createClient();
  const rows: CatalogOption[] = [];
  for (let start = 0; ; start += 1000) {
    const query = table === "materials"
      ? client.from(table).select("id,name,is_active,code,unit")
      : client.from(table).select("id,name,is_active");
    const { data, error } = await query
      .order("name")
      .order("id")
      .range(start, start + 999);
    if (error) throw new Error("No se pudieron cargar las opciones.");
    rows.push(
      ...(data ?? []).map((r) => ({
        id: r.id,
        name: r.name + (r.is_active ? "" : " (inactivo)"),
        ...("unit" in r && "code" in r ? {unit: String(r.unit), code: String(r.code)} : {}),
      })),
    );
    if (!data || data.length < 1000) break;
  }
  return rows;
}
