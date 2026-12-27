import { test, expect } from "@playwright/test";

test("3C simulada: alta rápida, fecha anterior, detalle, filtros y anulación", async ({ page, request }) => {
  test.setTimeout(80000);
  const reset = () => request.post("http://127.0.0.1:54329/test/reset");
  await reset();
  try {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/login");
    await page.getByLabel("Correo electrónico").fill("admin@example.test");
    await page.getByLabel("Contraseña", { exact: true }).fill("Test-password-123!");
    await page.getByRole("button", { name: "Entrar a mi espacio" }).click();
    await expect(page).toHaveURL(/dashboard/);
    await page.goto("/ingresos-manuales");
    const content = page.getByRole("main");
    await expect(content.getByRole("link", { name: "Cobrar un pedido" })).toHaveAttribute("href", "/pedidos?mode=collect");
    await content.getByRole("link", { name: "Registrar ingreso" }).click();
    await expect(content.getByText("Recibido ahora")).toBeVisible();
    const amount = content.getByLabel("Monto en colones");
    const submit = content.getByRole("button", { name: "Registrar ingreso" });
    await amount.fill("0");
    await submit.click();
    await expect(content.getByRole("alert")).toContainText("mayor que cero");
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await amount.fill("2500,15");
    await expect(content.getByRole("alert")).toHaveCount(0);
    await content.getByLabel("Descripción (opcional)").fill("Bazar de enero");
    await content.getByRole("button", { name: "Cambiar fecha" }).click();
    const date = content.getByLabel("Fecha y hora de Costa Rica");
    await date.fill("2099-01-01T10:00");
    await submit.click();
    await expect(content.getByRole("alert")).toContainText("que ya hayan pasado");
    await date.fill("2025-01-01T10:00");
    await expect(content.getByRole("alert")).toHaveCount(0);
    await content.getByText("Tipo y método de pago (opcional)").click();
    await content.getByRole("combobox", { name: "Tipo de ingreso" }).selectOption("cards");
    await content.getByRole("combobox", { name: "Método de pago" }).selectOption("sinpe_movil");

    async function checkLayout(screen: string) {
      for (const width of [320, 375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 820 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: "test-results/income-" + screen + "-" + width + ".png", fullPage: true });
      }
    }
    await checkLayout("new");
    await submit.click();
    await expect(content.getByRole("heading", { name: "Detalle de ingreso" })).toBeVisible();
    await expect(content.getByText("₡2.500,15")).toBeVisible();
    await expect(content.getByText(/2025.*Histórico/)).toBeVisible();
    await expect(content.getByText("SINPE Móvil")).toBeVisible();
    await expect(content.getByText("Tarjetas")).toBeVisible();
    await checkLayout("detail");
    await content.getByRole("link", { name: "Ingresos manuales", exact: true }).click();
    await expect(content.getByRole("table")).toBeVisible();
    await checkLayout("list");
    await page.setViewportSize({ width: 320, height: 800 });
    await content.getByRole("searchbox").fill("Sin resultados");
    await expect(content.getByRole("heading", { name: "Sin coincidencias" })).toBeVisible();
    await content.getByRole("searchbox").fill("Bazar");
    await expect(page).toHaveURL(/q=Bazar/);
    await content.getByRole("button", { name: /Detalles de Bazar/ }).click();
    await content.getByRole("link", { name: "Detalle", exact: true }).click();
    await content.getByRole("button", { name: "Anular ingreso" }).click();
    await expect(page.locator(".swal2-html-container")).toContainText("₡2.500,15");
    await page.locator(".swal2-cancel").click();
    await expect(content.getByText("Válido", { exact: true })).toBeVisible();
    await content.getByRole("button", { name: "Anular ingreso" }).click();
    await page.locator(".swal2-confirm").click();
    await expect(page.getByText("Escribe el motivo")).toBeVisible();
    await page.getByLabel("Motivo obligatorio").fill("Corrección del monto");
    await page.locator(".swal2-confirm").click();
    await expect(content.getByText("Anulado", { exact: true })).toBeVisible();
    await expect(content.getByText("Corrección del monto").first()).toBeVisible();
    await expect(content.getByRole("button", { name: "Anular ingreso" })).toHaveCount(0);
    await content.getByText("Historial del ingreso").click();
    await expect(content.getByText("Ingreso registrado", { exact: true })).toBeVisible();
    await expect(content.getByText("Ingreso anulado", { exact: true })).toBeVisible();
  } finally {
    await reset();
  }
});

test("3C simulada: solo Administración puede usar las rutas de ingresos manuales", async ({ page, request }) => {
  await request.post("http://127.0.0.1:54329/test/reset");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("member@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: "Entrar a mi espacio" }).click();
  await expect(page).toHaveURL(/dashboard/);
  for (const suffix of ["", "/nuevo", "/00000000-0000-4000-8000-000000000004"]) {
    await page.goto("/ingresos-manuales" + suffix);
    await expect(page).toHaveURL(/dashboard\?notice=forbidden/);
    await expect(page.getByLabel("Monto en colones")).toHaveCount(0);
  }
});

test("3C simulada: loading, vacío, error de lectura y recuperación", async ({ page, request }) => {
  await request.post("http://127.0.0.1:54329/test/reset");
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("admin@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: "Entrar a mi espacio" }).click();
  await expect(page).toHaveURL(/dashboard/);
  try {
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: { delay: 2500 } });
    await page.goto("/ingresos-manuales", { waitUntil: "commit" });
    await expect(page.getByRole("status").filter({ hasText: "Cargando…" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Todavía no hay ingresos manuales" })).toBeVisible();
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: { fail: true } });
    await page.goto("/ingresos-manuales", { waitUntil: "commit" });
    await expect(page.getByRole("heading", { name: "No pudimos cargar esta página" })).toBeVisible({ timeout: 20000 });
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: {} });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Todavía no hay ingresos manuales" })).toBeVisible();
  } finally {
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: {} });
  }
});
