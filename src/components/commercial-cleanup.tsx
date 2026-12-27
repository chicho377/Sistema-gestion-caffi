"use client";

import { useState } from "react";
import { Eraser, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { FoldCard } from "./fold-card";
import { passwordAlert } from "./password-field";
import { confirmCleanup, reviewCleanup } from "@/features/users/commercial-cleanup";

function summary(counts: Record<string, number>) {
  const groups = [
    ["Clientes", counts.clients],
    ["Pedidos y cotizaciones", counts.orders],
    ["Pagos", counts.payments],
    ["Otros ingresos", counts.manual_income],
    ["Gastos", counts.expenses],
    ["Sesiones de trabajo", counts.work_sessions],
    ["Envíos", counts.shipments],
    ["Productos y materiales", counts.products + counts.materials],
    ["Categorías", counts.product_categories + counts.expense_categories],
    ["Movimientos de inventario", counts.inventory_movements],
    ["Archivos", counts.files],
  ] as const;
  const list = document.createElement("div");
  list.className = "cleanup-summary";
  for (const [label, amount] of groups) {
    if (!amount) continue;
    const row = document.createElement("div");
    const value = document.createElement("strong");
    value.textContent = amount.toLocaleString("es-CR");
    row.append(label, value);
    list.append(row);
  }
  const text = document.createElement("p");
  text.textContent = "Se borrarán los datos comerciales y su historial. El próximo pedido será el 00001. Conservarás usuarios, contraseñas, configuración y logo.";
  const warning = document.createElement("strong");
  warning.textContent = "Esta acción no se puede deshacer.";
  const content = document.createElement("div");
  content.append(list, text, warning);
  return content;
}

export function CommercialCleanup() {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  async function review() {
    setBusy(true);
    setNotice("");
    try {
      const [{ default: Swal }, result] = await Promise.all([import("sweetalert2"), reviewCleanup()]);
      if ("error" in result) return setNotice(result.error);
      const { counts, ticket } = result;
      const files = ticket.mode === "files";
      setPending(files);
      if (!files && !Object.values(counts).some(value => value > 0))
        return setNotice("Todo está limpio. No hay datos comerciales que borrar.");
      const answer = await Swal.fire({
        ...passwordAlert(),
        icon: "warning",
        titleText: files ? "Terminar limpieza de archivos" : "¿Borrar los datos comerciales?",
        ...(files ? { text: "Quedan " + result.pending + " archivos de la última limpieza. Solo se eliminarán esos archivos. Se conservarán los registros nuevos." }
          : { html: summary(counts) }),
        inputLabel: "Tu contraseña actual",
        inputValidator: (value) => !value ? "Escribe tu contraseña para continuar." : undefined,
        showCancelButton: true,
        cancelButtonText: "Cancelar",
        confirmButtonText: files ? "Eliminar archivos pendientes" : "Borrar datos comerciales",
        confirmButtonColor: "#D92D47",
        focusConfirm: false,
        reverseButtons: true,
        showLoaderOnConfirm: true,
        allowOutsideClick: () => !Swal.isLoading(),
        allowEscapeKey: () => !Swal.isLoading(),
        preConfirm: async (password: string) => {
          const input = Swal.getInput();
          if (input) {
            input.value = "";
            input.dispatchEvent(new Event("sigca-mask"));
          }
          try {
            const outcome = await confirmCleanup(ticket, password);
            if (!("error" in outcome)) return outcome;
            Swal.showValidationMessage(outcome.error);
          } catch {
            Swal.showValidationMessage("Se perdió la conexión. Cierra y revisa el resumen antes de reintentar.");
          }
          return false;
        },
      });
      if (!answer.isConfirmed) return;
      if (answer.value.pending) {
        setPending(true);
        setNotice("Datos borrados. Quedan archivos pendientes. Puedes reintentar sin borrar registros nuevos.");
        return;
      }
      setPending(false);
      const message = files ? "Archivos pendientes eliminados." : "Limpieza completa. Se conservaron las cuentas y la configuración.";
      setNotice(message);
      toast.success(message);
    } catch {
      setNotice("No se pudo consultar la información. Vuelve a intentarlo.");
    } finally {
      setBusy(false);
    }
  }
  return <FoldCard title="Limpieza de datos">
    <div className="cleanup-box">
      <p>Para empezar de cero, borra los datos comerciales, sus archivos e historial y reinicia la numeración de pedidos.</p>
      <p><ShieldCheck size={18} aria-hidden /> Se conservan las cuentas, las contraseñas, la configuración, el logo y las categorías de gastos iniciales.</p>
      <button className="button secondary danger-action" type="button" disabled={busy} onClick={review}>
        {busy ? <LoaderCircle aria-hidden size={18}/> : <Eraser aria-hidden size={18}/>}
        {busy ? "Revisando…" : pending ? "Reintentar con los archivos" : "Revisar antes de borrar"}
      </button>
      {notice && <p role="status" className="message">{notice}</p>}
    </div>
  </FoldCard>;
}
