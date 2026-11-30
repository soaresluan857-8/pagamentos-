import { defineConfig } from "vite";

export default defineConfig({
  base: "/pagamentos-/",

  build: {
    outDir: "dist",
    emptyOutDir: true
  }
});
