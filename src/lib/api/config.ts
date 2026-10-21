import { z } from "zod";
import {
  getRuntimeEnvironment,
  type RuntimeEnvironment,
} from "@/lib/runtime-environment";

const baseUrlSchema = z.string().trim().min(1).refine((value) => {
  if (value.startsWith("/")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}, "API Base URL 必须是绝对 HTTP(S) URL 或以 / 开头的同源路径");

function parseBaseUrl(value: string, variableName: string): string {
  const parsed = baseUrlSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`${variableName}: ${parsed.error.issues[0]?.message ?? "无效的 API Base URL"}`);
  }
  return parsed.data.replace(/\/$/u, "");
}

const legacyBaseUrl = import.meta.env.VITE_API_BASE_URL;
const defaultOssBaseUrl =
  "https://pdkgwytjwbiqsffuikxf.supabase.co/storage/v1/object/public/wayline";

export const apiBaseUrls: Record<RuntimeEnvironment, string> = {
  development: parseBaseUrl(
    import.meta.env.VITE_API_DEVELOPMENT_BASE_URL ||
      (import.meta.env.DEV ? legacyBaseUrl : "") ||
      "https://back-wayline-gateway-dev.wayline-cc4.workers.dev",
    "VITE_API_DEVELOPMENT_BASE_URL",
  ),
  production: parseBaseUrl(
    import.meta.env.VITE_API_PRODUCTION_BASE_URL ||
      (import.meta.env.PROD ? legacyBaseUrl : "") ||
      "https://back-wayline-gateway-prod.wayline-cc4.workers.dev",
    "VITE_API_PRODUCTION_BASE_URL",
  ),
};

export const ossBaseUrls: Record<RuntimeEnvironment, string> = {
  development: parseBaseUrl(
    import.meta.env.VITE_OSS_DEVELOPMENT_BASE_URL || defaultOssBaseUrl,
    "VITE_OSS_DEVELOPMENT_BASE_URL",
  ),
  production: parseBaseUrl(
    import.meta.env.VITE_OSS_PRODUCTION_BASE_URL || defaultOssBaseUrl,
    "VITE_OSS_PRODUCTION_BASE_URL",
  ),
};

export function getApiBaseUrl(environment = getRuntimeEnvironment()): string {
  return apiBaseUrls[environment];
}

export function getOssBaseUrl(environment = getRuntimeEnvironment()): string {
  return ossBaseUrls[environment];
}

export const apiBaseUrl = getApiBaseUrl();

export function apiUrl(path: string): string {
  return `${apiBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

export function objectContentUrl(uri: string | null | undefined): string | null {
  const value = uri?.trim();
  if (!value) return null;
  if (/^(?:https?:|blob:|data:)/iu.test(value)) return value;

  const encodedPath = value
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return encodedPath ? `${getOssBaseUrl()}/${encodedPath}` : null;
}
