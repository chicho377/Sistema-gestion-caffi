"use client";
import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Swal from "sweetalert2";
import { Save, Power, Copy, Upload, Star, RefreshCw, LoaderCircle, Plus, Pencil, LockKeyhole, ImagePlus } from "lucide-react";
import type { CatalogOption } from "@/features/catalog/data";
import { quantity } from "@/features/inventory/presentation";
import { ActionDialog } from "@/components/action-dialog";
import styles from "@/features/catalog/detail.module.css";
import {
  catalogs,
  costFields,
  settingsFields,
  type Catalog,
  type Field,
  type Row,
} from "@/features/catalog/schema";
import {
  saveCatalog,
  changeActive,
  saveSettings,
  duplicateProduct,
  saveRelation,
  refreshExchange,
  type Result,
} from "@/features/catalog/actions";
import { uploadImage, imageAction } from "@/features/catalog/images";
const subscribeHydration = () => () => {};
function useHydrated() {
  return useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
}
const examples: Partial<Record<Catalog, Record<string, string>>> = {
  categorias: {name:"Ej. Amigurumis", description:"¿Qué productos agrupa?"},
  materiales: {
    name:"Ej. Hilo de algodón rosa", code:"Ej. HIL-ROSA", category:"Ej. Hilos",
    unit:"Ej. g, m o unidad", min_stock:"Ej. 50", amount:"Ej. 12,50",
  },
  productos: {
    name:"Ej. Conejito de 15 cm", sku:"Ej. CON-15", base_price:"Ej. 12000",
    description:"Tamaño, acabado y detalles de la pieza", estimated_minutes:"Ej. 90",
    customization_notes:"Ej. Se puede elegir el color del lazo",
  },
};

