/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_API_DEVELOPMENT_BASE_URL?: string;
  readonly VITE_API_PRODUCTION_BASE_URL?: string;
  readonly VITE_OSS_DEVELOPMENT_BASE_URL?: string;
  readonly VITE_OSS_PRODUCTION_BASE_URL?: string;
  readonly VITE_API_DEV_PROXY_TARGET?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "cybercore-css/dist/cybercore.css";
