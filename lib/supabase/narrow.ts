/**
 * Narrow a `text` column to the union its check constraint allows.
 *
 * The generated types give every `text` column the type `string` (ADR-003 keeps
 * the allowed values in check constraints, not enums). Query mappers call this
 * once per column. A value outside `allowed` means the types and the database
 * disagree, so it throws rather than passing the value on.
 */
export function narrowColumn<const T extends string>(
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
