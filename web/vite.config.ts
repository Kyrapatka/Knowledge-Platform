import { createRequire } from "node:module";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const require = createRequire(import.meta.url);
const rehypeRequire = createRequire(require.resolve("rehype-katex"));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Parse generated KaTeX markup into a tree without a browser template.
      "hast-util-from-html-isomorphic": rehypeRequire.resolve(
        "hast-util-from-html-isomorphic",
      ),
    },
  },
  server: {
    proxy: {
      "/api": {
        target: process.env.API_URL || "http://127.0.0.1:8080",
        changeOrigin: false,
      },
      "/health": "http://127.0.0.1:8080",
    },
  },
  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          math: ["katex", "rehype-katex", "remark-math"],
          markdown: ["react-markdown", "remark-gfm"],
        },
      },
    },
  },
});
