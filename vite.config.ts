import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { serviceWorker } from './tools/sw-plugin';

export default defineConfig({
  // đường dẫn tương đối để chạy được ở bất kỳ thư mục con nào, ví dụ /guitar-chord-trainer/ trên GitHub Pages
  base: './',
  plugins: [serviceWorker()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        test: resolve(import.meta.dirname, 'test.html'),
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
  },
});
