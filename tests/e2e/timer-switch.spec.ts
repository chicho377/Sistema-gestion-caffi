import { expect, test, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:54329/test";
const first = "Bufanda de flores";
const second = "Manta de estrellas";
const firstId = "76000100-0000-4000-8000-000000000001";
const secondId = "76000100-0000-4000-8000-000000000003";

test.beforeEach(async ({ request }) => {
  await expect(await request.post(fixture + "/reset")).toBeOK();
});
test.afterEach(async ({ request }) => {
  await expect(await request.post(fixture + "/reset")).toBeOK();
});

async function checkLayout(page: Page, state: string) {
  const width = page.viewportSize()!.width;
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
  expect(await page.evaluate(() => document.documentElement.scrollWidth), state).toBeLessThanOrEqual(width);
  await page.screenshot({path: `test-results/timer-${state}-${width}.png`, fullPage: true, animations: "disabled"});
}

for (const [width, role] of [[320, "member"], [768, "member"], [1440, "admin"]] as const) {
  test(`Cronómetros simulados · alternar dos encargos de una cliente · ${role} · ${width}`, async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({width, height: 900});
    await page.goto("/login");
    await page.getByLabel("Correo electrónico").fill(role + "@example.test");
    await page.getByLabel("Contraseña", {exact: true}).fill("Test-password-123!");
    await page.getByRole("button", {name: "Entrar a mi espacio"}).click();
    await expect(page.getByRole("heading", {name: "Mi taller"})).toBeVisible({timeout: 20_000});
    await expect(await request.post(fixture + "/timer-state", {
      data: {standalone: true, multiple: true, can_start: true},
    })).toBeOK();
    await page.goto("/tiempo");
    const main = page.getByRole("main");
    const indicator = main.getByRole("complementary", {name: "Tu cronómetro"});
    const timer = main.getByRole("timer", {name: "Tiempo trabajado"});
    const picker = main.getByRole("combobox", {name: "Pedido para control de horas"});
    const button = (name: string) => main.getByRole("button", {name, exact: true});

    await expect(picker.locator("option").nth(1)).toHaveText(/^Bufanda de flores · María López · PED-2026-00123/);
    await main.getByRole("link", {name: /Bufanda de flores/}).click();
    await expect(main.getByRole("heading", {name: first})).toBeVisible();
    await main.getByLabel("Actividad", {exact: true}).first().fill("Flecos");
    await button("Iniciar").click();
    await expect(indicator).toContainText(first);
    await expect(timer).toBeVisible();
    await expect(timer).not.toHaveText("0:00:00");
    await picker.selectOption(secondId);
    await expect(main.getByRole("heading", {name: second})).toBeVisible();
    await expect(button("Iniciar")).toHaveCount(0);
    await button("Pausar " + first).click();
    await expect(indicator).toContainText("En pausa");
    await button("Iniciar").click();
    await expect(indicator).toContainText(second);
    await picker.selectOption(firstId);
    await expect(main.getByRole("heading", {name: first})).toBeVisible();
    await expect(button("Reanudar")).toBeDisabled();
    await expect(button("Finalizar")).toBeEnabled();
    await expect(button("Iniciar")).toHaveCount(0);
    const saved = await timer.innerText();
    expect(saved).not.toBe("0:00:00");
    await checkLayout(page, "switch");
    await button("Pausar " + second).click();
    await expect(indicator).toContainText("2 pedidos en pausa");
    await expect(timer).toHaveText(saved);
    await page.reload();
    await expect(button("Reanudar")).toBeEnabled();
    await expect(timer).toHaveText(saved);
    await indicator.getByRole("link").click();
    await expect(page).toHaveURL("/tiempo");
    const paused = main.getByRole("region", {name: "Mis pedidos en pausa"});
    await expect(paused.getByRole("button", {name: /Reanudar/})).toHaveCount(2);
    await expect(paused.getByRole("link", {name: /Flecos/})).toContainText(saved);
    await checkLayout(page, "paused");

    // The older session must take priority over the newer paused one after a reload.
    await paused.getByRole("button", {name: /Reanudar Bufanda/}).click();
    await expect(indicator).toContainText("Trabajando");
    await page.reload();
    await expect(indicator).toContainText(first);
    await expect(indicator).toContainText("María López · PED-2026-00123");
    await expect(paused).toContainText(second);
    await expect(paused.getByRole("button", {name: /Reanudar/})).toHaveCount(0);
    await checkLayout(page, "resumed");
    await indicator.getByRole("link").click();
    await expect(page).toHaveURL("/tiempo?order=" + firstId);
    await button("Finalizar").click();
    await page.getByRole("dialog").getByRole("button", {name: "Finalizar"}).click();
    await expect(indicator).toContainText(second);
    await expect(indicator).toContainText("En pausa");
    await expect(main.locator("tbody tr")).toHaveCount(1);
    await expect(main.locator("tbody tr")).toContainText("Flecos");
    await expect(main.locator("tbody tr")).toContainText("Pausas (1)");
    await expect(main.locator("tbody tr")).toContainText("Finalizada");
    if (role === "member") expect(await page.content()).not.toMatch(/3250\.75|hourly_rate_applied/);
    await page.waitForLoadState("networkidle");
  });
}
