import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Tesseract requests <language>.traineddata.gz by name. Put its
        // cache-busting hash in the directory so the worker can find it.
        assetFileNames(asset) {
          return asset.names.some(name => name.endsWith('.traineddata.gz'))
            ? 'assets/[hash]/[name][extname]'
            : 'assets/[name]-[hash][extname]';
        },
        // Cache the framework separately from evolving extraction rules.
        manualChunks(id) {
          if (id.includes('/node_modules/tesseract.js/')) return 'ocr';
          if (id.includes('/node_modules/')) return 'vendor';
        },
      },
    },
  },
});
