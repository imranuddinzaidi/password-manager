import type { LoginInput } from "./vault-service.js";

export interface ImportPreview { rows: LoginInput[]; invalidRows: number[]; duplicates: number[]; }

/** Bounded quote-aware generic/Chrome/Firefox style CSV importer; never executes input. */
export function previewCsv(text: string, existing: ReadonlyArray<{ title: string; username?: string; urls?: string[] }>): ImportPreview {
  if (text.length > 5_000_000) throw new Error("Import file exceeds the 5 MB preview limit.");
  const rows = parseCsv(text); if (!rows.length) return { rows: [], invalidRows: [], duplicates: [] };
  const header = rows.shift()!.map((cell) => cell.trim().toLocaleLowerCase()); const column = (...names: string[]) => names.map((name) => header.indexOf(name)).find((index) => index >= 0) ?? -1;
  const title = column("name", "title"); const username = column("username", "user name", "login_username"); const password = column("password", "login_password"); const url = column("url", "login_uri", "hostname"); const notes = column("note", "notes");
  if (title < 0 || username < 0 || password < 0) throw new Error("CSV must map title/name, username, and password columns.");
  const valid: LoginInput[] = []; const invalidRows: number[] = []; const duplicates: number[] = [];
  rows.forEach((row, index) => { const candidate = { type: "login" as const, title: row[title] ?? "", username: row[username] ?? "", password: row[password] ?? "", urls: row[url] ? [normalizeUrl(row[url]!)] : [], notes: notes >= 0 ? row[notes] ?? "" : "" }; if (!candidate.title) { invalidRows.push(index + 2); return; } if (existing.some((item) => item.title === candidate.title && item.username === candidate.username && (item.urls?.[0] ?? "") === (candidate.urls[0] ?? ""))) duplicates.push(index + 2); valid.push(candidate); });
  return { rows: valid, invalidRows, duplicates };
}
function normalizeUrl(value: string): string { try { const url = new URL(value.includes("://") ? value : `https://${value}`); return (url.protocol === "https:" || url.protocol === "http:") ? url.toString() : ""; } catch { return ""; } }
function parseCsv(input: string): string[][] { const output: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false; for (let i = 0; i < input.length; i++) { const char = input[i]!; if (quoted) { if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; } else if (char === '"') quoted = false; else cell += char; } else if (char === '"') quoted = true; else if (char === ",") { row.push(cell); cell = ""; } else if (char === "\n") { row.push(cell.replace(/\r$/, "")); output.push(row); row = []; cell = ""; } else cell += char; } if (quoted) throw new Error("CSV contains an unterminated quoted field."); if (cell || row.length) { row.push(cell); output.push(row); } return output; }
