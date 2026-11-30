import { defineConfig } from "vite";

export default defineConfig({
  root: "src",
  base: "/pagamentos-/",

  build: {
    outDir: "../dist",
    emptyOutDir: true
  }
});
