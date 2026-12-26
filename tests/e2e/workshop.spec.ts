import { test, expect, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:54329/test/";
const first = "41000000-0000-4000-8000-000000000001";
const catalog = "41000000-0000-4000-8000-000000000008";
const widths = [320, 375, 768, 1024, 1440];
test.beforeEach(async ({request})=>{
  await request.post(fixture+"reset");
  await request.post(fixture+"workshop");
});
test.afterEach(async ({request})=>{ await request.post(fixture+"reset"); });

async function signIn(page:Page,role:string) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(role+"@example.test");
  await page.getByLabel("Contraseña",{exact:true}).fill("Test-password-123!");
  await page.getByRole("button",{name:"Entrar a mi espacio"}).click();
  await expect(page).toHaveURL(/dashboard/);
}

async function review(page:Page,role:string,name:string) {
  if(role==="member") expect(await page.content()).not.toMatch(/982\.12345678|19\.1234|38\.51464536|173\.31590412|Costo de referencia|Costo unitario|Valor en inventario/);
  for (const width of widths) {
    await page.setViewportSize({width,height:860});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" "+width).toBe(true);
    if (role==="admin" && [320,375,1024].includes(width)) {
      await page.screenshot({path:"test-results/workshop-"+name+"-"+width+".png"});
    }
  }
  await page.setViewportSize({width:375,height:840});
}

