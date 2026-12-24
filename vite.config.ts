import fs from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Serves the OCR engine from this site, so no third-party script is ever loaded. */
function selfHostedOcr(): Plugin {
  const worker = path.resolve(import.meta.dirname, 'node_modules/tesseract.js/dist/worker.min.js');
  const coreDir = path.resolve(import.meta.dirname, 'node_modules/tesseract.js-core');
  const files = new Map<string, string>([
    ['worker.min.js', worker],
    ...fs.readdirSync(coreDir).filter((f) => /lstm\.wasm\.js$/.test(f)).map((f): [string, string] => [f, path.join(coreDir, f)]),
  ]);
  return {
    name: 'self-hosted-ocr',
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const file = files.get((req.url ?? '').slice(1).split('?')[0]);
        if (!file) return next();
        res.setHeader('Content-Type', 'text/javascript');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const [name, file] of files) {
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: fs.readFileSync(file) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), selfHostedOcr()],
  build: {
    chunkSizeWarningLimit: 700,
    // The security policy allows fonts from this site only, not fonts embedded in the CSS.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
});
