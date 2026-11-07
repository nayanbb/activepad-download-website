/**
 * Universal External Download URL Validator for Activepad
 * Validates any valid HTTPS download URL regardless of hosting provider
 * (MediaFire, Google Drive, Dropbox, GitHub Releases, custom CDNs, etc.)
 */

export interface UrlValidationResult {
  isValid: boolean;
  error?: string;
  url?: string;
}

/**
 * Validates whether an input string is a secure, valid external HTTPS download URL.
 * Rejects unsafe schemes (javascript:, data:, file:, etc.) and insecure http: links.
 * Accepts any hosting provider or direct HTTPS link.
 */
export function validateExternalDownloadUrl(rawInput?: string | null): UrlValidationResult {
  if (!rawInput) {
    return {
      isValid: false,
      error: "Download URL is required.",
    };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      isValid: false,
      error: "Download URL cannot be empty.",
    };
  }

  // Basic length sanity check
  if (trimmed.length > 2048) {
    return {
      isValid: false,
      error: "URL is too long (maximum 2048 characters).",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      isValid: false,
      error: "Please enter a well-formed URL (e.g. https://www.mediafire.com/..., https://drive.google.com/..., https://dropbox.com/...).",
    };
  }

  // 1. Enforce HTTPS scheme only
  if (parsed.protocol !== "https:") {
    return {
      isValid: false,
      error: "Download URL must use a secure HTTPS protocol (e.g. https://...).",
    };
  }

  // 2. Validate hostname
  const hostname = parsed.hostname.toLowerCase().trim();
  if (!hostname) {
    return {
      isValid: false,
      error: "URL is missing a valid domain hostname.",
    };
  }

  // Disallow localhost or bare local names without dots
  if (hostname === "localhost" || hostname === "127.0.0.1" || !hostname.includes(".")) {
    return {
      isValid: false,
      error: "Please provide a valid public internet domain name.",
    };
  }

  // Disallow control characters, whitespace, or invalid host characters
  if (/[\s\t\r\n\\<>"'`]/.test(trimmed)) {
    return {
      isValid: false,
      error: "URL contains invalid or forbidden characters.",
    };
  }

  return {
    isValid: true,
    url: parsed.href,
  };
}

/**
 * Boolean convenience helper to check if a URL is a valid external HTTPS download link.
 */
export function isValidExternalDownloadUrl(url?: string | null): boolean {
  return validateExternalDownloadUrl(url).isValid;
}

