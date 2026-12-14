export type AnalysisSourceRow = {
  row: number;
  code: string;
  sourceName: string;
  sourceAmount: number;
  amount: number;
};

export type AnalysisWorkbook = {
  year: number;
  month: number;
  monthName: string;
  rows: AnalysisSourceRow[];
};

const decoder = new TextDecoder("utf-8");
const months = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

async function inflateRaw(data: Uint8Array) {
  if (typeof DecompressionStream === "undefined") throw new Error("Este navegador no puede descomprimir archivos Excel.");
  const input = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(input).arrayBuffer());
}

async function unzipWorkbook(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= Math.max(0, data.length - 65557) && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("El archivo no tiene una estructura Excel válida.");
  const entryCount = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const files: Record<string, Uint8Array> = {};

  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("El directorio interno del Excel está dañado.");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(data.slice(offset + 46, offset + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = data.slice(start, start + compressedSize);
    if (!name.endsWith("/")) {
      if (method === 0) files[name] = compressed;
      else if (method === 8) files[name] = await inflateRaw(compressed);
      else throw new Error(`El Excel usa un método de compresión no compatible (${method}).`);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

function xml(files: Record<string, Uint8Array>, path: string) {
  const data = files[path.replace(/^\//, "")];
  if (!data) throw new Error(`El archivo no contiene ${path}.`);
  return new DOMParser().parseFromString(decoder.decode(data), "application/xml");
}

function elements(root: Document | Element, localName: string) {
  const namespaced = Array.from(root.getElementsByTagNameNS("*", localName));
  return namespaced.length ? namespaced : Array.from(root.getElementsByTagName(localName));
}

function textContent(node: Element | null) {
  return node ? elements(node, "t").map((item) => item.textContent ?? "").join("") : "";
}

function columnIndex(reference: string) {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? "";
  let result = 0;
  for (const letter of letters) result = result * 26 + letter.charCodeAt(0) - 64;
  return result - 1;
}

function normalizeSheetName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bde\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function relationshipId(sheet: Element | undefined) {
  if (!sheet) return "";
  return sheet.getAttribute("r:id")
    ?? sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")
    ?? Array.from(sheet.attributes).find((attribute) => attribute.localName === "id")?.value
    ?? "";
}

function resolveSheetPath(files: Record<string, Uint8Array>) {
  const workbook = xml(files, "xl/workbook.xml");
  const sheets = elements(workbook, "sheet");
  const sheet = sheets.find((item) => {
    const normalized = normalizeSheetName(item.getAttribute("name") ?? "");
    return normalized.includes("analisis") && normalized.includes("cuenta");
  });
  const sheetRelationshipId = relationshipId(sheet);
  if (!sheetRelationshipId) {
    const available = sheets.map((item) => item.getAttribute("name") ?? "").filter(Boolean).join(", ");
    throw new Error(`No fue posible encontrar la hoja de análisis de cuenta. Hojas disponibles: ${available || "ninguna"}.`);
  }

  const relationships = xml(files, "xl/_rels/workbook.xml.rels");
  const relationship = elements(relationships, "Relationship")
    .find((item) => item.getAttribute("Id") === sheetRelationshipId);
  const target = relationship?.getAttribute("Target") ?? "";
  if (!target) throw new Error("La hoja de análisis no tiene una ubicación válida.");
  if (target.startsWith("/")) return target.slice(1);
  return `xl/${target.replace(/^\.\//, "")}`.replaceAll("xl/xl/", "xl/");
}

function workbookRows(files: Record<string, Uint8Array>) {
  const sharedStrings = files["xl/sharedStrings.xml"]
    ? elements(xml(files, "xl/sharedStrings.xml"), "si").map(textContent)
    : [];
  const sheet = xml(files, resolveSheetPath(files));
  const result = new Map<number, Array<string | number | null>>();

  for (const row of elements(sheet, "row")) {
    const rowNumber = Number(row.getAttribute("r"));
    if (!Number.isInteger(rowNumber)) continue;
    const cells: Array<string | number | null> = [];
    for (const cell of elements(row, "c")) {
      const index = columnIndex(cell.getAttribute("r") ?? "");
      const type = cell.getAttribute("t");
      const raw = elements(cell, "v")[0]?.textContent ?? "";
      let value: string | number | null = null;
      if (type === "s") value = sharedStrings[Number(raw)] ?? "";
      else if (type === "inlineStr") value = textContent(elements(cell, "is")[0] ?? null);
      else if (type === "str") value = raw;
      else if (raw !== "") value = Number.isFinite(Number(raw)) ? Number(raw) : raw;
      cells[index] = value;
    }
    result.set(rowNumber, cells);
  }
  return result;
}

function periodFrom(value: unknown) {
  const match = String(value ?? "").toLowerCase().match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s*-\s*(\d{4})/);
  if (!match) return null;
  return { month: months.indexOf(match[1]), monthName: match[1][0].toUpperCase() + match[1].slice(1), year: Number(match[2]) };
}

export async function parseAnalysisWorkbook(file: File): Promise<AnalysisWorkbook> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Selecciona un archivo Excel con extensión .xlsx.");
  if (file.size > 15 * 1024 * 1024) throw new Error("El archivo supera el máximo permitido de 15 MB.");

  let rows: Map<number, Array<string | number | null>>;
  try {
    rows = workbookRows(await unzipWorkbook(new Uint8Array(await file.arrayBuffer())));
  } catch (error) {
    throw new Error(error instanceof Error ? `No fue posible leer el Excel: ${error.message}` : "No fue posible leer el Excel.");
  }

  const from = periodFrom(rows.get(12)?.[0]);
  const to = periodFrom(rows.get(13)?.[0]);
  if (!from || !to || from.year !== to.year || from.month !== to.month) {
    throw new Error("El archivo debe corresponder a un solo mes y año en las filas Mes desde y Mes hasta.");
  }

  const headers = rows.get(15) ?? [];
  if (String(headers[0] ?? "").trim().toLowerCase() !== "cuenta" || String(headers[1] ?? "").trim().toLowerCase() !== "descripción" || String(headers[5] ?? "").trim().toLowerCase() !== "total") {
    throw new Error("La estructura no coincide: se esperaban Cuenta, Descripción y Total en las columnas A, B y F.");
  }

  const sourceRows: AnalysisSourceRow[] = [];
  for (const [rowNumber, cells] of rows) {
    if (rowNumber <= 15) continue;
    const code = String(cells[0] ?? "").trim();
    const numericCode = Number(code);
    if (!/^\d+$/.test(code) || numericCode < 310101001 || numericCode > 310402002) continue;
    const sourceAmount = Number(cells[5]);
    if (!Number.isFinite(sourceAmount)) continue;
    sourceRows.push({
      row: rowNumber,
      code,
      sourceName: String(cells[1] ?? "").trim(),
      sourceAmount: Math.round(sourceAmount),
      amount: Math.abs(Math.round(sourceAmount)),
    });
  }
  if (!sourceRows.length) throw new Error("No se encontraron cuentas válidas entre los códigos 310101001 y 310402002.");

  return { ...from, rows: sourceRows };
}