function Fields({ fields, value = {}, kind }: { fields: Field[]; value?: Row; kind?: Catalog }) {
  const ready = useHydrated();
  const fieldGroup = useId();
  return (
    <>
      {fields.map((f) => (
        <label
          className={f.type === "checkbox" ? "check-field" : ""}
          key={f.name}
        >
          {f.type !== "checkbox" && (
            <span id={fieldGroup + "-" + f.name}>
              {f.label}
              {f.required ? " *" : ""}
            </span>
          )}
          {f.type === "textarea" ? (
            <textarea
              placeholder={kind ? examples[kind]?.[f.name] : undefined}
              disabled={!ready}
              name={f.name}
              aria-labelledby={fieldGroup + "-" + f.name}
              maxLength={f.max}
              defaultValue={String(value[f.name] ?? "")}
              rows={3}
            />
          ) : f.type === "select" ? (
            <select
              disabled={!ready}
              name={f.name}
              aria-label={f.label}
              aria-labelledby={fieldGroup + "-" + f.name}
              required={f.required}
              defaultValue={String(
                value[f.name] ?? (f.name === "currency" ? "CRC" : ""),
              )}
            >
              {f.name !== "currency" && <option value="">Seleccionar</option>}
              {f.options?.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : f.type === "checkbox" ? (
            <>
              <input
                disabled={!ready}
                name={f.name}
                type="checkbox"
                defaultChecked={Boolean(value[f.name])}
              />
              <span>{f.label}</span>
            </>
          ) : (
            <input
              disabled={!ready}
              name={f.name}
              placeholder={kind ? examples[kind]?.[f.name] : undefined}
              id={f.name === "hourly_rate" ? "valor-hora" : undefined}
              type={f.name === "phone" ? "tel" : f.type ?? "text"}
              readOnly={f.name === "unit" && value.inventory_unit_locked === true}
              aria-labelledby={fieldGroup + "-" + f.name}
              defaultValue={String(value[f.name] ?? "")}
              maxLength={f.max}
              required={f.required}
              min={f.min}
              step={
                f.type === "number"
                  ? f.name === "estimated_minutes"
                    ? "1"
                    : "any"
                  : undefined
              }
              inputMode={f.name === "estimated_minutes" ? "numeric" : f.type === "number" ? "decimal" : undefined}
            />
          )}
          {f.name === "hourly_rate" && <small>Necesario para iniciar el cronómetro. Cambiarlo no altera las horas ya registradas.</small>}
          {f.name === "unit" && value.inventory_unit_locked === true &&
            <small><LockKeyhole size={14} aria-hidden/> Ya hay movimientos con esta unidad. Se conserva para el historial.</small>}
        </label>
      ))}
    </>
  );
}
function useSave() {
  const ready = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  async function run(
    action: () => Promise<Result>,
    next?: (r: Result) => void,
  ) {
    setPending(true);
    setError("");
    try {
      const result = await action();
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success("Cambios guardados");
      next?.(result);
      router.refresh();
    } catch {
      setError(
        "No se pudo completar la operación. Revisa tu conexión e intenta nuevamente.",
      );
    } finally {
      setPending(false);
    }
  }
  return { pending: pending || !ready, error, run };
}
function Feedback({ error, pending, label = "Guardar" }: { error: string; pending: boolean; label?: string }) {
  return (
    <>
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary" disabled={pending}>
        {pending ? <LoaderCircle size={18} className="spinner" aria-hidden="true" /> : <Save size={18} />}
        {pending ? "Guardando…" : label}
      </button>
    </>
  );
}
function CatalogChoice({ kind, options, initial, admin }: {
  kind: "categorias" | "materiales";
  options: CatalogOption[];
  initial: string;
  admin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(initial);
  const [created, setCreated] = useState<CatalogOption[]>([]);
  const material = kind === "materiales";
  const title = material ? "Crear material" : "Crear categoría";
  const id = useId();
  // Keep a new option selectable while the server refreshes the catalog.
  const choices = [...created.filter(item => !options.some(option => option.id === item.id)), ...options];
  return <div data-unsaved={created.length > 0}>
    <div className={styles.choice}>
      <label htmlFor={id}>{material ? "Material *" : "Categoría"}</label>
      <ActionDialog title={title} trigger={<><Plus size={16} aria-hidden/>{title}</>}
        className={styles.inline} open={open} onOpenChange={setOpen}>
        <CatalogForm kind={kind} admin={admin} onSaved={item => {
          setCreated(current => [item, ...current]);
          setSelected(item.id);
          setOpen(false);
        }}/>
      </ActionDialog>
    </div>
    <select name={material ? "material_id" : "category_id"} id={id}
      aria-label={material ? "Material *" : "Categoría"} value={selected}
      onChange={event => setSelected(event.target.value)} required={material}>
      <option value="">{material ? "Selecciona un material" : "Sin categoría"}</option>
      {choices.map(item => <option value={item.id} key={item.id}>
        {[item.name, item.code, item.unit].filter(Boolean).join(" · ")}
      </option>)}
    </select>
  </div>;
}

type CatalogFormProps = {
  kind: Catalog;
  row?: Row;
  admin: boolean;
  categories?: CatalogOption[];
  onSaved?: (item: CatalogOption) => void;
};

export function CatalogEditor(props: CatalogFormProps) {
  const [open, setOpen] = useState(false);
  const title = "Editar " + catalogs[props.kind].singular.toLowerCase();
  return <ActionDialog title={title} className={styles.edit} trigger={<Pencil size={19} aria-hidden/>}
    open={open} onOpenChange={setOpen}>
    <CatalogForm {...props} onSaved={() => setOpen(false)} />
  </ActionDialog>;
}

export function CatalogForm({kind, row, admin, categories = [], onSaved}: CatalogFormProps) {
  const { pending, error, run } = useSave();
  const router = useRouter();
  const fields = (...names: string[]) => <Fields kind={kind} value={row}
    fields={catalogs[kind].fields.filter(f => names.length === 0 || names.includes(f.name))}/>;
  return (
    <form
      className={"form-stack catalog-form " + (kind === "clientes" ? "" : styles.form)}
      aria-busy={pending}
      onChange={event => {
        event.stopPropagation();
        event.currentTarget.dataset.unsaved = "true";
      }}
      onInvalidCapture={event => {
        const section = (event.target as HTMLElement).closest("details");
        if (section) section.open = true;
      }}
      onSubmit={(e) => {
        e.preventDefault();
        // Quick creation uses a portal. Do not submit the underlying draft.
        e.stopPropagation();
        const data = new FormData(e.currentTarget);
        void run(
          () => saveCatalog(kind, row?.id ? String(row.id) : null, data),
          (r) => {
            if (!r.id) return;
            if (onSaved) onSaved({
              id: r.id, name: String(data.get("name")).trim(),
              code: String(data.get("code") ?? "").trim(), unit: String(data.get("unit") ?? "").trim(),
            });
            else router.push("/" + kind + "/" + r.id);
          },
        );
      }}
    >
      {kind === "clientes" && fields()}
      {kind === "categorias" && <>
        {!row && <p className={styles.hint}>Agrupa productos parecidos para encontrarlos más rápido.</p>}
        {fields()}
      </>}
      {kind === "productos" && <>
        {fields("name")}
        <div className={styles.pair}>{fields("sku", "base_price")}</div>
        <p className={styles.hint}>Usa un SKU o código único y el precio de una pieza.</p>
        <CatalogChoice kind="categorias" options={categories} initial={String(row?.category_id ?? "")} admin={admin}/>
        <div className={styles.pair}>{fields("estimated_minutes","is_customizable")}</div>
        <details className={styles.optional}>
          <summary>Descripción y personalización</summary>
          {fields("description", "customization_notes")}
        </details>
        {!row && <p className={styles.hint}>Al guardar podrás añadir fotos y materiales a la ficha.</p>}
      </>}
      {kind === "materiales" && <>
        {fields("name")}
        <div className={styles.pair}>{fields("code", "category")}</div>
        <div className={styles.pair}>{fields("unit", "min_stock")}</div>
        <p className={styles.hint}>Por ejemplo, si mides en gramos, un mínimo de 50 te avisa cuando queden 50 g o menos.</p>
        {admin && <details className={styles.optional}>
          <summary>Costo de referencia</summary>
          <p className={styles.hint}>Costo por unidad. Deja el importe vacío para {row?.amount != null ? "conservar el anterior" : "completarlo después"}. No cambia el valor de las existencias.</p>
          <Fields kind={kind} fields={costFields} value={row} />
        </details>}
        {!row && <p className={styles.hint}>Esta ficha empieza sin existencias. {admin ? "Añade las cantidades desde Inventario." : "Administración registra las entradas en Inventario."}</p>}
      </>}
      <input type="hidden" name="is_active" value={String(row?.is_active ?? true)}/>
      <Feedback error={error} pending={pending} />
    </form>
  );
}
export function StatusButton({
  kind,
  id,
  active,
}: {
  kind: Catalog;
  id: string;
  active: boolean;
}) {
  const { pending, error, run } = useSave();
  return (
    <>
      <button
        type="button"
        className="button secondary"
        disabled={pending}
        onClick={async () => {
          const confirmation = await Swal.fire({
            title: active ? "¿Desactivar registro?" : "¿Activar registro?",
            text: "Se conservará toda su información e historial.",
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: active ? "Desactivar" : "Activar",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "#DD0675",
          });
          if (confirmation.isConfirmed)
            await run(() => changeActive(kind, id, !active));
        }}
      >
        <Power size={18} />
        {active ? "Desactivar" : "Activar"}
      </button>
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
    </>
  );
}
export function SettingsForm({ row }: { row: Row }) {
  const { pending, error, run } = useSave();
  return (
    <form
      className="form-stack catalog-form"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        void run(() => saveSettings(d));
      }}
    >
      <Fields fields={settingsFields} value={row} />
      <Feedback error={error} pending={pending} />
    </form>
  );
}
function ModalForm({title, trigger, children, submit, next, relation = false, className}: {
  title: string;
  trigger: ReactNode;
  children: ReactNode;
  submit: (data: FormData) => Promise<Result>;
  next?: (result: Result) => void;
  relation?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return <ActionDialog title={title} open={open} onOpenChange={setOpen}
    trigger={trigger} className={className}>
    <SaveForm submit={submit} relation={relation} next={result => {
      setOpen(false);
      next?.(result);
    }}>{children}</SaveForm>
  </ActionDialog>;
}

function SaveForm({children, submit, next, relation}: {
  children: ReactNode;
  submit: (data: FormData) => Promise<Result>;
  next?: (result: Result) => void;
  relation?: boolean;
}) {
  const {pending, error, run} = useSave();
  return <form className={"form-stack " + styles.form + (relation ? " relation-form" : "")}
    aria-busy={pending}
    onChange={event => { event.currentTarget.dataset.unsaved = "true"; }}
    onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      void run(() => submit(data), next);
    }}>
    {children}
    <Feedback pending={pending} error={error}/>
  </form>;
}

