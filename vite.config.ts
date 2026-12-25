/// <reference types="vitest/config" />
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { parse } from 'yaml';

// Content is written in YAML (friendlier for long texts) and turned into JSON at build time,
// so the browser never ships a YAML parser.
function yamlContent(): Plugin {
  return {
    name: 'languageborne-yaml',
    transform(code, id) {
      if (!/\.ya?ml$/.test(id.split('?')[0])) return null;
      return { code: `export default ${JSON.stringify(parse(code))};`, map: null };
    },
  };
}

// What the game needs first is named in the HTML, so the browser starts all of it at once instead of finding out file by
// file: /play/ loads it, and the start screen fetches it quietly in the background.
function early(): Plugin {
  return {
    name: 'languageborne-early',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const play = ctx.path.endsWith('/play/index.html');
        if (!ctx.bundle || !(play || ctx.path === '/index.html')) return;
        const files = Object.values(ctx.bundle);
        const main = files.find(f => f.type === 'chunk' && !!f.facadeModuleId?.endsWith('/src/game/main.ts'));
        const boot = files.find(f => f.type === 'chunk' && !!f.facadeModuleId?.endsWith('/play/index.html'));
        const models = files.filter(f => f.type === 'asset' && /\/(traveler|clips)-[\w-]{8}\.glb$/.test('/' + f.fileName.split('/').slice(1).join('/')) && !f.fileName.includes('clips-more'));
        if (main?.type !== 'chunk' || !boot || models.length !== 2) throw new Error('early: the game\'s first files were not found');
        const js = new Set<string>();
        const walk = (n: string) => { if (js.has(n)) return; js.add(n); const f = ctx.bundle![n]; if (f?.type === 'chunk') f.imports.forEach(walk); };
        walk(main.fileName);
        const tag = (attrs: Record<string, string | boolean>) => ({ tag: 'link', attrs, injectTo: 'head' as const });
        return play
          ? [...[...js].filter(n => n !== boot.fileName).map(n => tag({ rel: 'modulepreload', crossorigin: true, href: '/' + n })), ...models.map(m => tag({ rel: 'preload', as: 'fetch', crossorigin: true, href: '/' + m.fileName }))]
          : [...new Set([boot.fileName, ...js, ...models.map(m => m.fileName)])].map(n => tag({ rel: 'prefetch', crossorigin: true, href: '/' + n }));
      },
    },
  };
}

// Pages: / (landing), /play/ (the game), /admin/ (owner only), /characters/ (a turntable of the models). Served by Cloudflare Pages from dist/.
export default defineConfig({
  plugins: [yamlContent(), early()],
  server: { port: 5174 },
  test: { environment: 'node' },
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        play: resolve(__dirname, 'play/index.html'),
        admin: resolve(__dirname, 'admin/index.html'),
        characters: resolve(__dirname, 'characters/index.html'),
      },
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            // the words and stories change often, the engine rarely: kept apart so a visitor fetches only what changed
            // (each language laid over the Polish is a file of its own, fetched only by who plays it)
            { name: 'french', test: /[\\/]content[\\/]locales[\\/]fr[\\/].*\.ya?ml$/ },
            { name: 'content', test: /[\\/]content[\\/].*\.ya?ml$/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
});
