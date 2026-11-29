/**
 * Currency-aware money formatting (Phase 4, global by design).
 *
 * Prices are stored as plain numbers on the listing; the currency and
 * locale come from the listing's hub (src/lib/hubs.ts). Formatting
 * goes through Intl.NumberFormat so an INR hub renders ₹, a future
 * AED hub renders its own symbol, and no component ever hardcodes a
 * currency symbol.
 */

const cache = new Map<string, Intl.NumberFormat>();

export function formatMoney(
  amount: number,
  currency = 'INR',
  locale = 'en-IN',
  opts: { maximumFractionDigits?: number } = {},
): string {
  const key = `${locale}|${currency}|${opts.maximumFractionDigits ?? 0}`;
  let fmt = cache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: opts.maximumFractionDigits ?? 0,
    });
    cache.set(key, fmt);
  }
  return fmt.format(amount);
}
