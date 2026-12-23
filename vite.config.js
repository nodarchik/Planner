import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');

// PLANS=demo (comma list) picks the built-in plans a build ships; default all. The first of them opens without ?p=, palace1 if it is there.
const BUILT_IN = ['palace1', 'demo'],
  ship = (process.env.PLANS || BUILT_IN.join()).split(',').map((s) => s.trim()),
  unknown = ship.filter((id) => !BUILT_IN.includes(id));
if (unknown.length) throw new Error(`PLANS: unknown plan ${unknown.join(', ')}`);
const plansDefine = {
  'import.meta.env.VITE_SHIP_PALACE1': String(ship.includes('palace1')),
  'import.meta.env.VITE_SHIP_DEMO': String(ship.includes('demo')),
  'import.meta.env.VITE_OPEN_ID': JSON.stringify(ship.includes('palace1') ? 'palace1' : ship[0]),
};
// index.html is written for palace1: a build without it must not carry its name, camera list or tables
const stripPalace1 = {
  name: 'strip-palace1',
  transformIndexHtml: (html) =>
    ship.includes('palace1')
      ? html
      : html
          .replace(/<title>.*?<\/title>/, '<title>Apartment</title>')
          .replace(/<h1>.*?<\/h1>/, '<h1>Apartment</h1>')
          .replace(/(<select id="view"[^>]*>)[\s\S]*?(<\/select>)/, '$1$2')
          .replace(/<(h2|table|p) data-palace1>[\s\S]*?<\/\1>/g, ''),
};

// boot.js imports the app after the plan is known: preload its chunks so they load beside the entry
const preloadApp = {
  name: 'preload-app',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      const app = Object.values(bundle || {}).find((c) => c.name === 'main' && c.imports);
      return [app?.fileName, ...(app?.imports || [])]
        .filter((f) => f && !html.includes(f))
        .map((f) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: true, href: `/${f}` },
          injectTo: 'head',
        }));
    },
  },
};

// `npm run build` → dist/ for Vercel (code + public/ assets).
// `npm run build:single` → dist-single/index.html, one self-contained file for the Claude artifact:
// no external models, scanned maps or sky (the procedural fallbacks are used), fonts still come from Google Fonts.
export default defineConfig(({ mode }) =>
  mode === 'single'
    ? {
        plugins: [stripPalace1, viteSingleFile()],
        publicDir: false,
        define: { ...plansDefine, 'import.meta.env.VITE_NO_ASSETS': '"1"' },
        build: { outDir: 'dist-single', chunkSizeWarningLimit: 4000 },
      }
    : {
        plugins: [stripPalace1, preloadApp],
        define: plansDefine,
        build: {
          chunkSizeWarningLimit: 1200,
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  { name: 'three', test: /node_modules\/three\//, priority: 2 },
                  { name: 'pathtracer', test: /three-gpu-pathtracer|three-mesh-bvh/, priority: 1 },
                ],
              },
            },
          },
        },
        optimizeDeps: { entries: ['index.html'] },
        server: {
          watch: {
            ignored: [
              root + '/.claude/**',
              '**/dist/**',
              '**/dist-single/**',
              '**/shots/**',
              '**/renders/**',
              '**/baseline/**',
            ],
          },
        },
      },
); // dev: worktrees under this project's .claude/ (absolute path, so a checkout inside .claude/worktrees still gets HMR) and build output must not reload the page
