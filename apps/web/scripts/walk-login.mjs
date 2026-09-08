import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3000";
const browser = await chromium.launch({ headless: true, channel: "msedge" });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

const login = await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
const loginText = await page.locator("body").innerText();
const loginOk =
  login.status() === 200 &&
  loginText.includes("Ingresar con Google") &&
  !loginText.includes("ENOENT") &&
  !loginText.includes("Runtime Error");

await page.getByRole("button", { name: "Ingresar con Google" }).click();
await page.waitForTimeout(2500);
const after = new URL(page.url());

console.log(
  JSON.stringify({
    loginStatus: login.status(),
    loginOk,
    afterHost: after.hostname,
    afterPath: after.pathname,
    pageErrors: errors.slice(0, 3),
  }),
);

await browser.close();
if (!loginOk) process.exit(1);
