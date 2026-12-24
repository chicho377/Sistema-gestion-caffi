import { expect, test, type Page } from "@playwright/test";

const base = "http://127.0.0.1:54329/test";

test.beforeEach(async ({request}) => {
  await request.post(base + "/reset");
});
test.afterEach(async ({request}) => {
  await request.post(base + "/reset");
});

async function login(page:Page, width:number, role="admin") {
  await page.setViewportSize({width, height:850});
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(role+"@example.test");
  await page.getByLabel("Contraseña",{exact:true}).fill("Test-password-123!");
  await page.getByRole("button",{name:"Entrar a mi espacio"}).click();
  await expect(page.getByRole("heading",{name:"Mi taller"})).toBeVisible({timeout:20000});
}

async function layout(page:Page, name:string) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:"test-results/filters-"+name+"-"+page.viewportSize()!.width+".png"});
}

for(const width of [320,375,768,1024,1440]) {
  test("Filtrado automático de pedidos · "+width,async({page})=>{
    await login(page,width,width>768?"admin":"member");
    await page.goto("/pedidos?mode=collect&client=76000100-0000-4000-8000-000000000001&page=2");
    const form=page.getByRole("search",{name:"Filtros"});
    const q=form.getByRole("searchbox");
    await expect(form.getByRole("button")).toHaveCount(0);
    await q.fill("so");
    await expect(page).toHaveURL(url=>url.searchParams.get("q")==="so");
    await expect(q).toBeFocused();
    await q.pressSequentially("fía");
    await form.getByRole("combobox").selectOption("ready");
    await expect(page).toHaveURL(url=>url.searchParams.get("state")==="ready" &&
      url.searchParams.get("q")==="sofía" && url.searchParams.get("mode")==="collect" &&
      !!url.searchParams.get("client") && !url.searchParams.has("page"));
    await expect(q).toHaveValue("sofía");
    await page.reload();
    await expect(q).toHaveValue("sofía");
    await expect(form.getByRole("combobox")).toHaveValue("ready");
    await layout(page,"pedidos");
    await page.getByRole("link",{name:"Quitar filtros"}).click();
    await expect(q).toHaveValue("");
    await expect(form.getByRole("combobox")).toHaveValue("all");
    await expect(page).toHaveURL("/pedidos");
  });
}

test("Filtrar al teclear, combinar estado y limpiar sin perder foco",async({page,request})=>{
  await login(page,375,"member");
  for(const [name,is_active] of [["Sara",true],["Sara María",false],["Lucía",true]]) {
    await request.post(base+"/daily-client",{data:{id:crypto.randomUUID(),name,is_active}});
  }
  await page.goto("/clientes");
  const rows=page.locator("tbody tr");
  const input=page.getByRole("searchbox");
  await expect(rows).toHaveCount(3);
  await input.fill("Sara");
  await expect(rows).toHaveCount(2);
  await expect(input).toBeFocused();
  await page.getByRole("combobox",{name:"Estado"}).selectOption("inactive");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Sara María");
  await input.fill("Sin coincidencia");
  await expect(page.getByRole("heading",{name:"Sin coincidencias"})).toBeVisible();
  await input.clear();
  await expect(rows).toHaveCount(1);
  await page.getByRole("combobox",{name:"Estado"}).selectOption("all");
  await expect(rows).toHaveCount(3);
  const client=page.getByRole("button",{name:"Detalles de Lucía"});
  await expect(client).toHaveAttribute("aria-expanded","false");
  await client.click();
  await expect(rows.filter({hasText:"Lucía"}).getByRole("link",{name:"Nuevo pedido"})).toBeVisible();
  await layout(page,"clientes");
  await client.click();
  await expect(client).toHaveAttribute("aria-expanded","false");
});

