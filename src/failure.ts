export const statuses = {
  invalid: 400,
  unknown_caller: 401,
  not_allowed: 403,
  not_found: 404,
  newer_entry: 409,
  id_reused: 409,
  taken: 409,
  too_long: 413,
} as const;

/** What went wrong, for a log. When every address of a database refuses, the driver's error has a code and an empty message. */
export function reason(error: unknown): string {
  if (!(error instanceof Error)) return "failed";
  return error.message || ("code" in error && typeof error.code === "string" ? error.code : error.name);
}

/** Something the caller can act on. The message says what to do next, since it's often an agent that reads it. */
export class Failure extends Error {
  readonly code: keyof typeof statuses;
  /** When trying again can work. */
  readonly retryAt: Date | undefined;
  constructor(code: keyof typeof statuses, message: string, retryAt?: Date) {
    super(message);
    this.code = code;
    this.retryAt = retryAt;
  }
  get status(): number {
    return statuses[this.code];
  }
}
