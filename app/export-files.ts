export type MonthlyExportRow = {
  code: string;
  name: string;
  budget: number;
  spent: number;
  balance: number;
  months: number[];
};

export type AccountsExportRow = {
  code: string;
  name: string;
  budget: number;
  spent: number;
  balance: number;
  execution: number;
  status: "En rango" | "Atención" | "Excedido";
  isSalary: boolean;
};

const utf8 = new TextEncoder();

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function xmlEscape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function littleEndian(value: number, bytes: number) {
  const result = new Uint8Array(bytes);
  const view = new DataView(result.buffer);
  if (bytes === 2) view.setUint16(0, value, true);
  else view.setUint32(0, value >>> 0, true);
  return result;
}

function joinBytes(parts: Uint8Array[]) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(files: Array<{ name: string; content: string }>) {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const name = utf8.encode(file.name);
    const data = utf8.encode(file.content);
    const crc = crc32(data);
    const localHeader = joinBytes([
      littleEndian(0x04034b50, 4),
      littleEndian(20, 2),
      littleEndian(0x0800, 2),
      littleEndian(0, 2),
      littleEndian(0, 2),
      littleEndian(0, 2),
      littleEndian(crc, 4),
      littleEndian(data.length, 4),
      littleEndian(data.length, 4),
      littleEndian(name.length, 2),
      littleEndian(0, 2),
      name,
    ]);
    localParts.push(localHeader, data);

    centralParts.push(joinBytes([
      littleEndian(0x02014b50, 4),
      littleEndian(20, 2),
      littleEndian(20, 2),
      littleEndian(0x0800, 2),
      littleEndian(0, 2),
      littleEndian(0, 2),
      littleEndian(0, 2),
      littleEndian(crc, 4),
      littleEndian(data.length, 4),
      littleEndian(data.length, 4),
      littleEndian(name.length, 2),
      littleEndian(0, 2),
      littleEndian(0, 2),
      littleEndian(0, 2),
      littleEndian(0, 2),
      littleEndian(0, 4),
      littleEndian(offset, 4),
      name,
    ]));
    offset += localHeader.length + data.length;
  }

  const centralDirectory = joinBytes(centralParts);
  const end = joinBytes([
    littleEndian(0x06054b50, 4),
    littleEndian(0, 2),
    littleEndian(0, 2),
    littleEndian(files.length, 2),
    littleEndian(files.length, 2),
    littleEndian(centralDirectory.length, 4),
    littleEndian(offset, 4),
    littleEndian(0, 2),
  ]);
  return joinBytes([...localParts, centralDirectory, end]);
}

function excelColumn(index: number) {
  let column = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
    column = String.fromCharCode(65 + ((value - 1) % 26)) + column;
  }
  return column;
}

export function exportMonthlyExcel(
  year: string,
  monthNames: readonly string[],
  rows: MonthlyExportRow[],
) {
  const headers = ["Código", "Cuenta", "Presupuesto", "Gastado", "Saldo", ...monthNames];
  const values = rows.map((row) => [
    row.code,
    row.name,
    row.budget,
    row.spent,
    row.balance,
    ...row.months,
  ]);
  const sheetRows = [headers, ...values]
    .map((row, rowIndex) => {
      const cells = row.map((value, columnIndex) => {
        const reference = `${excelColumn(columnIndex)}${rowIndex + 1}`;
        if (typeof value === "number") {
          return `<c r="${reference}" s="2"><v>${value}</v></c>`;
        }
        return `<c r="${reference}" t="inlineStr" s="${rowIndex === 0 ? 1 : 0}"><is><t>${xmlEscape(value)}</t></is></c>`;
      }).join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    }).join("");

  const finalColumn = excelColumn(headers.length - 1);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
  <cols><col min="1" max="1" width="15"/><col min="2" max="2" width="42"/><col min="3" max="${headers.length}" width="16"/></cols>
  <sheetData>${sheetRows}</sheetData>
  <autoFilter ref="A1:${finalColumn}${values.length + 1}"/>
</worksheet>`;
  const files = [
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Detalle ${year}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    {
      name: "xl/styles.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;[Red]-&quot;$&quot;#,##0"/></numFmts>
  <fonts count="2"><font><sz val="10"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Aptos"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF173B60"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`,
    },
    { name: "xl/worksheets/sheet1.xml", content: sheet },
  ];

  const bytes = createZip(files);
  downloadFile(
    new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `detalle-mensual-${year}.xlsx`,
  );
}