test("Reporte y resumen: período, rango completo y exportaciones",async({page})=>{
  await login(page,320);
  await page.goto("/dashboard?view=summary");
  const filters=page.getByRole("search");
  const period=filters.getByRole("combobox",{name:"Período",exact:true});
  await period.selectOption("today");
  await expect(page).toHaveURL(url=>url.searchParams.get("period")==="today" && url.searchParams.get("view")==="summary");
  await period.selectOption("custom");
  await filters.getByLabel("Desde").fill("2026-05-01");
  await expect(filters.getByText(/Elige las dos fechas/)).toBeVisible();
  await filters.getByLabel("Hasta").fill("2026-04-01");
  await expect(filters.getByText(/La fecha final/)).toBeVisible();
  await filters.getByLabel("Hasta").fill("2026-05-31");
  await expect(page).toHaveURL(url=>url.searchParams.get("period")==="custom" && url.searchParams.get("to")==="2026-05-31");
  await layout(page,"resumen");
  await period.selectOption("week");
  await expect(filters.getByLabel("Desde")).toBeHidden();
  await expect(page).toHaveURL(url=>!url.searchParams.has("from") && url.searchParams.get("period")==="week");
  await page.goto("/reportes?kind=orders&page=3");
  await filters.getByRole("combobox",{name:"Reporte",exact:true}).selectOption("cash");
  await filters.getByLabel("Fuente").selectOption("payments");
  await filters.getByRole("searchbox",{name:/Buscar pedido/}).fill("Sofía");
  await expect(page).toHaveURL(url=>url.searchParams.get("kind")==="cash" && url.searchParams.get("source")==="payments"
    && url.searchParams.get("q")==="Sofía" && !url.searchParams.has("page"));
  await expect(page.getByRole("link",{name:"Excel"})).toHaveAttribute("href",/q=Sof%C3%ADa/);
  await expect(page.getByRole("link",{name:"PDF"})).toHaveAttribute("href",/source=payments/);
  await layout(page,"reporte");
  await period.selectOption("custom");
  await expect(filters.getByText(/Elige las dos fechas/)).toBeVisible();
  await expect(page.getByRole("link",{name:"Excel"})).toBeHidden();
  await period.selectOption("month");
  await expect(page.getByRole("link",{name:"Excel"})).toBeVisible();
});

test("Búsqueda en inventario, ingresos, gastos y sus categorías",async({page})=>{
  test.setTimeout(75000);
  await login(page,768);
  for(const path of ["inventario","ingresos-manuales","gastos","categorias-gastos"]) {
    await page.goto("/"+path+"?page=3");
    const form=page.getByRole("search");
    const query=form.getByRole("searchbox");
    await query.fill("hilo");
    await expect(page).toHaveURL(url=>url.searchParams.get("q")==="hilo" && !url.searchParams.has("page"));
    await expect(query).toBeFocused();
    if(path==="ingresos-manuales" || path==="gastos") {
      await form.getByLabel("Estado").selectOption("voided");
      await expect(page).toHaveURL(url=>url.searchParams.get("status")==="voided" && url.searchParams.get("q")==="hilo");
    }
    await layout(page,path);
  }
});

test.describe("Selección táctil",()=>{
  test.use({hasTouch:true,isMobile:true});
  test("Al tocar un estado se actualiza el listado sin botón intermedio",async({page})=>{
    await login(page,375,"member");
    await page.goto("/pedidos");
    const field=page.getByRole("combobox",{name:"Estado"});
    await field.tap();
    const sheet=page.getByRole("dialog",{name:"Estado"});
    await expect(sheet).toBeVisible();
    await sheet.getByRole("option",{name:"Listo",exact:true}).tap();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(url=>url.searchParams.get("state")==="ready");
    await expect(field).toHaveValue("ready");
    await field.tap();
    await page.getByRole("button",{name:"Cerrar opciones"}).tap();
    await expect(field).toHaveValue("ready");
    await field.focus();
    await field.press("Enter");
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(field).toBeFocused();
  });
});
