import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Carregada só ao exportar; sem isto, o primeiro uso recarrega a página em desenvolvimento.
  optimizeDeps: { include: ['jspdf'] },
  // Endereços relativos, porque o site publicado fica dentro de uma pasta.
  base: './',
  // No Windows, os outros pools falham quando o terminal abre em "c:\" minúsculo, como no VS Code.
  test: { pool: 'vmThreads' },
});
