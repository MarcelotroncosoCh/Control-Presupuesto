import { and, asc, eq } from "drizzle-orm";
import { ensureDbSchema, getDb } from "../../../db";
import { monthlyOverrides } from "../../../db/schema";

type OverridePayload = {
  year?: number;
  month?: number;
  accountName?: string;
  amount?: number;
};

function normalize(payload: OverridePayload) {
  return {
    year: Math.round(Number(payload.year)),
    month: Math.round(Number(payload.month)),
    accountName: payload.accountName?.trim() ?? "",
    amount: Math.max(0, Math.round(Number(payload.amount) || 0)),
  };
}

function isValid(value: ReturnType<typeof normalize>) {
  return Number.isInteger(value.year) && value.year >= 2024 && value.year <= 2200 &&
    Number.isInteger(value.month) && value.month >= 0 && value.month <= 11 &&
    Boolean(value.accountName) && Number.isFinite(value.amount);
}

export async function GET() {
  try {
    await ensureDbSchema();
    const db = getDb();
    const overrides = await db
      .select()
      .from(monthlyOverrides)
      .orderBy(asc(monthlyOverrides.year), asc(monthlyOverrides.accountName), asc(monthlyOverrides.month));
    return Response.json({ overrides });
  } catch (error) {
    return Response.json(
      { overrides: [], error: error instanceof Error ? error.message : "No fue posible leer las correcciones." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const value = normalize((await request.json()) as OverridePayload);
    if (!isValid(value)) {
      return Response.json({ error: "Revisa el año, la cuenta, el mes y el monto." }, { status: 400 });
    }

    await ensureDbSchema();
    const db = getDb();
    const [override] = await db
      .insert(monthlyOverrides)
      .values(value)
      .onConflictDoUpdate({
        target: [monthlyOverrides.year, monthlyOverrides.accountName, monthlyOverrides.month],
        set: { amount: value.amount, updatedAt: new Date().toISOString() },
      })
      .returning();
    return Response.json({ override });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "No fue posible guardar la corrección." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const value = normalize((await request.json()) as OverridePayload);
    if (!isValid(value)) {
      return Response.json({ error: "La corrección seleccionada no es válida." }, { status: 400 });
    }

    await ensureDbSchema();
    const db = getDb();
    await db
      .delete(monthlyOverrides)
      .where(and(
        eq(monthlyOverrides.year, value.year),
        eq(monthlyOverrides.accountName, value.accountName),
        eq(monthlyOverrides.month, value.month),
      ));
    return Response.json({ restored: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "No fue posible restaurar el monto original." },
      { status: 500 },
    );
  }
}
