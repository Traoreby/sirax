export function parseRetryAfter(value: string | null, now = Date.now()) {
  if (!value) return undefined;
  const text = value.trim();
  const duration = /^\d+$/.test(text)
    ? Number(text) * 1000
    : /^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(text)
      ? Date.parse(text) - now
      : NaN;
  return Number.isSafeInteger(duration) && duration >= 0 ? duration : undefined;
}
