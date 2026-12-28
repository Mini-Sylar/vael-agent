// How a value from the data reads on screen, in one place, so a code or a date looks the same everywhere.

/** A lowercase code: "in_progress", "basic". */
export const isCode = (s: string) => /^[a-z][a-z_-]{1,23}$/.test(s)
/** "in_progress" as "In progress". */
export const words = (code: string) => {
  const s = code.replace(/[_-]/g, ' ')
  return s[0]!.toUpperCase() + s.slice(1)
}

const digitsOf = (n: number) => String(n).split('.')[1]?.length ?? 0
/**
 * The decimals a column of numbers shows on every row, so they line up; null when it isn't one.
 * Two at most.
 */
export function columnDigits(rows: unknown, field: string): number | null {
  if (!Array.isArray(rows)) return null
  let digits: number | null = null
  for (const row of rows) {
    const v = (row as Record<string, unknown> | null)?.[field]
    if (v == null || v === '') continue
    if (typeof v !== 'number') return null
    digits = Math.max(digits ?? 0, Math.min(2, digitsOf(v)))
  }
  return digits
}
