import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { budgetHistory } from "../../budget-data";
import { ensureDbSchema, getDb } from "../../../db";
import {
  budgetAccounts,
  budgetYears,
  monthlyImportRows,
  monthlyImports,
  monthlyOverrides,
} from "../../../db/schema";

type ImportRowPayload = {
  code?: string;
  sourceName?: string;
  sourceAmount?: number;
  amount?: number;
};

const staticHistory = budgetHistory as unknown as Record<string, readonly {
  code: string;
  name: string;
  group: string;
  months: readonly number[];
}[]>;

function isImportableCode(code: string) {
  const value = Number(code);
  return /^\d+$/.test(code) && value >= 310101001 && value <= 310402002;
}

async function activeYear() {
  const db = getDb();
  const configured = await db.select({ year: budgetYears.year, status: budgetYears.status }).from(budgetYears);
  const explicit = configured.find((item) => item.status === "active")?.year;
  return explicit ?? (configured.some((item) => item.year === 2026) ? null : 2026);
}

async function importableAccounts(year: number) {
  const db = getDb();
  const configured = await db
    .select({ code: budgetAccounts.code, name: budgetAccounts.name, group: budgetAccounts.group })
    .from(budgetAccounts)
    .where(eq(budgetAccounts.year, year))
    .orderBy(asc(budgetAccounts.sortOrder));
  const source = configured.length
    ? configured.map((item) => ({ ...item, months: Array(12).fill(0) as number[] }))
    : [...(staticHistory[String(year)] ?? [])];
  return source.filter((item) => isImportableCode(item.code) && item.group !== "salary" && item.group !== "honorarios_obra");
}

export async function GET() {
  try {
    await ensureDbSchema();
    const imports = await getDb().select().from(monthlyImports).orderBy(asc(monthlyImports.year), asc(monthlyImports.month));
    return Response.json({ imports });
  } catch (error) {
    return Response.json(
      { imports: [], error: error instanceof Error ? error.message : "No fue posible leer las importaciones." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as {
      year?: number;
      month?: number;
      fileName?: string;
      replace?: boolean;
      rows?: ImportRowPayload[];
    };
    const year = Math.round(Number(payload.year));
    const month = Math.round(Number(payload.month));
    const fileName = payload.fileName?.trim().slice(0, 255) ?? "";
    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    if (!Number.isInteger(year) || year < 2026 || year > 2200 || !Number.isInteger(month) || month < 0 || month > 11 || !fileName || !rows.length) {
      return Response.json({ error: "El archivo, el período o sus filas no son válidos." }, { status: 400 });
    }

    await ensureDbSchema();
    if (year !== await activeYear()) {
      return Response.json({ error: "El año está cerrado. Solo puedes importar gastos al año activo." }, { status: 409 });
    }

    const accounts = await importableAccounts(year);
    const accountByCode = new Map(accounts.map((account) => [account.code, account]));
    const duplicateCode = rows.map((row) => String(row.code ?? "").trim())
      .find((code, index, values) => values.indexOf(code) !== index);
    if (duplicateCode) {
      return Response.json({ error: `El código ${duplicateCode} aparece más de una vez en el archivo.` }, { status: 400 });
    }
    const matched = rows.map((row) => {
      const code = String(row.code ?? "").trim();
      const account = accountByCode.get(code);
      if (!account) return null;
      const amount = Math.abs(Math.round(Number(row.sourceAmount)));
      if (!Number.isFinite(amount)) throw new Error(`El total de la cuenta ${code} no es válido.`);
      return { code, accountName: account.name, amount };
    }).filter((item): item is { code: string; accountName: string; amount: number } => Boolean(item));

    if (!matched.length) {
      return Response.json({ error: "Ninguna cuenta del archivo coincide con las cuentas importables del año." }, { status: 400 });
    }

    const db = getDb();
    const accountNames = accounts.map((item) => item.name);
    const [existingImport] = await db
      .select()
      .from(monthlyImports)
      .where(and(eq(monthlyImports.year, year), eq(monthlyImports.month, month)));
    const existingOverrides = accountNames.length
      ? await db.select({ accountName: monthlyOverrides.accountName }).from(monthlyOverrides).where(and(
          eq(monthlyOverrides.year, year),
          eq(monthlyOverrides.month, month),
          inArray(monthlyOverrides.accountName, accountNames),
        ))
      : [];
    const baseHasValues = accounts.some((account) => Number(account.months[month] ?? 0) !== 0);
    if (!payload.replace && (existingImport || existingOverrides.length || baseHasValues)) {
      return Response.json({
        error: "Este mes ya contiene montos cargados. Revísalo antes de reemplazarlo.",
        requiresReplace: true,
      }, { status: 409 });
    }

    const previousRows = existingImport
      ? await db.select().from(monthlyImportRows).where(eq(monthlyImportRows.importId, existingImport.id))
      : [];
    const incomingNames = new Set(matched.map((item) => item.accountName));
    const removedNames = previousRows.map((item) => item.accountName).filter((name) => !incomingNames.has(name));
    const overrideValues = [
      ...matched.map((item) => ({ year, month, accountName: item.accountName, amount: item.amount })),
      ...removedNames.map((accountName) => ({ year, month, accountName, amount: 0 })),
    ];
    if (overrideValues.length) {
      await db.insert(monthlyOverrides).values(overrideValues).onConflictDoUpdate({
        target: [monthlyOverrides.year, monthlyOverrides.accountName, monthlyOverrides.month],
        set: { amount: sql`excluded.amount`, updatedAt: new Date().toISOString() },
      });
    }

    const totalAmount = matched.reduce((sum, item) => sum + item.amount, 0);
    const [savedImport] = await db.insert(monthlyImports).values({
      year,
      month,
      fileName,
      rowCount: matched.length,
      totalAmount,
      importedAt: new Date().toISOString(),
    }).onConflictDoUpdate({
      target: [monthlyImports.year, monthlyImports.month],
      set: { fileName, rowCount: matched.length, totalAmount, importedAt: new Date().toISOString() },
    }).returning();

    await db.delete(monthlyImportRows).where(eq(monthlyImportRows.importId, savedImport.id));
    await db.insert(monthlyImportRows).values(matched.map((item) => ({
      importId: savedImport.id,
      accountName: item.accountName,
      amount: item.amount,
    })));

    const overrides = await db.select().from(monthlyOverrides).where(and(
      eq(monthlyOverrides.year, year),
      eq(monthlyOverrides.month, month),
    ));
    return Response.json({ import: savedImport, overrides, ignoredRows: rows.length - matched.length }, { status: existingImport ? 200 : 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "No fue posible importar el archivo." },
      { status: 500 },
    );
  }
}
