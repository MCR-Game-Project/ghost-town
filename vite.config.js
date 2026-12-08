import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "/ghost-town/",
  server: { host: "0.0.0.0", port: 4179, strictPort: true },
  preview: { host: "0.0.0.0", port: 4179, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        contribute: resolve(import.meta.dirname, "contribute.html"),
        admin: resolve(import.meta.dirname, "admin/index.html"),
        renderings: resolve(import.meta.dirname, "admin/renderings.html"),
        advertisers: resolve(import.meta.dirname, "admin/advertisers.html"),
        photos: resolve(import.meta.dirname, "admin/photos.html"),
      },
    },
  },
});
