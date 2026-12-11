import { desc, eq } from "drizzle-orm";
import { ensureDbSchema, getDb } from "../../../db";
import { budgetYears, expenseEntries } from "../../../db/schema";

export async function GET() {
  try {
    await ensureDbSchema();
    const db = getDb();
    const entries = await db
      .select()
      .from(expenseEntries)
      .orderBy(desc(expenseEntries.createdAt), desc(expenseEntries.id));
    return Response.json({ entries });
  } catch (error) {
    return Response.json({ entries: [], error: error instanceof Error ? error.message : "No fue posible leer los gastos." });
  }
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as {
      month?: number;
      accountName?: string;
      amount?: number;
      note?: string;
      year?: number;
    };
    const year = Math.round(Number(payload.year) || 2026);
    const month = Number(payload.month);
    const amount = Math.round(Number(payload.amount));
    const accountName = payload.accountName?.trim() ?? "";
    const note = payload.note?.trim() ?? "";

    if (!Number.isInteger(year) || year < 2026 || !accountName || !Number.isInteger(month) || month < 0 || month > 11 || !Number.isFinite(amount) || amount <= 0) {
      return Response.json({ error: "Revisa el año, la cuenta, el mes y el monto." }, { status: 400 });
    }

    await ensureDbSchema();
    const db = getDb();
    const configuredYears = await db.select({ year: budgetYears.year, status: budgetYears.status }).from(budgetYears);
    const explicitActiveYear = configuredYears.find((item) => item.status === "active")?.year;
    const currentActiveYear = explicitActiveYear ?? (configuredYears.some((item) => item.year === 2026) ? null : 2026);
    if (year !== currentActiveYear) {
      return Response.json({ error: "El año está cerrado. Activa un período antes de registrar nuevos gastos." }, { status: 409 });
    }
    const [entry] = await db
      .insert(expenseEntries)
      .values({ year, month, accountName, amount, note })
      .returning();
    return Response.json({ entry }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "No fue posible guardar el gasto." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const payload = (await request.json()) as {
      id?: number;
      month?: number;
      accountName?: string;
      amount?: number;
      note?: string;
    };
    const id = Number(payload.id);
    const month = Number(payload.month);
    const amount = Math.round(Number(payload.amount));
    const accountName = payload.accountName?.trim() ?? "";
    const note = payload.note?.trim() ?? "";

    if (!Number.isInteger(id) || id <= 0 || !accountName || !Number.isInteger(month) || month < 0 || month > 11 || !Number.isFinite(amount) || amount <= 0) {
      return Response.json({ error: "Revisa el registro, la cuenta, el mes y el monto." }, { status: 400 });
    }

    await ensureDbSchema();
    const db = getDb();
    const [entry] = await db
      .update(expenseEntries)
      .set({ month, accountName, amount, note })
      .where(eq(expenseEntries.id, id))
      .returning();

    if (!entry) return Response.json({ error: "El registro ya no existe." }, { status: 404 });
    return Response.json({ entry });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "No fue posible editar el gasto." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const payload = (await request.json()) as { id?: number };
    const id = Number(payload.id);
    if (!Number.isInteger(id) || id <= 0) {
      return Response.json({ error: "El registro seleccionado no es válido." }, { status: 400 });
    }

    await ensureDbSchema();
    const db = getDb();
    const [deleted] = await db
      .delete(expenseEntries)
      .where(eq(expenseEntries.id, id))
      .returning({ id: expenseEntries.id });

    if (!deleted) return Response.json({ error: "El registro ya no existe." }, { status: 404 });
    return Response.json({ deletedId: deleted.id });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "No fue posible eliminar el gasto." }, { status: 500 });
  }
}
