"use server";

import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { getActiveProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicSupabaseEnv } from "@/lib/supabase/env";

type Ticket = { mode: "reset" | "files"; revision: string; expires: number; signature: string };
type Preview = { counts: Record<string, number>; pending: number; revision: string };
type FileTask = { id: string; bucket: string; path: string };

function signature(actor: string, { mode, revision, expires }: Omit<Ticket, "signature">) {
  const secret = process.env.AUTH_FLOW_SECRET;
  if (!secret || secret.length < 32) throw new Error("Configuración incompleta");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["commercial-cleanup", actor, mode, revision, expires]))
    .digest("hex");
}

export async function reviewCleanup(): Promise<
  { error: string } | { ticket: Ticket; counts: Preview["counts"]; pending: number }
> {
  try {
    const actor = await getActiveProfile();
    if (actor?.role !== "admin") return { error: "Solo Administración puede hacer esta limpieza." };
    const { data, error } = await createAdminClient().rpc("commercial_maintenance", {
      actor: actor.id, operation: "preview",
    });
    if (error || !data?.counts || !data.revision) throw new Error();
    const { counts, revision, pending }: Preview = data;
    const payload: Omit<Ticket, "signature"> = {
      mode: pending > 0 ? "files" : "reset", revision, expires: Date.now() + 5 * 60_000,
    };
    return { counts, pending, ticket: { ...payload, signature: signature(actor.id, payload) } };
  } catch {
    return { error: "No se pudo revisar la información. Intenta de nuevo." };
  }
}

// This client has no cookie adapter. Signing it out leaves the original session intact.
async function verifyPassword(actor: { id: string; email: string }, password: string) {
  const env = publicSupabaseEnv();
  if (!env || typeof password !== "string" || !password || password.length > 4096) return false;
  const verifier = createClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await verifier.auth.signInWithPassword({ email: actor.email, password });
  if (error || !data.session) return false;
  const { error: signOutError } = await verifier.auth.signOut({ scope: "local" });
  return !signOutError && data.user.id === actor.id;
}

// Only immutable paths from the private queue are accepted. Interrupted batches can
// be retried without issuing another reset, even after new orders have been created.
async function finishFiles(actor: string) {
  const client = createAdminClient();
  const prefixes = new Map([["catalog-images","products"],["order-references","orders"],["expense-receipts","expenses"]]);
  let ack: string[] = [];
  const until = Date.now() + 15_000;
  for (;;) {
    const { data, error } = await client.rpc("commercial_maintenance", { actor, operation: "files", ack });
    if (error || !Array.isArray(data)) return false;
    if (data.length === 0) return true;
    if (Date.now() >= until) return false;
    const batch: FileTask[] = data;
    if (batch.some(file => ack.includes(file.id) ||
      !/^(products|orders|expenses)\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/.test(file.path) ||
      prefixes.get(file.bucket) !== file.path.split("/")[0])) return false;
    for (const bucket of new Set(batch.map(file => file.bucket))) {
      const paths = batch.filter(file => file.bucket === bucket).map(file => file.path);
      const removed = await client.storage.from(bucket).remove(paths);
      if (removed.error) return false;
    }
    ack = batch.map(file => file.id);
  }
}

export async function confirmCleanup(ticket: Ticket, password: string): Promise<
  { error: string } | { pending: boolean }
> {
  const expired = { error: "Cierra y revisa los datos de nuevo. La confirmación perdió vigencia." };
  try {
    const actor = await getActiveProfile();
    if (actor?.role !== "admin" || !ticket || !["reset","files"].includes(ticket.mode) ||
      !Number.isSafeInteger(ticket.expires) || ticket.expires <= Date.now() ||
      typeof ticket.revision !== "string" || typeof ticket.signature !== "string" ||
      !/^[a-f0-9]{64}$/.test(ticket.signature) ||
      !timingSafeEqual(Buffer.from(ticket.signature, "hex"), Buffer.from(signature(actor.id, ticket), "hex")))
      return expired;
    if (!(await verifyPassword(actor, password)))
      return { error: "No se pudo confirmar tu contraseña. Revísala e inténtalo de nuevo." };
    const current = await getActiveProfile();
    if (current?.role !== "admin" || current.id !== actor.id || ticket.expires <= Date.now()) return expired;
    if (ticket.mode === "reset") {
      const { data, error } = await createAdminClient().rpc("commercial_maintenance", {
        actor: actor.id, operation: "reset", expected: ticket.revision,
      });
      if (error?.code === "PT409") return { error: "Los datos cambiaron. Cierra y revisa el resumen antes de continuar." };
      if (error || data?.done !== true) throw new Error();
      revalidatePath("/", "layout");
      if (data.pending === 0) return { pending: false };
    }
    return { pending: !await finishFiles(actor.id).catch(() => false) };
  } catch {
    return { error: "No pudimos verificar el resultado. Cierra y revisa el resumen de nuevo." };
  }
}
