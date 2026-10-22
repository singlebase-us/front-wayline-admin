import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiBase =
    env.VITE_API_DEVELOPMENT_BASE_URL || env.VITE_API_BASE_URL || "/gateway";
  const proxyTarget = env.VITE_API_DEV_PROXY_TARGET || "http://localhost:8080";

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
    server: {
      port: 18888,
      proxy: apiBase.startsWith("/")
        ? {
            [apiBase]: {
              target: proxyTarget,
              changeOrigin: true,
              rewrite: (requestPath) => requestPath.slice(apiBase.length) || "/",
            },
          }
        : undefined,
    },
  };
});
