import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export function getDb() {
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Configura la base de datos D1 antes de ejecutar la aplicación."
    );
  }

  return drizzle(env.DB, { schema });
}

export async function ensureDbSchema() {
  if (!env.DB) {
    throw new Error("Cloudflare D1 binding `DB` no está disponible.");
  }

  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS expense_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      account_name TEXT NOT NULL,
      amount INTEGER NOT NULL,
      note TEXT DEFAULT '' NOT NULL,
      created_by TEXT DEFAULT '' NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS budget_years (
      year INTEGER PRIMARY KEY NOT NULL,
      status TEXT DEFAULT 'draft' NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS budget_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      year INTEGER NOT NULL,
      code TEXT DEFAULT '' NOT NULL,
      name TEXT NOT NULL,
      group_name TEXT DEFAULT 'regular' NOT NULL,
      budget INTEGER DEFAULT 0 NOT NULL,
      sort_order INTEGER DEFAULT 0 NOT NULL
    )`),
    env.DB.prepare(
      "CREATE UNIQUE INDEX IF NOT EXISTS budget_accounts_year_name_idx ON budget_accounts (year, name)",
    ),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS monthly_overrides (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      account_name TEXT NOT NULL,
      amount INTEGER NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    env.DB.prepare(
      "CREATE UNIQUE INDEX IF NOT EXISTS monthly_overrides_year_account_month_idx ON monthly_overrides (year, account_name, month)",
    ),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS monthly_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      row_count INTEGER DEFAULT 0 NOT NULL,
      total_amount INTEGER DEFAULT 0 NOT NULL,
      imported_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    env.DB.prepare(
      "CREATE UNIQUE INDEX IF NOT EXISTS monthly_imports_year_month_idx ON monthly_imports (year, month)",
    ),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS monthly_import_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      import_id INTEGER NOT NULL,
      account_name TEXT NOT NULL,
      amount INTEGER NOT NULL
    )`),
    env.DB.prepare(
      "CREATE UNIQUE INDEX IF NOT EXISTS monthly_import_rows_import_account_idx ON monthly_import_rows (import_id, account_name)",
    ),
  ]);
}
