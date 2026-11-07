/**
 * Backwards compatibility wrapper for URL validation.
 * Delegates directly to the universal external URL validator.
 */
import {
  isValidExternalDownloadUrl,
  validateExternalDownloadUrl,
  UrlValidationResult,
} from "./url-validator";

export { isValidExternalDownloadUrl, validateExternalDownloadUrl };
export type { UrlValidationResult };

/**
 * @deprecated Use isValidExternalDownloadUrl instead. Kept for backwards compatibility.
 */
export const isValidMediaFireUrl = isValidExternalDownloadUrl;
