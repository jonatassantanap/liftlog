import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// base './' = caminhos relativos: o app funciona na raiz do domínio ou em qualquer subpasta
// (ex.: GitHub Pages em /usuario/repo/).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
});
