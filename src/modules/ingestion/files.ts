import { parse } from "csv-parse/sync";
import { readSheet } from "read-excel-file/node";

import type { RawRow } from "./clean";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 200_000;

/** A problem with the uploaded file itself; the message is safe to show the user. */
export class FileFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileFormatError";
  }
}

export interface ParsedTable {
  readonly headers: string[];
  readonly rows: RawRow[];
}

const CSV_EXTENSIONS = [".csv", ".tsv", ".txt"];
const XLSX_EXTENSION = ".xlsx";

function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell);
}

function toTable(matrix: readonly (readonly unknown[])[]): ParsedTable {
  const [headerRow, ...body] = matrix;
  if (!headerRow) throw new FileFormatError("The file is empty");
  const headers = headerRow.map((h) => cellText(h).trim());

  if (headers.some((h) => h === "")) throw new FileFormatError("Every column needs a header in the first row");
  if (new Set(headers).size !== headers.length) throw new FileFormatError("Two columns have the same header");
  if (body.length === 0) throw new FileFormatError("The file has a header row but no data");
  if (body.length > MAX_ROWS) throw new FileFormatError(`The file has more than ${MAX_ROWS.toLocaleString("en-US")} rows`);

  const rows = body.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cellText(cells[i])])));
  return { headers, rows };
}

export async function parseTabular(content: Buffer, filename: string): Promise<ParsedTable> {
  if (content.length > MAX_FILE_BYTES) throw new FileFormatError("The file is larger than 10 MB");
  const name = filename.toLowerCase();

  if (name.endsWith(XLSX_EXTENSION)) {
    try {
      return toTable(await readSheet(content));
    } catch (error) {
      if (error instanceof FileFormatError) throw error;
      throw new FileFormatError("That Excel file could not be read. Save it as .xlsx or export a CSV");
    }
  }
  if (CSV_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    try {
      const matrix = parse(content, {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: true,
        delimiter: [",", ";", "\t"],
      }) as string[][];
      return toTable(matrix);
    } catch (error) {
      if (error instanceof FileFormatError) throw error;
      throw new FileFormatError("That file could not be read as a CSV");
    }
  }
  throw new FileFormatError("Upload a .csv or .xlsx file");
}