const winAnsiMap: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
  0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
  0x017e: 0x9e, 0x0178: 0x9f,
};

function winAnsi(value: string) {
  const bytes: number[] = [];
  for (const character of value) {
    const code = character.codePointAt(0) ?? 63;
    bytes.push(code <= 255 ? code : (winAnsiMap[code] ?? 63));
  }
  return new Uint8Array(bytes);
}

function pdfText(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function shortMoney(value: number) {
  return Math.round(value).toLocaleString("es-CL");
}

function truncate(value: string, maximum: number) {
  return value.length > maximum ? `${value.slice(0, maximum - 1)}…` : value;
}

export function exportMonthlyPdf(
  year: string,
  monthNames: readonly string[],
  rows: MonthlyExportRow[],
) {
  const pageWidth = 1191;
  const pageHeight = 842;
  const margin = 20;
  const rowHeight = 16;
  const rowsPerPage = 40;
  const widths = [70, 180, 70, 70, 70, ...monthNames.map(() => 57.58)];
  const headers = ["Código", "Cuenta", "Ppto.", "Gastado", "Saldo", ...monthNames.map((month) => month.slice(0, 3))];
  const pages = Array.from(
    { length: Math.max(1, Math.ceil(rows.length / rowsPerPage)) },
    (_, pageIndex) => rows.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage),
  );

  const contents = pages.map((pageRows, pageIndex) => {
    const commands: string[] = [
      "0.055 0.102 0.188 rg 0 795 1191 47 re f",
      `BT /F2 16 Tf 1 1 1 rg ${margin} 818 Td (${pdfText(`Detalle mensual por cuenta · ${year}`)}) Tj ET`,
      `BT /F1 8 Tf 0.78 0.84 0.91 rg ${margin} 804 Td (${pdfText("Gerencia de Proyectos · Valores en pesos chilenos")}) Tj ET`,
    ];
    let y = 775;
    let x = margin;
    commands.push("0.09 0.23 0.38 rg");
    for (let index = 0; index < headers.length; index += 1) {
      commands.push(`${x.toFixed(2)} ${y} ${widths[index].toFixed(2)} 18 re f`);
      commands.push(`BT /F2 6 Tf 1 1 1 rg ${(x + 3).toFixed(2)} ${y + 6} Td (${pdfText(headers[index])}) Tj ET`);
      x += widths[index];
    }

    pageRows.forEach((row, rowIndex) => {
      y -= rowHeight;
      const values = [
        row.code,
        truncate(row.name, 35),
        shortMoney(row.budget),
        shortMoney(row.spent),
        shortMoney(row.balance),
        ...row.months.map(shortMoney),
      ];
      x = margin;
      if (rowIndex % 2 === 1) commands.push(`0.965 0.975 0.985 rg ${margin} ${y} 1151 16 re f`);
      for (let index = 0; index < values.length; index += 1) {
        commands.push(`0.82 G 0.25 w ${x.toFixed(2)} ${y} ${widths[index].toFixed(2)} ${rowHeight} re S`);
        const maximum = index === 1 ? 35 : index === 0 ? 13 : 14;
        commands.push(`BT /F1 5.5 Tf 0.12 0.16 0.22 rg ${(x + 2.5).toFixed(2)} ${y + 5.5} Td (${pdfText(truncate(String(values[index]), maximum))}) Tj ET`);
        x += widths[index];
      }
    });
    commands.push(`BT /F1 7 Tf 0.4 0.45 0.52 rg ${pageWidth - 95} 18 Td (Página ${pageIndex + 1} de ${pages.length}) Tj ET`);
    return commands.join("\n");
  });

  const objectBodies: Uint8Array[] = [];
  const pageIds = pages.map((_, index) => 5 + index * 2);
  objectBodies[1] = winAnsi("<< /Type /Catalog /Pages 2 0 R >>");
  objectBodies[2] = winAnsi(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  objectBodies[3] = winAnsi("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objectBodies[4] = winAnsi("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  contents.forEach((content, index) => {
    const pageId = 5 + index * 2;
    const contentId = pageId + 1;
    const stream = winAnsi(content);
    objectBodies[pageId] = winAnsi(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
    objectBodies[contentId] = joinBytes([
      winAnsi(`<< /Length ${stream.length} >>\nstream\n`),
      stream,
      winAnsi("\nendstream"),
    ]);
  });

  const documentParts: Uint8Array[] = [winAnsi("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
  const offsets = [0];
  let currentOffset = documentParts[0].length;
  for (let id = 1; id < objectBodies.length; id += 1) {
    offsets[id] = currentOffset;
    const object = joinBytes([
      winAnsi(`${id} 0 obj\n`),
      objectBodies[id],
      winAnsi("\nendobj\n"),
    ]);
    documentParts.push(object);
    currentOffset += object.length;
  }
  const xrefOffset = currentOffset;
  const xref = [
    `xref\n0 ${objectBodies.length}\n`,
    "0000000000 65535 f \n",
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`),
    `trailer\n<< /Size ${objectBodies.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  ].join("");
  documentParts.push(winAnsi(xref));

  downloadFile(
    new Blob([joinBytes(documentParts)], { type: "application/pdf" }),
    `detalle-mensual-${year}.pdf`,
  );
}

export function exportAccountsPdf(year: string, rows: AccountsExportRow[]) {
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 30;
  const rowHeight = 20;
  const firstPageRows = 20;
  const followingPageRows = 24;
  const widths = [300, 110, 110, 110, 75, 77];
  const headers = ["Cuenta", "Presupuesto", "Gastado", "Saldo", "Ejecución", "Estado"];
  const totalBudget = rows.filter((row) => !row.isSalary).reduce((sum, row) => sum + row.budget, 0);
  const totalSpent = rows.filter((row) => !row.isSalary).reduce((sum, row) => sum + row.spent, 0);
  const totalBalance = totalBudget - totalSpent;
  const pages: AccountsExportRow[][] = [rows.slice(0, firstPageRows)];
  for (let start = firstPageRows; start < rows.length; start += followingPageRows) {
    pages.push(rows.slice(start, start + followingPageRows));
  }

  const contents = pages.map((pageRows, pageIndex) => {
    const commands: string[] = [
      "0.055 0.102 0.188 rg 0 532 842 63 re f",
      `BT /F2 18 Tf 1 1 1 rg ${margin} 562 Td (${pdfText(`Cuentas ${year}`)}) Tj ET`,
      `BT /F1 8 Tf 0.78 0.84 0.91 rg ${margin} 546 Td (${pdfText("Control Presupuestario · Gerencia de Proyectos")}) Tj ET`,
    ];

    if (pageIndex === 0) {
      const cards = [
        ["Presupuesto asignado", shortMoney(totalBudget)],
        ["Gastado acumulado", shortMoney(totalSpent)],
        ["Saldo disponible", shortMoney(totalBalance)],
      ];
      cards.forEach(([label, value], index) => {
        const x = margin + index * 260;
        commands.push(`0.955 0.969 0.988 rg ${x} 479 240 40 re f`);
        commands.push(`BT /F1 7 Tf 0.36 0.42 0.52 rg ${x + 10} 504 Td (${pdfText(label)}) Tj ET`);
        commands.push(`BT /F2 11 Tf 0.055 0.102 0.188 rg ${x + 10} 487 Td (${pdfText(`$ ${value}`)}) Tj ET`);
      });
    }

    let y = pageIndex === 0 ? 446 : 505;
    let x = margin;
    for (let index = 0; index < headers.length; index += 1) {
      commands.push(`0.09 0.23 0.38 rg ${x} ${y} ${widths[index]} 22 re f`);
      commands.push(`BT /F2 7 Tf 1 1 1 rg ${x + 6} ${y + 8} Td (${pdfText(headers[index])}) Tj ET`);
      x += widths[index];
    }

    pageRows.forEach((row, rowIndex) => {
      y -= rowHeight;
      if (row.isSalary) commands.push(`0.925 0.945 0.97 rg ${margin} ${y} 782 ${rowHeight} re f`);
      else if (rowIndex % 2 === 1) commands.push(`0.972 0.978 0.987 rg ${margin} ${y} 782 ${rowHeight} re f`);
      const accountLabel = row.code ? `${row.name} · ${row.code}` : `${row.name} · Cuenta agrupadora`;
      const values = [
        truncate(accountLabel, 54),
        `$ ${shortMoney(row.budget)}`,
        `$ ${shortMoney(row.spent)}`,
        `$ ${shortMoney(row.balance)}`,
        `${Math.round(row.execution * 100)}%`,
        row.status,
      ];
      x = margin;
      values.forEach((value, index) => {
        commands.push(`0.84 G 0.25 w ${x} ${y} ${widths[index]} ${rowHeight} re S`);
        if (index === 5) {
          const color = row.status === "Excedido" ? "0.72 0.15 0.15" : row.status === "Atención" ? "0.65 0.39 0.05" : "0.08 0.48 0.3";
          commands.push(`BT /F2 7 Tf ${color} rg ${x + 6} ${y + 7} Td (${pdfText(value)}) Tj ET`);
        } else {
          commands.push(`BT /${row.isSalary && index === 0 ? "F2" : "F1"} 7 Tf 0.12 0.16 0.22 rg ${x + 6} ${y + 7} Td (${pdfText(value)}) Tj ET`);
        }
        x += widths[index];
      });
    });

    commands.push(`BT /F1 7 Tf 0.4 0.45 0.52 rg ${margin} 18 Td (${pdfText(`Reporte de cuentas · ${rows.length} cuentas`)}) Tj ET`);
    commands.push(`BT /F1 7 Tf 0.4 0.45 0.52 rg ${pageWidth - 105} 18 Td (Página ${pageIndex + 1} de ${pages.length}) Tj ET`);
    return commands.join("\n");
  });

  const objectBodies: Uint8Array[] = [];
  const pageIds = pages.map((_, index) => 5 + index * 2);
  objectBodies[1] = winAnsi("<< /Type /Catalog /Pages 2 0 R >>");
  objectBodies[2] = winAnsi(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  objectBodies[3] = winAnsi("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objectBodies[4] = winAnsi("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  contents.forEach((content, index) => {
    const pageId = 5 + index * 2;
    const contentId = pageId + 1;
    const stream = winAnsi(content);
    objectBodies[pageId] = winAnsi(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
    objectBodies[contentId] = joinBytes([winAnsi(`<< /Length ${stream.length} >>\nstream\n`), stream, winAnsi("\nendstream")]);
  });

  const documentParts: Uint8Array[] = [winAnsi("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
  const offsets = [0];
  let currentOffset = documentParts[0].length;
  for (let id = 1; id < objectBodies.length; id += 1) {
    offsets[id] = currentOffset;
    const object = joinBytes([winAnsi(`${id} 0 obj\n`), objectBodies[id], winAnsi("\nendobj\n")]);
    documentParts.push(object);
    currentOffset += object.length;
  }
  const xrefOffset = currentOffset;
  documentParts.push(winAnsi([
    `xref\n0 ${objectBodies.length}\n`,
    "0000000000 65535 f \n",
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`),
    `trailer\n<< /Size ${objectBodies.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  ].join("")));

  downloadFile(
    new Blob([joinBytes(documentParts)], { type: "application/pdf" }),
    `reporte-cuentas-${year}.pdf`,
  );
}
