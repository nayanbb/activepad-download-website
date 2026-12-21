import { validateExternalDownloadUrl } from "@/lib/url-validator";

export interface MandatoryAppUpdateSettings {
  id: string;
  update_enabled: boolean;
  update_message: string;
  update_url: string;
  minimum_supported_version_code: number;
  latest_version_name: string;
  latest_version_code: number;
  updated_at?: string;
}

export const DEFAULT_MANDATORY_UPDATE_SETTINGS: MandatoryAppUpdateSettings = {
  id: "current",
  update_enabled: false,
  update_message:
    "A new version of Activepad Max is available. Please update to continue using the application.",
  update_url: "https://activepad-website.vercel.app",
  minimum_supported_version_code: 1,
  latest_version_name: "1.0.0",
  latest_version_code: 1,
};

export function normalizeMandatoryUpdateSettings(
  row?: Record<string, unknown> | null
): MandatoryAppUpdateSettings {
  if (!row) return { ...DEFAULT_MANDATORY_UPDATE_SETTINGS };

  const minCodeRaw = Number(row.minimum_supported_version_code);
  const minCode =
    Number.isInteger(minCodeRaw) && minCodeRaw >= 1 ? minCodeRaw : 1;

  const latestCodeRaw = Number(row.latest_version_code);
  const latestCode =
    Number.isInteger(latestCodeRaw) && latestCodeRaw >= 1
      ? latestCodeRaw
      : minCode;

  return {
    id: typeof row.id === "string" && row.id ? row.id : "current",
    update_enabled: Boolean(row.update_enabled),
    update_message:
      typeof row.update_message === "string" && row.update_message.trim()
        ? row.update_message.trim()
        : DEFAULT_MANDATORY_UPDATE_SETTINGS.update_message,
    update_url:
      typeof row.update_url === "string" ? row.update_url.trim() : "",
    minimum_supported_version_code: minCode,
    latest_version_name:
      typeof row.latest_version_name === "string" &&
      row.latest_version_name.trim()
        ? row.latest_version_name.trim()
        : DEFAULT_MANDATORY_UPDATE_SETTINGS.latest_version_name,
    latest_version_code: latestCode,
    updated_at:
      typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

export interface MandatoryUpdateValidationResult {
  isValid: boolean;
  error?: string;
  data?: Omit<MandatoryAppUpdateSettings, "id" | "updated_at">;
}

export function validateMandatoryUpdateInput(input: {
  update_enabled?: unknown;
  update_message?: unknown;
  update_url?: unknown;
  minimum_supported_version_code?: unknown;
  latest_version_name?: unknown;
  latest_version_code?: unknown;
}): MandatoryUpdateValidationResult {
  const updateEnabled = Boolean(input.update_enabled);
  const updateMessage =
    typeof input.update_message === "string" ? input.update_message.trim() : "";
  const updateUrl =
    typeof input.update_url === "string" ? input.update_url.trim() : "";

  const minCodeNum = Number(input.minimum_supported_version_code);
  if (!Number.isInteger(minCodeNum) || minCodeNum < 1) {
    return {
      isValid: false,
      error: "Minimum supported versionCode must be a whole number >= 1.",
    };
  }

  const latestNameRaw =
    typeof input.latest_version_name === "string"
      ? input.latest_version_name.trim()
      : "";
  const latestVersionName = latestNameRaw || "1.0.0";

  const latestCodeRaw = Number(input.latest_version_code);
  const latestVersionCode =
    Number.isInteger(latestCodeRaw) && latestCodeRaw >= 1
      ? Math.max(latestCodeRaw, minCodeNum)
      : minCodeNum;

  if (updateMessage.length > 1000) {
    return {
      isValid: false,
      error: "Update message must be 1000 characters or less.",
    };
  }

  if (updateUrl) {
    const urlCheck = validateExternalDownloadUrl(updateUrl);
    if (!urlCheck.isValid) {
      return {
        isValid: false,
        error:
          urlCheck.error ||
          "APK download URL must be a valid HTTPS link (https://...).",
      };
    }
  }

  if (updateEnabled) {
    if (!updateMessage) {
      return {
        isValid: false,
        error: "Update message is required when Force Update is ON.",
      };
    }
    if (!updateUrl) {
      return {
        isValid: false,
        error: "Direct APK download URL is required when Force Update is ON.",
      };
    }
  }

  return {
    isValid: true,
    data: {
      update_enabled: updateEnabled,
      update_message:
        updateMessage || DEFAULT_MANDATORY_UPDATE_SETTINGS.update_message,
      update_url: updateUrl || DEFAULT_MANDATORY_UPDATE_SETTINGS.update_url,
      minimum_supported_version_code: minCodeNum,
      latest_version_name: latestVersionName,
      latest_version_code: latestVersionCode,
    },
  };
}
