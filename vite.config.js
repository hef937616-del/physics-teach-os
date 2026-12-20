import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  root: path.resolve('client'),
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3860',
      '/uploads': 'http://127.0.0.1:3860',
      '/exports': 'http://127.0.0.1:3860'
    }
  },
  build: {
    outDir: path.resolve('dist/client'),
    emptyOutDir: true
  }
});
