export function normalizeFullName(value: string): string | null {
  const name = value.trim();
  return /\p{L}/u.test(name) ? name : null;
}
