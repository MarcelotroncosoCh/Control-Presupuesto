import { and, asc, desc, eq } from "drizzle-orm";
import { ensureDbSchema, getDb } from "../../../db";
import { budgetAccounts, budgetYears } from "../../../db/schema";

type AccountPayload = {
  code?: string;
  name?: string;
  group?: string;
  budget?: number;
};

function normalizeAccounts(accounts: AccountPayload[]) {
  return accounts.map((account, index) => ({
    code: account.code?.trim() ?? "",
    name: account.name?.trim() ?? "",
    group:
      account.group === "salary" || account.group === "honorarios_obra"
        ? account.group
        : "regular",
    budget: Math.max(0, Math.round(Number(account.budget) || 0)),
    sortOrder: index,
  }));
}

export async function GET() {
  try {
    await ensureDbSchema();
    const db = getDb();
    const [years, accounts] = await Promise.all([
      db.select().from(budgetYears).orderBy(desc(budgetYears.year)),
      db.select().from(budgetAccounts).orderBy(asc(budgetAccounts.year), asc(budgetAccounts.sortOrder)),
    ]);

    const result = years.map((item) => ({
      year: item.year,
      status: item.status,
      accounts: accounts
        .filter((account) => account.year === item.year)
        .map((account) => ({
          code: account.code,
          name: account.name,
          budget: account.budget,
          months: Array(12).fill(0) as number[],
          spent: 0,
          group: account.group,
        })),
    }));
    const explicitActiveYear = years.find((item) => item.status === "active")?.year;
    const activeYear = explicitActiveYear ?? (years.some((item) => item.year === 2026) ? null : 2026);
    return Response.json({ years: result, activeYear });
  } catch (error) {
    return Response.json(
      { years: [], activeYear: 2026, error: error instanceof Error ? error.message : "No fue posible leer los años." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as {
      year?: number;
      accounts?: AccountPayload[];
      activateNow?: boolean;
    };
    const year = Math.round(Number(payload.year));
    const accounts = normalizeAccounts(Array.isArray(payload.accounts) ? payload.accounts : []);

    if (!Number.isInteger(year) || year < 2027 || year > 2200) {
      return Response.json({ error: "Ingresa un año válido desde 2027." }, { status: 400 });
    }
    if (accounts.length === 0 || accounts.some((account) => !account.name)) {
      return Response.json({ error: "El año debe incluir al menos una cuenta válida." }, { status: 400 });
    }

    await ensureDbSchema();
    const db = getDb();
    const existing = await db.select({ year: budgetYears.year }).from(budgetYears).where(eq(budgetYears.year, year));
    if (existing.length) {
      return Response.json({ error: `El año ${year} ya existe.` }, { status: 409 });
    }

    if (payload.activateNow) {
      await db.update(budgetYears).set({ status: "closed" }).where(eq(budgetYears.status, "active"));
      if (year !== 2026) {
        const defaultYear = await db.select({ year: budgetYears.year }).from(budgetYears).where(eq(budgetYears.year, 2026));
        if (!defaultYear.length) await db.insert(budgetYears).values({ year: 2026, status: "closed" });
      }
    }
    await db.insert(budgetYears).values({ year, status: payload.activateNow ? "active" : "draft" });
    await db.insert(budgetAccounts).values(accounts.map((account) => ({ year, ...account })));

    return Response.json({ year, status: payload.activateNow ? "active" : "draft" }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "No fue posible crear el año." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const payload = (await request.json()) as {
      year?: number;
      action?: "activate" | "close" | "save";
      accounts?: AccountPayload[];
    };
    const year = Math.round(Number(payload.year));
    if (!Number.isInteger(year) || year < 2026) {
      return Response.json({ error: "El año seleccionado no es válido." }, { status: 400 });
    }

    await ensureDbSchema();
    const db = getDb();
    const existing = await db.select({ year: budgetYears.year, status: budgetYears.status }).from(budgetYears).where(eq(budgetYears.year, year));

    if (payload.action === "close") {
      const isDefaultActiveYear = year === 2026 && !existing.length;
      if (!isDefaultActiveYear && existing[0]?.status !== "active") {
        return Response.json({ error: "Solo puedes cerrar el año que está activo." }, { status: 409 });
      }
      if (isDefaultActiveYear) {
        await db.insert(budgetYears).values({ year, status: "closed" });
      } else {
        await db.update(budgetYears).set({ status: "closed" }).where(eq(budgetYears.year, year));
        if (year !== 2026) {
          const defaultYear = await db.select({ year: budgetYears.year }).from(budgetYears).where(eq(budgetYears.year, 2026));
          if (!defaultYear.length) await db.insert(budgetYears).values({ year: 2026, status: "closed" });
        }
      }
      return Response.json({ year, status: "closed" });
    }

    if (!existing.length) return Response.json({ error: "El año ya no existe." }, { status: 404 });

    if (payload.action === "activate") {
      await db.update(budgetYears).set({ status: "closed" }).where(eq(budgetYears.status, "active"));
      if (year !== 2026) {
        const defaultYear = await db.select({ year: budgetYears.year }).from(budgetYears).where(eq(budgetYears.year, 2026));
        if (!defaultYear.length) await db.insert(budgetYears).values({ year: 2026, status: "closed" });
      }
      await db.update(budgetYears).set({ status: "active" }).where(eq(budgetYears.year, year));
      return Response.json({ year, status: "active" });
    }

    const accounts = normalizeAccounts(Array.isArray(payload.accounts) ? payload.accounts : []);
    if (!accounts.length || accounts.some((account) => !account.name)) {
      return Response.json({ error: "No hay cuentas válidas para actualizar." }, { status: 400 });
    }
    for (const account of accounts) {
      await db
        .update(budgetAccounts)
        .set({ budget: account.budget })
        .where(and(eq(budgetAccounts.year, year), eq(budgetAccounts.name, account.name)));
    }
    return Response.json({ year, status: "saved" });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "No fue posible actualizar el año." },
      { status: 500 },
    );
  }
}
