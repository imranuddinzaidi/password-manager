export function originFromUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") ? url.origin : null;
  } catch {
    return null;
  }
}

/** Exact-origin comparison is intentionally conservative until PSL policy is shared and reviewed. */
export function isSameOrigin(expected: string, actual: string): boolean {
  const expectedOrigin = originFromUrl(expected);
  const actualOrigin = originFromUrl(actual);
  return expectedOrigin !== null && expectedOrigin === actualOrigin;
}
