import { LiveFilters } from "@/components/live-filters";
import { CollapsibleRow } from "@/components/collapsible-row";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Plus, ArrowRight, PackageOpen, Package } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { catalogs, isCatalog, uuid, type Row } from "@/features/catalog/schema";
import { columns, allOptions } from "@/features/catalog/data";
import { quantity, stockLabel } from "@/features/inventory/presentation";
import styles from "./workshop.module.css";
import { exchangeRate } from "@/features/catalog/exchange";
export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ catalog: string }>;
  searchParams: Promise<{ q?: string; state?: string; page?: string; category?: string }>;
}) {
  const { catalog } = await params;
  if (!isCatalog(catalog)) notFound();
  const actor = await requireProfile();
  const config = catalogs[catalog];
  const p = await searchParams;
  const q = (typeof p.q === "string" ? p.q : "")
    .slice(0, 120)
    .replace(/[%_,()\\"]/g, "")
    .trim();
  const page = Math.max(
    1,
    Math.min(100000, Number.parseInt(p.page ?? "1") || 1),
  );
  const state = ["active", "inactive"].includes(p.state ?? "")
    ? p.state
    : "all";
  const client = await createClient();
  const category = catalog === "productos" && typeof p.category === "string" && uuid.test(p.category) ? p.category : "";
  const filtered = !!(q || category || state !== "all" || page > 1);
  const related = {
    materiales: ["/inventario", "Ver inventario"],
    categorias: ["/productos", "Ver productos"],
    productos: ["/categorias", "Categorías"],
    clientes: null,
  }[catalog];
  let query = client
    .from(config.table)
    .select(columns(catalog), { count: "exact" });
  if (q)
    query =
      catalog === "productos"
        ? query.or("name.ilike.%" + q + "%,sku.ilike.%" + q + "%")
        : catalog === "materiales"
          ? query.or("name.ilike.%" + q + "%,code.ilike.%" + q + "%")
          : catalog === "clientes" ? query.or(`name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`) : query.ilike("name", "%" + q + "%");
  if (state !== "all") query = query.eq("is_active", state === "active");
  if (category) query = query.eq("category_id", category);
  const [{ data, error, count }, categories] = await Promise.all([
    query.order("name").order("id").range((page - 1) * 25, page * 25 - 1),
    catalog === "productos" ? allOptions("product_categories") : [],
  ]);
  if (error)
    throw new Error("No se pudo cargar el catálogo. Intenta nuevamente.");
  const rows = (data ?? []) as unknown as Row[];
  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  const photos = new Map<string, string>();
  const stock = new Map<string, { stock: string; low_stock: boolean }>();
  const ids = rows.map(r => String(r.id));
  if (ids.length && catalog === "productos") {
    const images = await client.from("product_images").select("product_id,id")
      .eq("is_active", true).eq("is_main", true).in("product_id", ids);
    for (const picture of images.data ?? []) photos.set(picture.product_id, picture.id);
  }
  if (ids.length && catalog === "materiales") {
    const balances = await client.from("inventory_stock_read").select("id,stock,low_stock").in("id", ids);
    for (const balance of balances.data ?? []) stock.set(balance.id, balance);
  }
  const costs: Record<string, { amount: number; currency: string }> = {};
  let rate = null;
  if (catalog === "materiales" && actor.role === "admin") {
    if (rows.length) {
      const { data: costData, error: costError } = await client
        .from("material_costs")
        .select("material_id,amount,currency")
        .in(
          "material_id",
          rows.map((r) => r.id),
        );
      if (costError) throw new Error("No se pudieron cargar los costos.");
      for (const c of costData ?? []) costs[c.material_id] = c;
    }
    if (Object.values(costs).some(c => c.currency === "USD")) rate = await exchangeRate();
  }
  const link = (n: number) =>
    "?" + new URLSearchParams({ q, state: state ?? "all", page: String(n), ...(category && {category}) });
  const money = (n: unknown, currency = "CRC") =>
    new Intl.NumberFormat("es-CR", {
      style: "currency",
      currency,
      maximumFractionDigits: 4,
    }).format(Number(n));
  return (
    <>
      <div className={related ? styles.heading : "page-heading"}>
        <div>
          {related ? <Link className={styles.related} href={related[0]}>{related[1]} <ArrowRight size={16}/></Link> :
            <span className="eyebrow">TU TALLER</span>}
          <h1>{config.title}</h1>
        </div>
        <Link className="button primary" href={"/" + catalog + "/nuevo"}>
          <Plus size={18} />
          Crear {config.singular.toLowerCase()}
        </Link>
      </div>
      {(!related || rows.length > 0 || filtered) && <LiveFilters className={related ? styles.filters : "catalog-search panel"}>
        <label>
          Buscar
          <input type="search" name="q" maxLength={120}
            placeholder={
              catalog === "productos"
                ? "Nombre o SKU"
                : catalog === "materiales"
                  ? "Nombre o código"
                  : catalog === "clientes" ? "Nombre, teléfono o correo" : "Nombre"
            }
            defaultValue={q}
          />
        </label>
        <label>
          Estado
          <select name="state" defaultValue={state}>
            <option value="all">Todos</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>
        </label>
        {catalog === "productos" && categories.length > 0 && <label>Categoría
          <select name="category" defaultValue={category}>
            <option value="">Todas</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>}
      </LiveFilters>}
      {rows.length === 0 ? (
        <section className="panel empty-catalog">
          <PackageOpen size={36} />
          <h2>
            {filtered
              ? "Sin coincidencias"
              : "Tu catálogo empieza aquí"}
          </h2>
          <p className="muted">
            {filtered ? "Prueba con otro nombre o quita los filtros." : {
              materiales: "Crea una ficha para cada hilo o accesorio. En Inventario podrás ver y registrar las cantidades.",
              productos: "Guarda una pieza con su precio y su foto para elegirla al cotizar.",
              categorias: "Agrupa tus productos para encontrarlos rápido, por ejemplo, amigurumis o llaveros.",
              clientes: "Crea el primer registro cuando lo necesites.",
            }[catalog]}
          </p>
          {filtered ? <Link className="button secondary" href={"/" + catalog}>Quitar filtros</Link> :
          !related && <Link className="button secondary" href={"/" + catalog + "/nuevo"}>
            Crear {config.singular.toLowerCase()}
          </Link>}
        </section>
      ) : (
        <div className={"catalog-table-wrap " + (related ? styles.list : "")}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>{{materiales:"Existencias", productos:"Categoría y precio", categorias:"Descripción", clientes:"Detalle"}[catalog]}</th>
                {catalog === "materiales" && actor.role === "admin" && (
                  <th className="numeric">Costo unitario</th>
                )}
                <th>Estado</th>
                <th>
                  <span className="sr-only">Acción</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const status = (
                  <span className="status-pill" data-inactive={!row.is_active}>
                    {row.is_active ? "Activo" : "Inactivo"}
                  </span>
                );
                const contact = String(row.phone ?? row.email ?? "Sin contacto");
                const id = String(row.id);
                const photo = photos.get(id);
                const thumb = catalog === "productos" && (photo
                  ? <Image className={styles.thumb} src={`/api/catalog-image/${photo}?size=thumb`} width={46} height={46} alt="" unoptimized/>
                  : <span className={styles.thumb}><Package size={22} aria-hidden/></span>);
                const categoryName = categoryNames.get(String(row.category_id)) ?? "Sin categoría";
                const balance = stock.get(id);
                const available = balance ? quantity(balance.stock) + " " + row.unit : "Existencias no disponibles";
                const minimum = catalog === "materiales" ? "Mín. " + quantity(String(row.min_stock)) + " " + row.unit : "";
                const low = balance?.low_stock && <span className={styles.level} data-low>{stockLabel(balance.stock,true)}</span>;
                return (
                  <CollapsibleRow
                    key={String(row.id)}
                    label={`Detalles de ${row.name}`}
                    title={String(row.name)}
                    thumbnail={thumb}
                    badge={status}
                    subtitle={
                      catalog === "clientes" ? contact
                      : catalog === "materiales" ? <>{row.code} · {row.category}<br/><strong>{available}</strong> · {minimum} {low}</>
                      : catalog === "productos" ? <>{row.sku} · {categoryName}<br/><strong>{money(row.base_price)}</strong></>
                      : undefined
                    }
                  >
                    <td data-label="Nombre" data-summary>
                      {related ? <div className={styles.item}>{thumb}<div>
                        <Link className={styles.name} href={`/${catalog}/${id}`}>{row.name}</Link>
                        {catalog === "materiales" && <small>{row.code} · {row.category}</small>}
                        {catalog === "productos" && <small>{row.sku}</small>}
                      </div></div> : <strong>{String(row.name)}</strong>}
                    </td>
                    <td data-label="Detalle" data-summary={catalog === "categorias" ? undefined : true}>
                      {catalog === "clientes" ? (
                        contact
                      ) : catalog === "categorias" ? (
                        String(row.description ?? "Sin descripción")
                      ) : catalog === "materiales" ? (
                        <>
                          <strong>{available}</strong>
                          <small>{minimum}</small>
                          {low}
                        </>
                      ) : (
                        <>
                          {categoryName}
                          <br />
                          {money(row.base_price)}
                        </>
                      )}
                    </td>
                    {catalog === "materiales" && actor.role === "admin" && (
                      <td data-label="Costo unitario">
                        {costs[String(row.id)] ? (
                          <>
                            {money(
                              costs[String(row.id)].amount,
                              costs[String(row.id)].currency,
                            )}
                            {costs[String(row.id)].currency === "USD" && (
                              <small>
                                {rate
                                  ? "Equivalente: " +
                                    money(
                                      costs[String(row.id)].amount *
                                        Number(rate.sell_rate),
                                    )
                                  : "Conversión pendiente de tasa"}
                              </small>
                            )}
                          </>
                        ) : (
                          "Pendiente"
                        )}
                      </td>
                    )}
                    <td data-label="Estado" data-summary>{status}</td>
                    <td>
                      {catalog==="clientes" && row.is_active && <Link className="text-link" href={`/pedidos/nuevo?client=${row.id}`}>Nuevo pedido</Link>}
                      <div className={related ? styles.rowActions : "contents"}>
                      {catalog==="materiales" && <Link className={styles.related} href={`/inventario/${id}`}>Existencias</Link>}
                      {catalog==="categorias" && <Link className={styles.related} href={`/productos?category=${id}`}>Ver productos</Link>}
                      <Link
                        className="button secondary"
                        href={"/" + catalog + "/" + row.id}
                      >
                        Ver / editar <ArrowRight size={16} />
                      </Link>
                      </div>
                    </td>
                  </CollapsibleRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rate && (
        <p className="muted rate-caption">
          Conversión de referencia: venta ₡{rate.sell_rate} por USD · dato{" "}
          {rate.rate_date} · {rate.source}.{" "}
          {rate.cached ? "Última tasa guardada." : "Consulta actualizada."}
        </p>
      )}
      {(!related || page > 1 || (count ?? 0)>25) && <nav className="catalog-pagination" aria-label="Paginación">
        {page > 1 && (
          <Link className="button secondary" href={link(page - 1)}>
            Anterior
          </Link>
        )}
        <span>
          Página {page} · {count ?? 0} registros
        </span>
        {page * 25 < (count ?? 0) && (
          <Link className="button secondary" href={link(page + 1)}>
            Siguiente
          </Link>
        )}
      </nav>}
    </>
  );
}
