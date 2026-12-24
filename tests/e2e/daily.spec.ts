import { expect, test, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:54329/test";
const customer = "Sofía Marín";
const piece = "Conejito de algodón";
const sized = piece + " · 15,5 cm";
const activity = "Bordado de ojos";
const orderNumber = /PED-\d{4}-00001/;

test.beforeEach(async ({ request }) => {
  await expect(await request.post(fixture + "/reset")).toBeOK();
});
test.afterEach(async ({ request }) => {
  await expect(await request.post(fixture + "/reset")).toBeOK();
});

async function login(page: Page, width: number, role: "member" | "admin") {
  await page.setViewportSize({ width, height: width <= 375 ? 812 : 950 });
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(role + "@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: "Entrar a mi espacio" }).click();
  await expect(page.getByRole("heading", { name: "Mi taller" })).toBeVisible({ timeout: 20_000 });
}

async function capture(page: Page, name: string) {
  const width = page.viewportSize()!.width;
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
  await page.screenshot({ path: `test-results/daily-${name}-${width}.png`, fullPage: true, animations: "disabled" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
}

async function confirm(page: Page, action: string, decision = "Confirmar") {
  await page.getByRole("button", { name: action, exact: true }).click();
  await page.locator(".swal2-popup").getByRole("button", { name: decision, exact: true }).click();
}

async function openSection(page: Page, name: string) {
  const menu = page.getByRole("button", { name: "Abrir menú" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name, exact: true }).click();
}

for (const [width, role] of [[375, "member"], [768, "member"], [1440, "admin"]] as const) {
  test(`Uso diario simulado · pedido, adelanto, tiempo y gastos · ${role} · ${width}`, async ({ page, request }) => {
    test.setTimeout(100_000);
    await expect(await request.post(fixture + "/daily-state", { data: { can_start: true } })).toBeOK();
    await login(page, width, role);
    const main = page.getByRole("main");
    await expect(main.getByText("Sin entregas pendientes")).toBeVisible();
    await main.getByRole("link", { name: "Nuevo pedido", exact: true }).click();
    await page.getByLabel("Nombre del pedido").fill("Regalo para Ana");
    await main.getByRole("radio", {name:"Envío"}).check();
    await main.getByLabel("Cobrar entrega al cliente").check();
    await main.getByLabel("Importe de entrega (CRC)").fill("1800");
    await expect(main.locator("dd strong")).toHaveText("₡1.800,00");
    await main.getByRole("radio", {name:"Retiro"}).check();
    await expect(main.locator("dd strong")).toHaveText("₡0,00");
    await main.getByRole("radio", {name:"Envío"}).check();
    await main.getByLabel("Cobrar entrega al cliente").check();
    await page.getByRole("button", { name: "Agregar pieza" }).click();
    const name = page.getByLabel("Nombre línea 1", { exact: true });
    await name.fill(piece);
    await page.getByLabel("Tamaño en centímetros línea 1").fill("15,5");
    await page.getByLabel("Precio línea 1", { exact: true }).fill("11600");
    await page.getByRole("button", { name: "Sumar una unidad a la línea 1" }).click();
    await page.getByRole("button", { name: "Nuevo cliente" }).click();
    const dialog = page.getByRole("dialog", { name: "Nuevo cliente" });
    await dialog.getByLabel("Nombre del cliente").fill(customer);
    await dialog.getByLabel(/Teléfono/).fill("83639663");
    await capture(page, "cliente");
    await dialog.getByRole("button", { name: "Guardar y seleccionar" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("select[name=client_id] option:checked")).toHaveText(customer);
    await expect(name).toHaveValue(piece);
    await expect(page.getByLabel("Cantidad línea 1", { exact: true })).toHaveValue("2");
    await expect(main.locator("dd strong")).toHaveText("₡25.000,00");
    await capture(page, "nuevo");

    await page.getByRole("button", { name: "Guardar cotización" }).click();
    await expect(page.getByRole("heading", { name: "Regalo para Ana", exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: customer })).toBeVisible();
    await expect(main.locator("header").getByText("2 × " + sized, { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "Registrar pago" })).toHaveCount(0);
    await expect(main.locator("header")).toContainText("₡1.800,00");
    const id = new URL(page.url()).pathname.split("/").at(-1)!;
    await main.getByRole("button",{name:"Editar cotización"}).click();
    const edit=page.getByRole("dialog",{name:"Editar cotización"});
    await expect(edit.getByLabel("Nombre del pedido")).toHaveValue("Regalo para Ana");
    await edit.getByLabel("Nombre del pedido").fill("Otro título");
    await page.keyboard.press("Escape");
    await page.locator(".swal2-popup").getByRole("button",{name:"Seguir editando"}).click();
    await expect(edit.getByLabel("Nombre del pedido")).toHaveValue("Otro título");
    await edit.getByRole("button",{name:"Cerrar ventana"}).click();
    await page.locator(".swal2-popup").getByRole("button",{name:"Descartar"}).click();
    await expect(edit).toHaveCount(0);
    await main.getByRole("button",{name:/Fotos y referencias/}).click();
    const photos=page.getByRole("dialog",{name:"Fotos y referencias"});
    await photos.getByLabel("Descripción de referencia").fill("Color de la bufanda");
    await page.keyboard.press("Escape");
    await page.locator(".swal2-popup").getByRole("button",{name:"Descartar"}).click();
    await expect(photos).toHaveCount(0);
    await confirm(page, "Confirmar pedido");
    await expect(page.getByRole("heading", { name: orderNumber })).toBeVisible();
    await expect(main.getByRole("button", { name: "Empezar producción" })).toHaveCount(0);
    await main.getByRole("button",{name:"Editar pedido"}).click();
    const editor=page.getByRole("dialog",{name:"Editar pedido"});
    await expect(editor.getByLabel("Nombre del pedido")).toHaveValue("Regalo para Ana");
    await capture(page,"editar");
    if(role==="admin"){
      await editor.getByText("Fechas históricas",{exact:true}).click();
      await expect(editor.getByLabel("Nueva fecha de confirmación")).toBeVisible();
    }else await expect(editor.getByText("Fechas históricas",{exact:true})).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await main.getByRole("button",{name:"Registrar un pago"}).click();
    const pay=page.getByRole("dialog").filter({has:page.getByLabel("Monto CRC")});
    await pay.getByRole("button", { name: "Adelanto · ₡12.500,00" }).click();
    await expect(pay.getByLabel("Monto CRC")).toHaveValue("12500.00");
    await pay.getByLabel("Método").click();
    await page.getByRole("listbox").getByRole("option",{name:/SINPE/i}).click();
    await expect(pay.getByLabel("Método")).toHaveValue("sinpe_movil");
    await capture(page, "adelanto");
    await confirm(page, "Registrar pago");
    await expect(main.getByText("Abonado", { exact: true })).toBeVisible();
    await expect(main.getByText(/Adelanto para empezar/)).toContainText("Cubierto");
    await confirm(page, "Empezar producción");
    await expect(main.getByRole("button", { name: "Iniciar", exact: true })).toBeEnabled();
    await capture(page, "produccion");

    await main.getByText("Producto o actividad opcional").click();
    await main.getByRole("combobox", { name: "Producto", exact: true }).selectOption({ label: sized });
    await main.getByLabel("Actividad", { exact: true }).fill(activity);
    await main.getByRole("button", { name: "Iniciar", exact: true }).click();
    const indicator = page.getByRole("complementary", { name: "Tu cronómetro" });
    await expect(indicator).toContainText(orderNumber);
    await openSection(page, "Tiempo");
    await expect(page).toHaveURL(/\/tiempo$/);
    const timer = main.getByRole("timer", { name: "Tiempo trabajado" });
    await expect(timer).toBeVisible();
    await expect(timer).not.toHaveText("0:00:00");
    await main.getByRole("button", { name: "Pausar" }).click();
    await expect(indicator).toContainText("En pausa");
    const paused = await timer.innerText();
    await page.reload();
    await expect(main.getByRole("button", { name: "Reanudar" })).toBeEnabled();
    await expect(timer).toHaveText(paused);
    await expect(indicator).toContainText("En pausa");
    await capture(page, "pausa");
    await indicator.getByRole("button", {name:/^Cronómetro/}).click();
    await indicator.getByRole("link", {name:orderNumber}).click();
    await expect(page).toHaveURL("/tiempo?order=" + id);
    await expect(main.getByRole("heading", { name: "Historial de trabajo" })).toBeVisible();
    await expect(timer).toHaveText(paused);
    await main.getByRole("button", { name: "Reanudar" }).click();
    await expect(main.getByRole("button", { name: "Pausar" })).toBeEnabled();
    await confirm(page, "Finalizar", "Finalizar");
    await expect(main.locator("tbody tr").first()).toContainText("Finalizada");
    await page.reload();
    await expect(main.getByRole("button", { name: "Iniciar", exact: true })).toBeEnabled();
    await expect(indicator).toHaveCount(0);
    const row = main.locator("tbody tr").filter({ hasText: activity });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(sized);
    await expect(row).toContainText("Finalizada");
    await expect(row).toContainText("Pausas (1)");
    await expect(main.getByTestId("work-total")).not.toContainText("0:00:00");
    if (role === "admin") await expect(row).toContainText("₡3250.75 / hora");
    else expect(await page.content()).not.toMatch(/3250\.75|hourly_rate_applied/);
    await capture(page, "historial");

    await main.getByRole("link", { name: "Volver al pedido" }).click();
    await expect(main.getByRole("heading", { name: orderNumber })).toBeVisible();
    await expect(main.getByText("Pagos registrados (1)")).toBeVisible();
    await expect(main.getByRole("link",{name:/Envío o retiro|Historial de horas|Costeo/})).toHaveCount(0);
    await page.goto("/envios");
    await main.getByRole("combobox",{name:"Pedido para preparar entrega"}).selectOption(id);
    await expect(main.getByText(/Según la cotización/)).toBeVisible();
    await main.getByRole("button",{name:"Cambiar tipo de entrega"}).click();
    await expect(main.locator("select[name=delivery_type]")).toHaveValue("shipping");
    await main.getByRole("link",{name:/Volver al pedido · Regalo para Ana/}).click();
    await main.getByRole("link", { name: role === "admin" ? "Gastos del pedido" : "Mis gastos", exact: true }).click();
    await expect(page).toHaveURL("/gastos?order=" + id);
    await main.getByRole("link", { name: "Registrar gasto" }).click();
    await expect(page).toHaveURL("/gastos/nuevo?order=" + id);
    await expect(main.locator("select[name=order_id]")).toHaveValue(id);
    await main.locator("select[name=order_item_id]").selectOption({ label: sized });
    await main.getByText("Buscar otro pedido").click();
    const findOrder = main.getByRole("searchbox", {name:"Nombre del pedido, cliente o número"});
    await findOrder.fill("inexistente");
    await expect(main.getByText(/Sin coincidencias. Prueba con otro nombre/)).toBeVisible();
    await findOrder.fill("Regalo");
    await expect(main.getByText("Elige un pedido de la lista.")).toBeVisible();
    await findOrder.press("Enter");
    await expect(main.locator("select[name=order_id] option:checked")).toContainText("Regalo para Ana");
    await expect(main.locator("select[name=order_item_id] option:checked")).toContainText(sized);
    await capture(page, "gasto");
    await main.getByRole("link", { name: /Volver a (mis )?gastos del pedido/ }).click();
    await expect(page).toHaveURL("/gastos?order=" + id);
    await openSection(page, "Inicio");
    const agenda = main.getByRole("link", { name: new RegExp(customer) });
    await expect(agenda).toContainText("Regalo para Ana");
    await expect(agenda).toContainText(orderNumber);
    await expect(agenda).toContainText("En producción");
    await expect(agenda).toContainText("Entrega próxima");
    await capture(page, "taller");
    await main.getByRole("link", { name: "Cobrar", exact: true }).click();
    await expect(main.getByText("Saldo ₡12.500,00")).toBeVisible();
    await main.getByRole("link", { name: "Registrar pago" }).click();
    await expect(page).toHaveURL("/pedidos/" + id + "#pago");
    await expect(pay.getByLabel("Monto CRC")).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(pay).toHaveCount(0);
    await main.getByRole("link", {name:customer}).click();
    await expect(main.getByRole("link", {name:orderNumber})).toBeVisible();
    await main.getByRole("link",{name:"Nuevo pedido"}).click();
    await expect(main.locator("select[name=client_id] option:checked")).toHaveText(customer);
  });
}

for (const [width, role] of [[320, "member"], [1024, "admin"]] as const) {
  test(`Uso diario simulado · cronómetro sin tarifa · ${role} · ${width}`, async ({ page, request }) => {
    await login(page, width, role);
    await expect(await request.post(fixture + "/timer-state", { data: { standalone: true, can_start: false } })).toBeOK();
    await page.getByRole("main").getByRole("link", { name: "Cronómetro", exact: true }).click();
    await page.getByRole("link", { name: /María López/ }).click();
    await expect(page.getByText(/Falta configurar una tarifa válida/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeDisabled();
    await expect(page.getByText("Todavía no hay sesiones en este pedido.")).toBeVisible();
    const settings = page.getByRole("link", { name: "Configurar valor por hora" });
    if (role === "admin") await expect(settings).toHaveAttribute("href", "/configuracion#valor-hora");
    else {
      await expect(settings).toHaveCount(0);
      await expect(page.getByText(/Pide a la persona administradora/)).toBeVisible();
    }
    await capture(page, "sin-tarifa");
  });
}
