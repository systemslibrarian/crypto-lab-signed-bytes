import { defineConfig } from 'vitest/config'
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'signed-bytes-python-kit.zip', prefix: 'signed-bytes-python-kit' }),
  ],
  base: '/crypto-lab-signed-bytes/',
  build: { target: 'es2022' },
  server: {
    port: 5173,
    host: true,
  },
  test: {
    // Keep Playwright e2e specs out of the Vitest run.
    include: ['src/**/*.test.ts'],
  },
})
