import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function readCargoVersion(): string {
  const cargoPath = path.resolve(__dirname, 'src-tauri/Cargo.toml');
  const raw = fs.readFileSync(cargoPath, 'utf-8');
  const match = raw.match(/\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);
  return match ? match[1] : '2.7.0';
}

const APP_VERSION = readCargoVersion();

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
  },
  define: {
    __AVALOS_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    {
      name: 'avalos-version-html',
      transformIndexHtml(html) {
        return html.replace(/__AVALOS_VERSION__/g, APP_VERSION);
      },
    },
  ],
  build: {
    outDir: 'dist-web',
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild',
  },
});
