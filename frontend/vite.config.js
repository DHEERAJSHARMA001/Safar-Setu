import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function servePublicMjs() {
  return {
    name: 'serve-public-mjs',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url && req.url.startsWith('/models/') && req.url.includes('.mjs')) {
          const cleanUrl = req.url.split('?')[0];
          const filePath = path.resolve(__dirname, 'public', cleanUrl.replace(/^\//, ''));
          if (fs.existsSync(filePath)) {
            res.setHeader('Content-Type', 'application/javascript');
            res.end(fs.readFileSync(filePath));
            return;
          }
        }
        next();
      });
    },
  };
}

// Enable HTTPS by default for mobile smartphone camera & sensor permissions over local Wi-Fi.
// To run in plain HTTP mode (e.g. for USB port forwarding and browser testing), set useHttps to false.
const useHttps = process.env.VITE_HTTPS === 'true';

export default defineConfig({
  plugins: [
    servePublicMjs(),
    react(),
    tailwindcss(),
    ...(useHttps ? [basicSsl()] : []),
  ],
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  server: {
    port: 5173,
    host: '0.0.0.0', // allow network access for smartphone testing
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8000',
        ws: true,
      },
    },
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
  },
});
