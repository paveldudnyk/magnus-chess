import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Относительная база: собранное приложение работает и из подпапки сайта.
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      // Имена картинок — только хеш: по словам в имени файла блокировщики режут баннеры.
      output: { assetFileNames: 'assets/[hash][extname]' },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
})
