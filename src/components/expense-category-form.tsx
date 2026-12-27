"use client";
import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionDialog } from "./action-dialog";
import { Pencil, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { saveExpenseCategory } from "@/features/expenses/actions";
import type { ExpenseCategory } from "@/features/expenses/domain";
import styles from "./expense-form.module.css";

type Props = {
  id: string;
  category?: ExpenseCategory;
  closeHref?: string;
  onCreate?: (newCategory: ExpenseCategory) => void;
};

export function ExpenseCategoryForm({id,category,closeHref,onCreate}:Props) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(closeHref));
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  function changeOpen(next:boolean) {
    setOpen(next);
    setError("");
    setDirty(false);
    if (!next && closeHref) router.replace(closeHref, { scroll: false });
  }
  return <ActionDialog
    title={category ? "Editar categoría" : "Nueva categoría"}
    label={category ? "Editar " + category.name : "Nueva categoría"}
    trigger={category ? <><Pencil size={16} aria-hidden/> Editar</> : onCreate ? <Plus size={20} aria-hidden/> : <><Plus size={18} aria-hidden/> Nueva categoría</>}
    className={category ? "button secondary" : onCreate ? styles.addCategory : "button primary"}
    disabled={pending}
    open={open}
    onOpenChange={changeOpen}
  >
    <form className="expense-category-form" aria-busy={pending} data-unsaved={dirty}
      onChange={()=>setDirty(true)}
      onSubmit={async event=>{
        event.preventDefault();
        // Evita que el envío del diálogo también registre el gasto en curso.
        event.stopPropagation();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        const payload = {
          name: String(data.get("name") ?? ""),
          description: String(data.get("description") ?? ""),
          is_active: !!onCreate || data.get("is_active")==="on",
        };
        if (category?.is_active && !payload.is_active) {
          const Swal = (await import("sweetalert2")).default;
          const answer = await Swal.fire({
            icon: "warning",
            title: "Desactivar categoría",
            text: "Se conservará en los gastos existentes y dejará de estar disponible para nuevos registros.",
            showCancelButton: true,
            focusCancel: true,
            confirmButtonText: "Desactivar",
            cancelButtonText: "Volver",
            confirmButtonColor: "#DD0675",
          });
          if (!answer.isConfirmed) return;
        }
        setError("");
        start(async()=>{
          try {
            const result = await saveExpenseCategory(id, category?.revision ?? 0, payload);
            if (result.error) { setError(result.error); return; }
            onCreate?.({ ...payload, id, name: payload.name.trim(), revision: 1 });
            toast.success("Categoría guardada");
            changeOpen(false);
          } catch {
            setError("No se pudo conectar. Conservamos tus datos.");
          }
        });
      }}>
      {error && <p className="message error" role="alert">{error}</p>}
      <fieldset className="form-stack min-w-0" disabled={pending}>
        <label>Nombre<input name="name" placeholder="Ej. Empaques" required maxLength={100} defaultValue={category?.name ?? ""}/></label>
        <label>Descripción (opcional)<textarea name="description" rows={2} maxLength={1000} defaultValue={category?.description ?? ""}/></label>
        {onCreate ? <p className="small muted">Se seleccionará para este gasto y quedará disponible para los siguientes.</p> : <>
          <label className="check-label"><input name="is_active" type="checkbox" defaultChecked={category?.is_active ?? true}/>Activa</label>
          <p className="small muted">Desactívala para dejar de ofrecerla en gastos nuevos. Los anteriores conservan su categoría.</p>
        </>}
        <button className="button primary"><Save size={18} aria-hidden/>{pending ? "Guardando…" : "Guardar categoría"}</button>
      </fieldset>
    </form>
  </ActionDialog>;
}
