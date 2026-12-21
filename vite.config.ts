/// <reference types="vitest/config" />
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { parse } from 'yaml';

// Content is written in YAML (friendlier for long Polish text) and turned into JSON at build time,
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

// Pages: / (landing), /play/ (the game), /admin/ (owner only), /characters/ (a turntable of the models). Served by Cloudflare Pages from dist/.
export default defineConfig({
  plugins: [yamlContent()],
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
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
});
