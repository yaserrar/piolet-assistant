export type DomainErrorCode =
  | 'INVALID_REQUEST'
  | 'UNKNOWN_PRODUCT'
  | 'INSUFFICIENT_STOCK'
  | 'NO_ACTIVE_QUOTE'
  | 'QUOTE_NOT_FOUND'
  | 'QUOTE_SUPERSEDED'
  | 'QUOTE_CANCELLED';

/**
 * A business rule said no. Not a bug: the agent turns it into an answer for the customer
 * ("il ne reste que 12 plaques HYD"), so `details` carries what it needs to explain.
 */
export class DomainError extends Error {
  constructor(
    public code: DomainErrorCode,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
