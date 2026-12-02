export function naira(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}₦${Math.abs(Math.round(n)).toLocaleString("en-NG")}`;
}

/** ₦4.2m, ₦184k: for headlines only, never for tables. */
export function nairaShort(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1_000_000) return `${sign}₦${(a / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2).replace(/\.?0+$/, "")}m`;
  if (a >= 1_000) return `${sign}₦${Math.round(a / 1000)}k`;
  return `${sign}₦${a}`;
}
