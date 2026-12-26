import Link from "next/link";
import { ArrowLeft, PackagePlus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InventoryForm } from "@/components/inventory-form";
import type { InventoryMaterial } from "@/features/inventory/domain";
import styles from "@/components/inventory-form.module.css";

export default async function NewInventory({ searchParams }: {
  searchParams: Promise<{material?: string}>;
}) {
  await requireAdmin();
  const {material} = await searchParams;
  const client = await createClient();
  const materials: InventoryMaterial[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await client.from("inventory_stock_read")
      .select("id,code,name,unit,stock,min_stock,revision,low_stock,is_active").eq("is_active",true)
      .order("name").order("id").range(from,from+499);
    if (error) return <p role="alert" className="message error">No se pudieron cargar los materiales. Recarga antes de registrar.</p>;
    materials.push(...data);
    if (data.length < 500) break;
  }
  const selected = materials.find(item => item.id === material);
  return <div className={styles.page}>
    <header>
      <Link className={styles.back} href="/inventario"><ArrowLeft size={17} aria-hidden/>Inventario</Link>
      <h1>Registrar entrada</h1>
    </header>
    {materials.length > 0 ? <>
      {material && !selected && <p role="alert" className="message">Este material no está disponible. Elige otro material activo.</p>}
      <InventoryForm id={crypto.randomUUID()} materials={materials} initialMaterial={selected}/>
    </> : <section className="panel empty-catalog">
      <PackagePlus size={30} aria-hidden/>
      <h2>Primero agrega un material</h2>
      <p>Necesitas un material activo para registrar cuánto tienes o cuánto compraste.</p>
      <Link className="button primary" href="/materiales/nuevo">Crear material</Link>
      <Link className="text-link" href="/materiales">Revisar el catálogo</Link>
    </section>}
  </div>;
}
