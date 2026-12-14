export type BudgetGroup = "salary" | "regular" | "honorarios_obra";

export type BudgetAccount = {
  code: string;
  name: string;
  budget: number;
  months: number[];
  spent: number;
  group: BudgetGroup;
};

export type BudgetYear = {
  year: number;
  status: "draft" | "active" | "closed";
  accounts: BudgetAccount[];
};

export type ExpenseEntry = {
  id: number;
  year: number;
  month: number;
  accountName: string;
  amount: number;
  note: string;
  createdAt: string;
};

export type MonthlyOverride = {
  id: number;
  year: number;
  month: number;
  accountName: string;
  amount: number;
  updatedAt: string;
};

export type MonthlyImport = {
  id: number;
  year: number;
  month: number;
  fileName: string;
  rowCount: number;
  totalAmount: number;
  importedAt: string;
};

export function customYearsToHistory(years: BudgetYear[]) {
  return Object.fromEntries(
    years
      .filter((item) => item.accounts.length > 0)
      .map((item) => [String(item.year), item.accounts]),
  ) as Record<string, BudgetAccount[]>;
}

export function getYearStatus(year: number, customYears: BudgetYear[], activeYear: number | null) {
  const custom = customYears.find((item) => item.year === year);
  if (custom) return custom.status;
  return year === activeYear ? "active" : "closed";
}
