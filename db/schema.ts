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
