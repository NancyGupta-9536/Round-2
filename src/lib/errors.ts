export type ErrorCode =
  | "UNAUTHORIZED" | "INVALID_INPUT" | "NOT_FOUND" | "EMAIL_TAKEN" | "RESTAURANT_CLOSED" | "NOT_DELIVERABLE"
  | "ALLERGEN_BLOCKED" | "DIET_BLOCKED" | "DIFFERENT_RESTAURANT" | "CART_EMPTY"
  | "INVALID_CONFIRMATION" | "CONFIRMATION_EXPIRED" | "CONFIRMATION_USED" | "CART_CHANGED"
  | "ACKNOWLEDGEMENT_REQUIRED" | "CANNOT_CANCEL" | "GROUP_CLOSED" | "GROUP_OPEN" | "GROUP_FULL";

const HTTP: Partial<Record<ErrorCode, number>> = { UNAUTHORIZED: 401, INVALID_INPUT: 400, NOT_FOUND: 404 };

/** An expected refusal, safe to show to users and agents. Anything else is a bug and stays opaque. */
export class AppError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly details: Record<string, number> = {}) {
    super(message);
  }
  get status() {
    return HTTP[this.code] ?? 409;
  }
}
