import { defineConfig } from 'vite';

// GitHub Pages serves this project from /3D-Cartoon-Studio/.
export default defineConfig({
  base: '/3D-Cartoon-Studio/',
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'three-vendor': ['three']
        }
      }
    }
  }
});