test("Taller · crear un material dentro de una compra conserva las líneas y el borrador", async ({page})=>{
  await signIn(page,"admin");
  await page.setViewportSize({width:320,height:800});
  await page.goto("/inventario/nueva?material="+first);
  await page.getByLabel("Procedencia / factura").fill("Compra de prueba");
  await page.getByLabel("Cantidad en gramos").fill("12,5");
  await page.getByLabel("Total del material").fill("1250");
  await page.getByRole("button",{name:"Otro material"}).click();
  await page.getByRole("button",{name:"Crear material"}).last().click();
  const dialog=page.getByRole("dialog",{name:"Crear material"});
  await dialog.getByLabel("Nombre *").fill("Hilo azul");
  await dialog.getByLabel("Código *").fill("AZ20");
  await dialog.getByLabel("Categoría *").fill("Hilos");
  await dialog.getByLabel("Unidad de medida *").fill("metros");
  await dialog.getByLabel("Stock mínimo *").fill("5");
  await dialog.getByRole("button",{name:"Guardar",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("select[name=material_id]").last().locator("option:checked")).toContainText("Hilo azul");
  await expect(page.getByLabel("Cantidad en metros")).toBeVisible();
  await expect(page.getByLabel("Procedencia / factura")).toHaveValue("Compra de prueba");
  await expect(page.getByLabel("Cantidad en gramos")).toHaveValue("12.5");
  await expect(page.getByLabel("Total del material").first()).toHaveValue("1250");
  await expect(page.getByText("₡1.250,00")).toHaveCount(0);
  await page.getByLabel("Cantidad en metros").fill("2");
  await page.getByLabel("Total del material").last().fill("50");
  await expect(page.getByText("₡1.300,00")).toBeVisible();
  await page.getByRole("button",{name:"Guardar entrada"}).click();
  await expect(page.getByText("¿Guardar esta compra?")).toBeVisible();
  await page.getByRole("button",{name:"Revisar"}).click();
  await expect(page.locator("select[name=material_id]").first()).toHaveValue(first);
});

for(const role of ["admin","member"]){
  test("Taller · consulta, uso y devolución por material · "+role,async({page})=>{
    test.setTimeout(90000);
    await signIn(page,role);
    await page.setViewportSize({width:375,height:840});
    await page.goto("/inventario");
    await expect(page.locator("tbody tr")).toHaveCount(3);
    await expect(page.getByRole("link",{name:"Registrar entrada"})).toHaveCount(role==="admin"?1:0);
    await review(page,role,"inventory");
    await page.getByRole("combobox",{name:"Existencias"}).click();
    await page.getByRole("listbox").getByRole("option",{name:"En el mínimo o por debajo"}).click();
    await expect(page.locator("tbody tr")).toHaveCount(2);
    await page.getByRole("searchbox").fill("rosa");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await page.getByRole("button",{name:"Detalles de Algodón rosa"}).click();
    await page.getByRole("link",{name:"Ver historial"}).click();
    await expect(page.getByRole("heading",{name:"Movimientos",exact:true})).toBeVisible();
    await review(page,role,"history");
    await page.getByRole("button",{name:/Detalles de Consumo/}).click();
    await page.locator("tbody").getByRole("link",{name:"Devolver"}).click();
    await expect(page.getByRole("heading",{name:"Consumos y devoluciones"})).toBeVisible({timeout:20000});
    await expect(page).toHaveURL(url=>url.searchParams.get("action")==="return" && !!url.searchParams.get("source"));
    await expect(page.getByRole("combobox",{name:"Material",exact:true})).toHaveValue(first);
    await page.getByRole("button",{name:"Devolver todo"}).click();
    await expect(page.locator("input[name=quantity]")).toHaveValue(/^4[.,]5$/);
    await expect(page.getByRole("button",{name:"Registrar devolución"})).toBeVisible();
    await review(page,role,"return");
    await page.goto("/inventario/operaciones?material="+first);
    await expect(page.getByRole("combobox",{name:"Material",exact:true})).toHaveValue(first);
    await expect(page.getByRole("button",{name:"Registrar consumo"})).toBeVisible();
    await expect(page.getByLabel("Pieza (opcional)")).toHaveCount(0);
    await page.getByRole("combobox",{name:"Pedido",exact:true}).selectOption({index:1});
    await expect(page.getByLabel("Pieza (opcional)")).toBeVisible();
    await page.locator("input[name=quantity]").fill("30");
    await expect(page.getByText(/Stock insuficiente/)).toBeVisible();
    await page.locator("input[name=quantity]").fill("2,5");
    await expect(page.getByText(/Quedaría/)).toContainText("23 gramos");
    await expect(page.getByText(/Stock insuficiente/)).toHaveCount(0);
    await expect(page.getByText("Ajustes y correcciones",{exact:true})).toHaveCount(role==="admin"?1:0);
    await review(page,role,"use");
  });

  test("Taller · catálogo, categoría, edición y entrada · "+role,async({page})=>{
    test.setTimeout(90000);
    await signIn(page,role);
    await page.setViewportSize({width:375,height:840});
    await page.goto("/productos?category="+catalog);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByRole("combobox",{name:"Categoría"})).toHaveValue(catalog);
    await page.getByRole("combobox",{name:"Categoría"}).selectOption("");
    await expect(page.locator("tbody tr")).toHaveCount(2);
    await review(page,role,"products");
    await page.getByRole("button",{name:"Detalles de Conejito"}).click();
    await page.getByRole("link",{name:"Ver / editar"}).click();
    await page.getByRole("button",{name:"Editar producto"}).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await review(page,role,"edit");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/materiales");
    await expect(page.getByRole("button",{name:"Detalles de Algodón rosa"})).toContainText("25,5 gramos");
    await review(page,role,"materials");
    await page.getByRole("button",{name:"Detalles de Algodón rosa"}).click();
    await page.getByRole("link",{name:"Ver / editar"}).click();
    await expect(page.getByRole("heading",{name:"Algodón rosa"})).toBeVisible();
    await review(page,role,"sheet");
    const add=page.getByRole("link",{name:"Agregar existencias"});
    if(role==="member") {
      await expect(add).toHaveCount(0);
      return;
    }
    await add.click();
    await expect(page.locator("select[name=material_id]")).toHaveValue(first);
    await expect(page.getByLabel("Cantidad en gramos")).toBeVisible();
    await review(page,role,"entry");
    await page.getByRole("button",{name:"Elegir gasto"}).click();
    const dialog=page.getByRole("dialog");
    await expect(dialog.getByRole("button",{name:/Mensajería/})).toBeDisabled();
    await dialog.getByLabel("Buscar gasto").fill("lana");
    await expect(dialog.getByRole("button",{name:/Mensajería/})).toHaveCount(0);
    await dialog.getByRole("button",{name:/Compra de lanas/}).click();
    await expect(page.getByRole("button",{name:"Cambiar gasto"})).toBeVisible();
    await page.getByRole("radio",{name:"Saldo inicial"}).check();
    await expect(page.getByLabel("Motivo del saldo inicial")).toBeVisible();
    await page.goto("/inventario/recepciones");
    await expect(page.getByRole("heading",{name:"Historial de entradas"})).toBeVisible();
    await review(page,role,"receipts");
    await page.goto("/inventario/recepciones/41000000-0000-4000-8000-000000000010");
    await expect(page.getByText(/Total en colones/)).toContainText("₡3.000,00");
    await review(page,role,"receipt-detail");
  });
}
