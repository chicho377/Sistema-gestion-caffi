import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { DailyOrders, dailyColumns, type DailyOrder } from "@/components/daily-orders";
import { ArrowLeft, ArrowRight, Boxes, Images, Plus, PackagePlus } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { FoldCard } from "@/components/fold-card";
import styles from "./detail.module.css";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { catalogs, isCatalog, uuid, type Row } from "@/features/catalog/schema";
import { columns, allOptions } from "@/features/catalog/data";
import { quantity } from "@/features/inventory/presentation";
import {
  CatalogForm,
  CatalogEditor,
  StatusButton,
  DuplicateForm,
  RelationForm,
  ImageUpload,
  ImageControls,
} from "@/components/catalog-forms";
export default async function CatalogDetail({
  params,
}: {
  params: Promise<{ catalog: string; id: string }>;
}) {
  const { catalog, id } = await params;
  if (!isCatalog(catalog) || (id !== "nuevo" && !uuid.test(id))) notFound();
  const actor = await requireProfile();
  const client = await createClient();
  let row: Row | undefined;
  if (id !== "nuevo") {
    const { data, error } = await client
      .from(catalogs[catalog].table)
      .select(columns(catalog))
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error("No se pudo cargar el registro.");
    if (!data) notFound();
    row = data as unknown as Row;
    if (catalog === "materiales") {
      const { data: balance, error: balanceError } = await client.from("inventory_stock_read").select("stock,low_stock,revision").eq("id", id).single();
      if (balanceError || !balance) throw new Error("No se pudieron consultar las existencias.");
      row.inventory_unit_locked = Number(balance.revision) > 0;
      row.stock = balance.stock;
      row.low_stock = balance.low_stock;
    }
    if (catalog === "materiales" && actor.role === "admin") {
      const { data: cost, error: costError } = await client
        .from("material_costs")
        .select("amount,currency")
        .eq("material_id", id)
        .maybeSingle();
      if (costError) throw new Error("No se pudo cargar el costo.");
      if (cost) row = { ...row, ...cost };
    }
  }
  const [categories, materials] = await Promise.all([
    catalog === "productos"
      ? allOptions("product_categories")
      : Promise.resolve([]),
    catalog === "productos" && row
      ? allOptions("materials")
      : Promise.resolve([]),
  ]);
  let relations: Row[] = [];
  let images: Row[] = [];
  if (catalog === "productos" && row) {
    const [result, photos] = await Promise.all([
      client
        .from("product_materials")
        .select("id,material_id,estimated_quantity,notes,is_active")
        .eq("product_id", id)
        .order("created_at"),
      client
        .from("product_images")
        .select("id,caption,is_main,is_active")
        .eq("product_id", id)
        .eq("is_active", true)
        .order("is_main", { ascending: false })
        .order("created_at"),
    ]);
    if (result.error || photos.error)
      throw new Error("No se pudieron cargar los materiales o fotografías.");
    relations = result.data ?? [];
    images = photos.data ?? [];
  }
  const admin = actor.role === "admin";
  const back = <Link className="back-link" href={"/" + catalog}>
    <ArrowLeft size={18}/> Volver a {catalogs[catalog].title.toLowerCase()}
  </Link>;
  if (catalog === "clientes") {
    const recent = row ? await client.from("quotes_read")
      .select(dailyColumns).eq("client_id", id).order("created_at", {ascending:false}).limit(3) : null;
    return <>
      {back}
      <div className="page-heading">
        <div>
          <span className="eyebrow">{row ? "DETALLE" : "NUEVO REGISTRO"}</span>
          <h1>{row ? String(row.name) : "Crear cliente"}</h1>
          {row && <span className="status-pill">{row.is_active ? "Activo" : "Inactivo"}</span>}
        </div>
        {row?.is_active ? <Link href={`/pedidos/nuevo?client=${id}`} className="button primary">
          <Plus size={18}/>Nuevo pedido
        </Link> : row && <StatusButton kind={catalog} id={id} active={false}/>}
      </div>
      <div className="catalog-detail">
        <section className="panel">
          <h2>Información general</h2>
          <CatalogForm key={id} kind={catalog} row={row} admin={admin}/>
        </section>
        <aside className="form-stack">
          {row && <section className="panel">
            <h2>Historial de pedidos</h2>
            {recent?.error ? <p role="alert">No se pudieron cargar los pedidos.</p> :
              recent?.data?.length ? <DailyOrders rows={recent.data as DailyOrder[]}/> :
              <p className="muted">Este cliente aún no tiene pedidos.</p>}
            <Link className="text-link" href={`/pedidos?client=${id}`}>Ver todos sus pedidos</Link>
            {!!row.is_active && <details><summary>Gestionar cliente</summary>
              <StatusButton kind={catalog} id={id} active/>
            </details>}
          </section>}
        </aside>
      </div>
    </>;
  }

  const singular = catalogs[catalog].singular.toLowerCase();
  if (!row) return <>
    {back}
    <h1>Crear {singular}</h1>
    <section className={"panel " + styles.new}>
      <CatalogForm key={catalog} kind={catalog} admin={admin} categories={categories}/>
    </section>
  </>;

  const active = Boolean(row.is_active);
  const category = categories.find(item => item.id === row.category_id);
  return <>
    {back}
    <div className={styles.heading}>
      <div>
        <span className="eyebrow">
          {catalog === "categorias" ? "Categoría de productos" : catalog === "productos" ? "SKU " + row.sku : row.code}
          {!active && (catalog === "categorias" ? " · Inactiva" : " · Inactivo")}
        </span>
        <h1>{row.name}</h1>
      </div>
      <CatalogEditor key={id} kind={catalog} row={row} admin={admin} categories={categories}/>
    </div>

    {catalog === "categorias" && <section className={"panel " + styles.stack}>
      <p>{row.description || "Agrupa tus productos en esta categoría desde la ficha de cada pieza."}</p>
      <Link className="button secondary" href={"/productos?category=" + id}>
        Ver productos de esta categoría <ArrowRight size={18}/>
      </Link>
    </section>}

    {catalog === "materiales" && <section className={"panel " + styles.stack}>
      <h2>Existencias · {row.category}</h2>
      <dl className={styles.facts}>
        <div><dt>Disponible</dt><dd>{quantity(String(row.stock))} {row.unit}</dd></div>
        <div><dt>Mínimo</dt><dd>{quantity(String(row.min_stock))} {row.unit}</dd></div>
      </dl>
      {!!row.low_stock && <p className="message">{row.inventory_unit_locked
        ? "Está en el mínimo o por debajo de él."
        : "Todavía no hay entradas de este material."}</p>}
      {admin && <p className={styles.hint}>Costo de referencia por {row.unit} · {row.amount == null
        ? "Pendiente"
        : row.currency + " " + quantity(String(row.amount))}</p>}
      <div className={styles.actions}>
        {admin && active && <Link className="button primary" href={"/inventario/nueva?material=" + id}>
          <PackagePlus size={18}/>Agregar existencias
        </Link>}
        <Link className="button secondary" href={"/inventario/" + id}>Ver movimientos <ArrowRight size={18}/></Link>
      </div>
    </section>}

    {catalog === "productos" && <div className={styles.product}>
      <section className={"panel " + styles.stack}>
        <dl className={styles.facts}>
          <div><dt>Precio base</dt><dd>{new Intl.NumberFormat("es-CR", {style:"currency",currency:"CRC"}).format(Number(row.base_price))}</dd></div>
          <div><dt>Tiempo por pieza</dt><dd>{row.estimated_minutes == null ? "Sin estimar" : row.estimated_minutes + " min"}</dd></div>
        </dl>
        <p className={styles.hint}>{category?.name ?? "Sin categoría"} · {row.is_customizable ? "Personalizable" : "Sin personalización"}</p>
        {row.description && <p>{row.description}</p>}
        {row.customization_notes && <p>Personalización · {row.customization_notes}</p>}
        <DuplicateForm id={id}/>
      </section>
      <div className={styles.stack}>
        <FoldCard expanded title={<><Images size={18}/> Fotografías ({images.length})</>}>
          <div className={styles.stack}>
            {images.length === 0 && <p className={styles.hint}>Todavía no hay fotografías. Añade una y tócala para elegirla como principal.</p>}
            {images.length > 0 && <div className={styles.gallery}>
              {images.map((img, index) => {
                const src = "/api/catalog-image/" + img.id;
                const alt = String(img.caption || row.name || "Fotografía del producto");
                return <ActionDialog key={String(img.id)} title={"Ver fotografía " + (index + 1)}
                  className={styles.photo} trigger={<>
                    <Image unoptimized src={src + "?size=thumb"} alt={alt} width={240} height={180}/>
                    <span>{img.is_main ? "Principal" : "Referencia"}</span>
                  </>}>
                  <div className={styles.stack}>
                    <Image unoptimized className={styles.preview} src={src} alt={alt} width={480} height={360}/>
                    {img.caption && <p>{img.caption}</p>}
                    <ImageControls id={String(img.id)} main={Boolean(img.is_main)}/>
                  </div>
                </ActionDialog>;
              })}
            </div>}
            <ImageUpload productId={id}/>
          </div>
        </FoldCard>
        <FoldCard expanded title={<><Boxes size={18}/> Materiales estimados</>}>
          <div className={styles.stack}>
            <p className={styles.hint}>Cantidades por pieza. Esta lista no descuenta existencias.</p>
            {relations.map(relation =>
              <RelationForm key={String(relation.id)} productId={id} materials={materials} row={relation} admin={admin}/>
            )}
            <RelationForm productId={id} materials={materials} admin={admin}/>
          </div>
        </FoldCard>
      </div>
    </div>}

    <details className={styles.optional}>
      <summary>Gestionar {singular}</summary>
      <p className={styles.hint}>Cambiar el estado conserva la ficha y su historial.</p>
      <StatusButton kind={catalog} id={id} active={active}/>
    </details>
  </>;
}
