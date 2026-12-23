/**
 * Narrow a `text` column to the union its check constraint allows.
 *
 * The generated types give every `text` column the type `string` (ADR-003 keeps
 * the allowed values in check constraints, not enums). Query mappers call one
 * of these once per column. The database and the app are released separately,
 * so a column can hold a value this build does not know yet.
 */

/**
 * For reads that only display a value. A value outside `allowed` is logged and
 * returned unchanged, so the row still renders as it did before the generated
 * types existed (callers compare against known values and fall back).
 */
export function narrowForDisplay<const T extends string>(
  allowed: readonly T[],
  value: string,
  column: string,
): T {
  const match = allowed.find((candidate) => candidate === value)
  if (match !== undefined) return match

  console.error('[narrowForDisplay] Unexpected column value:', { column, value })
  // The one cast: an unknown value is passed through on purpose, so the
  // result is typed as the known union without being one. Every caller
  // treats the field as display data and falls back for values it does not
  // recognise.
  return value as T
}

/**
 * For values that drive an action. A value outside `allowed` throws, so the
 * caller stops before acting on something it does not understand.
 */
export function narrowOrThrow<const T extends string>(
  allowed: readonly T[],
  value: string,
  column: string,
): T {
  const match = allowed.find((candidate) => candidate === value)
  if (match === undefined) {
    throw new Error(`Unexpected value in ${column}`)
  }
  return match
}
