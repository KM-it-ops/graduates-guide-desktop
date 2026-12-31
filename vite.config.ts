import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { previewMiddleware } from './scripts/preview-server.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'graduates-guide-preview',
      configureServer(server) {
        server.middlewares.use(previewMiddleware);
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: 'es2021',
    minify: !process.env.TAURI_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_DEBUG,
  },
});
