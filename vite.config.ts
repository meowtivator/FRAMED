import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = `http://127.0.0.1:${env.PORT || "8080"}`;

  return {
    server: {
      host: "0.0.0.0",
      port: 5173,
      proxy: {
        "/api": target,
        "/health": target
      }
    },
    build: { target: "es2022" }
  };
});
