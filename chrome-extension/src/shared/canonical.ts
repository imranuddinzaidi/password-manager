/** Minimal V1 canonical JSON implementation: NFC strings, recursively sorted keys, finite integers only. */
function canonicalValue(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value.normalize("NFC"));
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("Canonical JSON only permits safe integer numbers.");
    return String(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalValue).join(",")}]`;
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key.normalize("NFC"))}:${canonicalValue(object[key])}`).join(",")}}`;
  }
  throw new Error("Unsupported canonical JSON value.");
}

export function canonicalJson(value: unknown): string { return canonicalValue(value); }
export function utf8(value: string): Uint8Array { return new TextEncoder().encode(value); }
