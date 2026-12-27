import { test, expect } from "@playwright/test";
test("3D simulada: loading, vacío, error de lectura y recuperación", async ({ page, request }) => {
  await request.post("http://127.0.0.1:54329/test/reset");
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("admin@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: "Entrar a mi espacio" }).click();
  await expect(page).toHaveURL(/dashboard/);
  try {
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: { delay: 2500 } });
    await page.goto("/gastos", { waitUntil: "commit" });
    await expect(page.getByRole("status").filter({ hasText: "Cargando…" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Todavía no hay gastos" })).toBeVisible({ timeout: 20000 });
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: { fail: true } });
    await page.goto("/gastos", { waitUntil: "commit" });
    await expect(page.getByRole("heading", { name: "No pudimos cargar esta página" })).toBeVisible({ timeout: 20000 });
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: {} });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Todavía no hay gastos" })).toBeVisible({ timeout: 20000 });
    const id = "96000000-0000-4000-8000-000000000001";
    await request.post("http://127.0.0.1:54329/test/expense-preview", { data: { expense: {
      id, category_id: "96000000-0000-4000-8000-000000000002", revision: 1,
      amount: "1.00", currency: "USD", amount_crc: "500.50", status: "valid",
      expense_date: "2026-09-30T12:00:00-06:00", created_at: "2026-09-30T12:00:00-06:00",
      created_by: "00000000-0000-4000-8000-000000000001", description: "Gasto de prueba simulado",
      exchange_rate_applied: "500.50000000000000001", exchange_rate_date: "2026-09-29",
      exchange_rate_source: "BCCR via tipodecambio.paginasweb.cr", rate_is_fallback: true, rate_origin: "provider",
    } } });
    await page.goto("/gastos/" + id);
    const detail = page.getByRole("region", {name: "Gasto", exact: true});
    await expect(detail.getByText(/Se utiliza automáticamente la última tasa válida guardada/)).toBeVisible();
    await expect(detail.getByText(/500\.50000000000000001 CRC\/USD · Fecha real: 2026-09-29/)).toBeVisible();
  } finally {
    await request.post("http://127.0.0.1:54329/test/catalog-state", { data: {} });
    await request.post("http://127.0.0.1:54329/test/expense-preview", { data: {} });
  }
});
for (const role of ["admin", "member"]) {
  test(`3D simulada: fallback visible y accesible ${role} en cinco anchos`, async ({page,request}) => {
    test.setTimeout(90000);
    await request.post("http://127.0.0.1:54329/test/reset");
    await page.goto("/login");
    await page.getByLabel("Correo electrónico").fill(`${role}@example.test`);
    await page.getByLabel("Contraseña",{exact:true}).fill("Test-password-123!");
    await page.getByRole("button",{name:"Entrar a mi espacio"}).click();
    await expect(page).toHaveURL(/dashboard/);
    const id="96000000-0000-4000-8000-000000000001";
    try {
      await request.post("http://127.0.0.1:54329/test/expense-preview",{data:{expense:{
        id,category_id:"96000000-0000-4000-8000-000000000002",revision:1,
        amount:"1.00",currency:"USD",amount_crc:"500.50",status:"valid",
        expense_date:"2026-09-30T12:00:00-06:00",created_at:"2026-09-30T12:00:00-06:00",
        created_by:"00000000-0000-4000-8000-000000000002",description:"Fallback visual simulado",
        exchange_rate_applied:"500.50000000000000001",exchange_rate_date:"2026-09-29",
        exchange_rate_source:"BCCR via tipodecambio.paginasweb.cr",rate_is_fallback:true,rate_origin:"provider",
      }}});
      for(const width of [320,375,768,1024,1440]) {
        await page.setViewportSize({width,height:900});
        await page.goto("/gastos");
        const main = page.getByRole("main");
        const row = main.locator(".catalog-table tbody tr").first();
        if (width < 1024) {
          const toggle = row.getByRole("button", { name: "Detalles de Fallback visual simulado" });
          await expect(toggle).toHaveAttribute("aria-expanded", "false");
          await expect(toggle).toContainText("₡500,50");
          await expect(toggle).toContainText("1,00 USD");
          await expect(toggle).toContainText("Tasa anterior");
          await toggle.click();
        }
        await expect(row.getByText("Materiales", { exact: true })).toBeVisible();
        await expect(main.getByRole("link", {name:"Categorías", exact:true})).toHaveCount(role === "admin" ? 1 : 0);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        await row.getByRole("link", { name: "Ver detalle" }).click();
        await expect(page).toHaveURL("/gastos/"+id);
        const detail = page.getByRole("region", {name:"Gasto",exact:true});
        await expect(detail.getByText(/Se utiliza automáticamente la última tasa válida guardada/)).toBeVisible();
        await expect(detail.getByText(/Fecha real: 2026-09-29/)).toBeVisible();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        await page.getByRole("button",{name:"Editar notas"}).click();
        await expect(page.getByRole("dialog").getByRole("textbox",{name:"Descripción",exact:true})).toHaveValue("Fallback visual simulado");
        await page.keyboard.press("Escape");
        await page.getByRole("button",{name:"Agregar comprobante",exact:true}).click();
        await expect(page.getByRole("dialog").getByLabel("Imagen",{exact:true})).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("button",{name:"Cambiar categoría"})).toHaveCount(role==="admin"?1:0);
        if(role==="admin") {
          await page.getByRole("button",{name:"Anular gasto",exact:true}).click();
          await page.locator(".swal2-confirm").click();
          await expect(page.getByText("Escribe el motivo")).toBeVisible();
          await expect(page.getByLabel("Motivo obligatorio")).toBeFocused();
          expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
          await page.locator(".swal2-cancel").click();
        } else await expect(page.getByRole("button",{name:"Anular gasto",exact:true})).toHaveCount(0);
        await page.goto("/gastos/nuevo");
        await expect(main.getByLabel("Moneda")).toHaveValue("CRC");
        await expect(main.getByLabel("Proveedor (opcional)")).toBeHidden();
        await expect(main.getByRole("button", {name:"Cambiar fecha"})).toHaveCount(role === "admin" ? 1 : 0);
        await expect(main.getByRole("button", {name:"Nueva categoría"})).toHaveCount(role === "admin" ? 1 : 0);
        await main.getByLabel("Moneda").selectOption("USD");
        await expect(main.getByRole("button",{name:"Consultar tasa aplicable"})).toBeVisible();
        await main.getByText("Pago, proveedor y notas").click();
        await expect(main.getByLabel("Proveedor (opcional)")).toBeVisible();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      }
    } finally {await request.post("http://127.0.0.1:54329/test/expense-preview",{data:{}});}
  });
}

