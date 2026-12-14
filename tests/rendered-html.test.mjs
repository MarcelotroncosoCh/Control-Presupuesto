import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("includes the annual budget administration workflow", async () => {
  const [configuration, dashboard, detail] = await Promise.all([
    readFile(new URL("../app/configuracion/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/detalle-mensual/page.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(configuration, /Crear nuevo año/);
  assert.match(configuration, /Copiar cuentas desde/);
  assert.match(configuration, /En preparación/);
  assert.match(configuration, /Activar año/);
  assert.match(configuration, /Cerrar año/);
  assert.match(configuration, /action: "close"/);
  assert.match(dashboard, /customYearsToHistory/);
  assert.match(detail, /customYearsToHistory/);
  assert.match(dashboard, /year: Number\(year\)/);
  assert.match(detail, /year: Number\(year\)/);
});

test("persists configurable years and budgets in D1", async () => {
  const [schema, migration, budgetRoute, database] = await Promise.all([
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/0001_brown_starjammers.sql", import.meta.url), "utf8"),
    readFile(new URL("../app/api/budgets/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/index.ts", import.meta.url), "utf8"),
  ]);

  assert.match(schema, /budgetYears/);
  assert.match(schema, /budgetAccounts/);
  assert.match(migration, /CREATE TABLE `budget_years`/);
  assert.match(migration, /CREATE TABLE `budget_accounts`/);
  assert.match(budgetRoute, /"draft"/);
  assert.match(budgetRoute, /action === "activate"/);
  assert.match(budgetRoute, /action === "close"/);
  assert.match(budgetRoute, /status: "closed"/);
  assert.match(database, /CREATE TABLE IF NOT EXISTS budget_years/);
});

test("blocks new expenses after the active year is closed", async () => {
  const expensesRoute = await readFile(new URL("../app/api/expenses/route.ts", import.meta.url), "utf8");

  assert.match(expensesRoute, /currentActiveYear/);
  assert.match(expensesRoute, /El año está cerrado/);
  assert.match(expensesRoute, /status: 409/);
});

test("allows persistent corrections to imported monthly amounts", async () => {
  const [detail, dashboard, route, migration] = await Promise.all([
    readFile(new URL("../app/detalle-mensual/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/monthly-overrides/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/0002_deep_iron_monger.sql", import.meta.url), "utf8"),
  ]);

  assert.match(detail, /Editar monto cargado/);
  assert.match(detail, /Restaurar original/);
  assert.match(detail, /\/api\/monthly-overrides/);
  assert.match(dashboard, /override\.amount/);
  assert.match(route, /onConflictDoUpdate/);
  assert.match(migration, /CREATE TABLE `monthly_overrides`/);
  assert.match(migration, /monthly_overrides_year_account_month_idx/);
});

test("exports the dashboard accounts as a PDF report", async () => {
  const [dashboard, exportsFile] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/export-files.ts", import.meta.url), "utf8"),
  ]);

  assert.match(dashboard, /Exportar PDF/);
  assert.match(dashboard, /exportAccountsPdf/);
  assert.match(exportsFile, /export function exportAccountsPdf/);
  assert.match(exportsFile, /reporte-cuentas-\$\{year\}\.pdf/);
  assert.match(exportsFile, /Presupuesto asignado/);
});

test("compares controlled budget against controlled spending by year", async () => {
  const dashboard = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");

  assert.match(dashboard, /item\.group !== "honorarios_obra"/);
  assert.match(dashboard, /Presupuesto bajo control comparado con gasto bajo control acumulado/);
  assert.match(dashboard, /Presupuesto bajo control/);
  assert.match(dashboard, /Gastado bajo control/);
});

test("imports monthly account analysis with preview and duplicate protection", async () => {
  const [detail, parser, route, schema, migration] = await Promise.all([
    readFile(new URL("../app/detalle-mensual/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/import-analysis.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/imports/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/0003_brainy_crusher_hogan.sql", import.meta.url), "utf8"),
  ]);

  assert.match(detail, /Importar análisis de cuenta/);
  assert.match(detail, /Cargo a honorarios obra queda manual/);
  assert.match(detail, /Reemplazar mes/);
  assert.match(parser, /310101001/);
  assert.match(parser, /310402002/);
  assert.match(parser, /Math\.abs/);
  assert.match(route, /group !== "honorarios_obra"/);
  assert.match(route, /requiresReplace/);
  assert.match(route, /sourceAmount/);
  assert.match(schema, /monthlyImports/);
  assert.match(schema, /monthlyImportRows/);
  assert.match(migration, /CREATE TABLE `monthly_imports`/);
  assert.match(migration, /monthly_imports_year_month_idx/);
});
