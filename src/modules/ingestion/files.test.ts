import writeXlsxFile from "write-excel-file/node";
import { describe, expect, test } from "vitest";

import { FileFormatError, MAX_FILE_BYTES, parseTabular } from "./files";

const csv = (text: string, name = "data.csv") => parseTabular(Buffer.from(text), name);

describe("parseTabular (CSV)", () => {
  test("reads headers and rows as text", async () => {
    const table = await csv("id,name\n1,Asha\n2,Ben\n");

    expect(table.headers).toEqual(["id", "name"]);
    expect(table.rows).toEqual([{ id: "1", name: "Asha" }, { id: "2", name: "Ben" }]);
  });

  test("handles a byte-order mark, semicolons and short rows", async () => {
    const table = await parseTabular(Buffer.from("﻿id;name\n1;Asha\n2\n"), "export.csv");

    expect(table.headers).toEqual(["id", "name"]);
    expect(table.rows[1]).toEqual({ id: "2", name: "" });
  });

  test.each([
    ["", "The file is empty"],
    ["id,name\n", "no data"],
    ["id,\n1,2\n", "needs a header"],
    ["id,id\n1,2\n", "same header"],
  ])("rejects %j", async (text, message) => {
    await expect(csv(text)).rejects.toThrow(new RegExp(message));
  });

  test("rejects unsupported file types and oversized files", async () => {
    await expect(csv("a,b\n1,2\n", "notes.pdf")).rejects.toThrow(FileFormatError);
    await expect(parseTabular(Buffer.alloc(MAX_FILE_BYTES + 1), "big.csv")).rejects.toThrow(/10 MB/);
  });
});

describe("parseTabular (Excel)", () => {
  test("reads the first sheet, turning dates into ISO text", async () => {
    const buffer = await writeXlsxFile([
      [{ value: "Order ID" }, { value: "Date" }, { value: "Amount" }],
      [
        { value: 7, type: Number },
        { value: new Date(Date.UTC(2026, 2, 5)), type: Date, format: "yyyy-mm-dd" },
        { value: 19.5, type: Number },
      ],
    ]).toBuffer();

    const table = await parseTabular(Buffer.from(buffer), "orders.xlsx");

    expect(table.headers).toEqual(["Order ID", "Date", "Amount"]);
    expect(table.rows).toEqual([{ "Order ID": "7", Date: "2026-03-05", Amount: "19.5" }]);
  });

  test("a file that is not really a workbook gives a readable error", async () => {
    await expect(parseTabular(Buffer.from("not a zip"), "broken.xlsx")).rejects.toThrow(/could not be read/);
  });
});
