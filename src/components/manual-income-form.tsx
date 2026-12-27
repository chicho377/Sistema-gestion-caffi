"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarClock, Save } from "lucide-react";
import { toast } from "sonner";
import { registerIncome, voidIncome } from "@/features/manual-income/actions";
import { incomeTypes, paymentMethods } from "@/features/manual-income/domain";
import { cents } from "@/features/orders/domain";
import styles from "./money-entry.module.css";

export function ManualIncomeForm({ id, voidAmount }: { id: string; voidAmount?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<"amount" | "income_date" | null>(null);
  const [customDate, setCustomDate] = useState(false);
  const [checkRecord, setCheckRecord] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  function run(action: () => Promise<{ error?: string; success?: boolean }>) {
    setError("");
    start(async () => {
      try {
        const result = await action();
        if (result.error) {
          setCheckRecord(true);
          setError(result.error);
          return;
        }
        toast.success(voidAmount ? "Ingreso anulado. El historial se conserva." : "Ingreso registrado");
        router.replace("/ingresos-manuales/" + id);
        router.refresh();
      } catch {
        setCheckRecord(true);
        setError("No se pudo conectar. Conservamos tus datos. Verifica el registro antes de reintentar.");
      }
    });
  }

  const alert = error && <p id="income-error" className="message error" role="alert" tabIndex={-1} ref={errorRef}>{error}</p>;
  function clearValidation(field: "amount" | "income_date") {
    if (invalidField !== field) return;
    setError("");
    setInvalidField(null);
  }

  if (voidAmount) return (
    <div className={styles.headline} aria-busy={pending}>
      {alert}
      <p className={styles.hint}>Para corregir un ingreso, anúlalo y registra uno nuevo.</p>
      <button type="button" className="button secondary danger-action" disabled={pending} onClick={async () => {
        const Swal = (await import("sweetalert2")).default;
        const result = await Swal.fire({
          icon: "warning",
          title: "¿Anular este ingreso?",
          text: "Se descontarán " + voidAmount + " del total de ingresos. Se conserva el historial y no se devuelve dinero.",
          input: "textarea",
          inputLabel: "Motivo obligatorio",
          inputAttributes: { maxlength: "1000" },
          inputValidator: (value: string) => !value.trim() ? "Escribe el motivo" : undefined,
          showCancelButton: true,
          focusConfirm: false,
          confirmButtonText: "Anular ingreso",
          cancelButtonText: "Volver",
          confirmButtonColor: "#D92D47",
        });
        if (result.isConfirmed) run(() => voidIncome(id, result.value));
      }}><Ban size={18}/>{pending ? "Anulando…" : "Anular ingreso"}</button>
    </div>
  );

  return (
    <form className={styles.card} aria-busy={pending} onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(event.currentTarget);
      const value = (key: string) => String(data.get(key) ?? "");
      const amount = value("amount").trim().replace(",", ".");
      setCheckRecord(false);
      try {
        if (cents(amount) <= BigInt(0)) throw Error("El monto debe ser mayor que cero.");
      } catch (e) {
        setInvalidField("amount");
        setError((e as Error).message);
        return;
      }
      const date = customDate ? value("income_date") + "-06:00" : "";
      if (customDate && (!Number.isFinite(Date.parse(date)) || Date.parse(date) > Date.now())) {
        setInvalidField("income_date");
        setError("Elige una fecha y hora que ya hayan pasado en Costa Rica.");
        return;
      }
      setInvalidField(null);
      run(() => registerIncome(id, {
        amount,
        currency: "CRC",
        income_date: date,
        income_type: value("income_type"),
        payment_method: value("payment_method"),
        description: value("description"),
      }));
    }}>
      <fieldset className={styles.fields} disabled={pending}>
        <label className={styles.wide}>
          Monto en colones (CRC)
          <span className={styles.currency}>
            <span aria-hidden>₡</span>
            <input name="amount" required inputMode="decimal" maxLength={100} placeholder="0,00"
              aria-invalid={invalidField === "amount"}
              aria-describedby={invalidField === "amount" ? "income-amount-help income-error" : "income-amount-help"}
              onChange={() => clearValidation("amount")}/>
          </span>
          <span id="income-amount-help" className={styles.hint}>Sin separar los miles. Ej. 1250,50</span>
        </label>
        <label className={styles.wide}>
          Descripción (opcional)
          <textarea name="description" maxLength={3000} rows={2} placeholder="Ej. Venta de stickers en la feria"/>
        </label>
        <div className={styles.wide}>
          <div className={styles.headline}>
            <span className="inline-flex items-center gap-2 text-sm">
              <CalendarClock size={17}/>{customDate ? "Fecha del ingreso" : "Recibido ahora"}
            </span>
            <button type="button" className={styles.back} aria-expanded={customDate} onClick={() => {
              clearValidation("income_date");
              setCustomDate(!customDate);
            }}>
              {customDate ? "Usar hora actual" : "Cambiar fecha"}
            </button>
          </div>
          {customDate && <label>Fecha y hora de Costa Rica
            <input name="income_date" type="datetime-local" required
              aria-invalid={invalidField === "income_date"}
              aria-describedby={invalidField === "income_date" ? "income-error" : undefined}
              onChange={() => clearValidation("income_date")}/>
          </label>}
        </div>
        <details className={styles.wide + " " + styles.sheet}>
          <summary>Tipo y método de pago (opcional)</summary>
          <div className={styles.fields}>
            <label>Tipo de ingreso
              <select name="income_type">
                <option value="">Sin clasificación</option>
                {Object.entries(incomeTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label>Método de pago
              <select name="payment_method">
                <option value="">Sin especificar</option>
                {Object.entries(paymentMethods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </div>
        </details>
        {alert && <div className={styles.wide}>{alert}</div>}
        {checkRecord && <Link className={styles.back + " " + styles.wide} href={"/ingresos-manuales/" + id}>
          Consultar si el ingreso se guardó
        </Link>}
        <button className={"button primary " + styles.wide}>
          <Save size={18}/>{pending ? "Guardando…" : "Registrar ingreso"}
        </button>
      </fieldset>
      <p className={styles.hint}>Si necesitas corregirlo después, tendrás que anularlo y registrar otro ingreso.</p>
    </form>
  );
}
