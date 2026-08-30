import { ZodError } from "zod";

/**
 * Turns a caught error into a short, user-facing string for dashboard action
 * results. ZodError.message is a JSON-stringified issue array, not something
 * an operator should see, so it gets a readable summary instead.
 */
export function describeActionError(error: unknown, fallback: string): string {
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const field = issue?.path?.length ? ` (field: ${issue.path.join(".")})` : "";
    return `Unipile returned an unexpected response shape${field}`;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
