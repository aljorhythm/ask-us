export const statuses = {
  invalid: 400,
  unknown_caller: 401,
  not_allowed: 403,
  not_found: 404,
  newer_entry: 409,
  id_reused: 409,
  too_long: 413,
} as const;

/** Something the caller can act on. The message says what to do next, since it's often an agent that reads it. */
export class Failure extends Error {
  readonly code: keyof typeof statuses;
  constructor(code: keyof typeof statuses, message: string) {
    super(message);
    this.code = code;
  }
  get status(): number {
    return statuses[this.code];
  }
}