test("3D simulada: la categoría nueva conserva la descripción y el monto del gasto", async ({ page, request }) => {
  const fixture = "http://127.0.0.1:54329";
  await request.post(fixture + "/test/reset");
  await page.setViewportSize({width:320,height:700});
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("admin@example.test");
  await page.getByLabel("Contraseña", {exact: true}).fill("Test-password-123!");
  await page.getByRole("button", {name:"Entrar a mi espacio"}).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto("/gastos/nuevo");
  const main = page.getByRole("main");
  const amount = main.getByLabel("Monto original");
  const description = main.getByLabel("Descripción", { exact:true });
  await amount.fill("0");
  await description.fill("Caja pequeña");
  await main.getByRole("button",{name:"Nueva categoría"}).click();
  const sheet = page.getByRole("dialog",{name:"Nueva categoría"});
  await sheet.getByLabel("Nombre").fill("Empaques");
  await sheet.getByRole("button",{name:"Guardar categoría"}).click();
  await expect(sheet).toHaveCount(0);
  await expect(amount).toHaveValue("0");
  await expect(description).toHaveValue("Caja pequeña");
  await expect(main.locator("select[name=category_id] option:checked")).toHaveText("Empaques");
  await main.getByRole("button",{name:"Registrar gasto"}).click();
  await expect(main.getByRole("alert")).toContainText("Usa un monto positivo");
  await expect(amount).toHaveAttribute("aria-invalid","true");
  await main.getByRole("button",{name:"Cambiar fecha"}).click();
  await main.getByLabel("Fecha y hora de Costa Rica").fill("2099-12-31T12:00");
  await amount.fill("1250,50");
  await expect(main.getByRole("alert")).toHaveCount(0);
  await main.getByRole("button",{name:"Registrar gasto"}).click();
  await expect(main.getByRole("alert")).toContainText("Elige una fecha");
  await main.getByRole("button",{name:"Usar hora actual"}).click();
  await expect(main.getByRole("alert")).toHaveCount(0);
  await expect(main.getByLabel("Fecha y hora de Costa Rica")).toHaveCount(0);
  await expect(amount).toHaveValue("1250,50");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