export function DuplicateForm({ id }: { id: string }) {
  const router = useRouter();
  return <ModalForm title="Duplicar producto" trigger={<><Copy size={18}/>Duplicar producto</>}
    submit={data => duplicateProduct(id, data)} next={r => router.push("/productos/" + r.id)}>
    <p className={styles.hint}>Crea una variante con su propio nombre y SKU. Se copian los detalles, los materiales estimados y las fotos.</p>
    <Fields kind="productos" fields={catalogs.productos.fields.slice(0, 2)}/>
  </ModalForm>;
}

export function RelationForm({productId, materials, row, admin}: {
  productId: string;
  materials: CatalogOption[];
  row?: Row;
  admin: boolean;
}) {
  const current = row && materials.find(item => item.id === row.material_id);
  const label = current?.name ?? "Material";
  return <ModalForm relation submit={data => saveRelation(productId, data)}
    title={row ? "Editar material estimado · " + label : "Añadir material"}
    className={row ? styles.relation : undefined}
    trigger={row ? <>
      <span>{label} · {quantity(String(row.estimated_quantity))} {current?.unit}{!row.is_active && " · Inactivo"}
        {row.notes && <small>{row.notes}</small>}
      </span>
      <Pencil size={17} aria-hidden/>
    </> : <><Plus size={18} aria-hidden/>Añadir material</>}>
    <p className={styles.hint}>Indica cuánto usas para una pieza. Es una estimación y no descuenta existencias.</p>
    {row && <input name="id" type="hidden" value={String(row.id)} />}
    <CatalogChoice kind="materiales" options={materials} initial={String(row?.material_id ?? "")} admin={admin}/>
    <Fields value={row} fields={[
      { name: "estimated_quantity", label: "Cantidad estimada", type: "number", required: true, min: 0 },
      { name: "notes", label: "Notas", max: 1000 },
    ]}/>
    {row && <label>
      Estado
      <select name="is_active" defaultValue={String(row.is_active)}>
        <option value="true">Activo</option>
        <option value="false">Inactivo (conservar historial)</option>
      </select>
    </label>}
  </ModalForm>;
}

