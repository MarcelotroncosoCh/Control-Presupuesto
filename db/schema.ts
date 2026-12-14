import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const expenseEntries = sqliteTable("expense_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  accountName: text("account_name").notNull(),
  amount: integer("amount").notNull(),
  note: text("note").notNull().default(""),
  createdBy: text("created_by").notNull().default(""),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const budgetYears = sqliteTable("budget_years", {
  year: integer("year").primaryKey(),
  status: text("status").notNull().default("draft"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const budgetAccounts = sqliteTable(
  "budget_accounts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    year: integer("year").notNull(),
    code: text("code").notNull().default(""),
    name: text("name").notNull(),
    group: text("group_name").notNull().default("regular"),
    budget: integer("budget").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    uniqueIndex("budget_accounts_year_name_idx").on(table.year, table.name),
  ],
);

export const monthlyOverrides = sqliteTable(
  "monthly_overrides",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    accountName: text("account_name").notNull(),
    amount: integer("amount").notNull(),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("monthly_overrides_year_account_month_idx").on(
      table.year,
      table.accountName,
      table.month,
    ),
  ],
);

export const monthlyImports = sqliteTable(
  "monthly_imports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    fileName: text("file_name").notNull(),
    rowCount: integer("row_count").notNull().default(0),
    totalAmount: integer("total_amount").notNull().default(0),
    importedAt: text("imported_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("monthly_imports_year_month_idx").on(table.year, table.month),
  ],
);

export const monthlyImportRows = sqliteTable(
  "monthly_import_rows",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    importId: integer("import_id").notNull(),
    accountName: text("account_name").notNull(),
    amount: integer("amount").notNull(),
  },
  (table) => [
    uniqueIndex("monthly_import_rows_import_account_idx").on(table.importId, table.accountName),
  ],
);
