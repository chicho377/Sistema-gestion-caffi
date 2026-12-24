"use client";
import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionDialog } from "./action-dialog";
import { Pencil, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { saveExpenseCategory } from "@/features/expenses/actions";
import type { ExpenseCategory } from "@/features/expenses/domain";

type Props = {
  id: string;
  category?: ExpenseCategory;
  closeHref?: string;
};

export function ExpenseCategoryForm({id,category,closeHref}:Props) {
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
    trigger={category ? <><Pencil size={16} aria-hidden/> Editar</> : <><Plus size={18} aria-hidden/> Nueva categoría</>}
    className={category ? "button secondary" : "button primary"}
    open={open}
    onOpenChange={changeOpen}
  >
    <form className="expense-category-form" aria-busy={pending} data-unsaved={dirty}
      onChange={()=>setDirty(true)}
      onSubmit={async event=>{
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const payload = {
          name: String(data.get("name") ?? ""),
          description: String(data.get("description") ?? ""),
          is_active: data.get("is_active")==="on",
        };
        if (category?.is_active && !payload.is_active) {
          const Swal = (await import("sweetalert2")).default;
          const answer = await Swal.fire({
            title: "Desactivar categoría",
            text: "Se conservará en los gastos existentes y dejará de estar disponible para nuevos registros.",
            showCancelButton: true,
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
            toast.success("Categoría guardada");
            changeOpen(false);
          } catch {
            setError("No se pudo conectar. Conservamos tus datos.");
          }
        });
      }}>
      {error && <p className="message error" role="alert">{error}</p>}
      <fieldset className="form-stack min-w-0" disabled={pending}>
        <label>Nombre<input name="name" required maxLength={100} defaultValue={category?.name ?? ""}/></label>
        <label>Descripción<textarea name="description" maxLength={1000} defaultValue={category?.description ?? ""}/></label>
        <label className="check-label"><input name="is_active" type="checkbox" defaultChecked={category?.is_active ?? true}/>Activa</label>
        <button className="button primary"><Save size={18} aria-hidden/>{pending ? "Guardando…" : "Guardar categoría"}</button>
      </fieldset>
    </form>
  </ActionDialog>;
}
