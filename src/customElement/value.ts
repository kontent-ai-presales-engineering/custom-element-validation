/**
 * Value stored by the element when the validation passes.
 *
 * When the validation fails the element stores `null` (empty). Mark the element as required
 * in the content type to block publishing of items that fail the validation.
 */
export type Value = Readonly<{
  valid: true;
}>;

export const VALID_VALUE: Value = { valid: true };

export const parseValue = (input: string | null): Value | null | "invalidValue" => {
  if (input === null) {
    return null;
  }

  try {
    const parsedValue: unknown = JSON.parse(input);
    return isValidValue(parsedValue) ? parsedValue : "invalidValue";
  }
  catch {
    return "invalidValue";
  }
};

const isValidValue = (obj: unknown): obj is Value =>
  typeof obj === "object" && obj !== null && (obj as Record<string, unknown>).valid === true;
