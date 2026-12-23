// Builds the launch page's live preview from a checkout of Enzo. See README.md.
//   node enzo-preview/build.mjs <path to the Enzo checkout, with `pnpm install` done>
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const enzo = resolve(process.argv[2] ?? "");
const web = join(enzo, "clients/web");
if (!process.argv[2] || !existsSync(join(web, "src/App.tsx"))) {
  console.error("Usage: node enzo-preview/build.mjs <path to the Enzo checkout>");
  process.exit(1);
}
const need = createRequire(join(web, "package.json"));
const { build } = await import(pathToFileURL(need.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(need.resolve("@vitejs/plugin-react")).href);
const out = join(here, "../public/enzo/app");
rmSync(out, { recursive: true, force: true });

const modules = join(web, "node_modules");
await build({
  root: here,
  configFile: false,
  base: "/enzo/app/",
  publicDir: false,
  css: { postcss: { plugins: [] } },
  plugins: [
    react(),
    {
      // Enzo's look.css pulls in every script of its fonts; src/fonts.css has the latin ones.
      name: "latin-fonts-only",
      enforce: "pre",
      load(id) {
        if (id.split("?")[0] === join(web, "src/look.css"))
          return readFileSync(join(web, "src/look.css"), "utf8").replace(
            /^@import "@fontsource[^\n]*\n/gm,
            "",
          );
      },
    },
  ],
  resolve: {
    alias: [
      { find: "@enzo-web", replacement: join(web, "src") },
      ...["react", "react-dom", "@enzo/sdk", "@fontsource", "@fontsource-variable"].map((name) => ({
        find: new RegExp(`^${name}(?=/|$)`),
        replacement: join(modules, name),
      })),
    ],
  },
  server: { fs: { strict: false } },
  build: {
    outDir: out,
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0,
    rollupOptions: { input: join(here, "app.html") },
  },
});
