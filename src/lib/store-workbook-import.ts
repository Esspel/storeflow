import * as XLSX from "xlsx";

export type StoreWorkbookParseResult = {
  rows: Record<string, string>[];
  headers: string[];
  error?: string;
};

export function parseStoreWorkbook(buffer: ArrayBuffer): StoreWorkbookParseResult {
  const workbook = XLSX.read(buffer, { type: "array", raw: false });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) return { rows: [], headers: [], error: "Arbetsboken saknar ett kalkylblad." };

  const [headerRow, ...dataRows] = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
    header: 1,
    defval: "",
    raw: false,
  });
  if (!headerRow?.length) {
    return { rows: [], headers: [], error: "Filen verkar tom eller saknar rubrikrad." };
  }
  const headers = headerRow.map((header) => String(header).trim());
  if (!headers.includes("Butik / Enhet") && !headers.includes("Namn")) {
    return {
      rows: [],
      headers,
      error:
        'Importen avbröts: Saknad obligatorisk kolumn "Butik / Enhet". Kontrollera att filen har rätt format.',
    };
  }

  const rows = dataRows
    .map((cells) =>
      Object.fromEntries(
        headers.map((header, index) => [header, String(cells[index] ?? "").trim()]),
      ),
    )
    .filter((row) => Object.values(row).some(Boolean));

  return { rows, headers };
}
