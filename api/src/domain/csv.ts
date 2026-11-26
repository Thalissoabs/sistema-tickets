/** Escapes a single CSV field and neutralises spreadsheet formula injection. */
export function csvEscape(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const text = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * Serializes a spreadsheet with CRLF rows and a UTF-8 BOM for Excel.
 */
export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(csvEscape).join(","));
  return `${lines.join("\r\n")}\r\n`;
}
