import { defineConfig } from "vite";
import { resolve, join } from "node:path";
import { readdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";

// Slims what ships, without touching how the walk looks or works:
//  - the town data files are rewritten with no spaces or line breaks (the same data,
//    about 30% fewer raw bytes to parse; the source files stay readable), and
//  - public/photos holds reference pictures that only the facade-compare script reads
//    from the repository. No page, script or function loads them from the site, so
//    they are left out of the built site (they stay in the repository).
function slimBuild() {
  let outDir = "";
  return {
    name: "slim-build",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const out = outDir;
      const data = join(out, "data");
      if (existsSync(data)) {
        for (const name of readdirSync(data)) {
          if (!name.endsWith(".json")) continue;
          const file = join(data, name);
          const text = readFileSync(file, "utf8");
          writeFileSync(file, JSON.stringify(JSON.parse(text)));
        }
      }
      rmSync(join(out, "photos"), { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  base: "/ghost-town/",
  plugins: [slimBuild()],
  server: { host: "0.0.0.0", port: 4179, strictPort: true },
  preview: { host: "0.0.0.0", port: 4179, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        contribute: resolve(import.meta.dirname, "contribute.html"),
        reconstruction: resolve(import.meta.dirname, "reconstruction.html"),
        architecturalDetails: resolve(import.meta.dirname, "details/index.html"),
        adminReconstruction: resolve(import.meta.dirname, "admin/reconstruction.html"),
        admin: resolve(import.meta.dirname, "admin/index.html"),
        renderings: resolve(import.meta.dirname, "admin/renderings.html"),
        advertisers: resolve(import.meta.dirname, "admin/advertisers.html"),
        photos: resolve(import.meta.dirname, "admin/photos.html"),
      },
    },
  },
});