export function ImageUpload({ productId }: { productId: string | null }) {
  const submit = (data: FormData) => uploadImage(productId, data);
  const fields = <>
    <label>
      <span><Upload size={18} /> {productId ? "Elige una fotografía" : "Subir logo"}</span>
      <input name="image" type="file" accept="image/png,image/jpeg,image/webp" required/>
    </label>
    <p className="muted">JPEG, PNG o WebP. Hasta 5 MB, sin animación. Acceso privado.</p>
    {productId && <label>
      Descripción de la imagen
      <input name="caption" maxLength={300}/>
    </label>}
  </>;
  if (!productId) return <SaveForm submit={submit}>{fields}</SaveForm>;
  return <ModalForm title="Añadir fotografía" trigger={<><ImagePlus size={18}/>Añadir fotografía</>}
    submit={submit}>{fields}</ModalForm>;
}
export function ImageControls({ id, main }: { id: string; main: boolean }) {
  const { pending, error, run } = useSave();
  return (
    <div className="form-stack">
      {!main && (
        <button
          className="button secondary"
          disabled={pending}
          onClick={() => void run(() => imageAction(id, "main"))}
        >
          <Star size={18} />
          Hacer principal
        </button>
      )}
      <button
        className="button secondary"
        disabled={pending}
        onClick={async () => {
          const confirmation = await Swal.fire({
            title: "¿Retirar esta fotografía?",
            text: "Se conservará el archivo privado y su historial.",
            showCancelButton: true,
            confirmButtonText: "Retirar",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "#DD0675",
          });
          if (confirmation.isConfirmed)
            await run(() => imageAction(id, "deactivate"));
        }}
      >
        Retirar del catálogo
      </button>
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
    </div>
  );
}
export function RefreshRate() {
  const { pending, error, run } = useSave();
  return (
    <>
      <button
        className="button secondary"
        disabled={pending}
        onClick={() => void run(refreshExchange)}
      >
        <RefreshCw size={18} />
        {pending ? "Consultando…" : "Actualizar tipo de cambio"}
      </button>
      {error && (
        <p role="status" className="message">
          {error}
        </p>
      )}
    </>
  );
}
