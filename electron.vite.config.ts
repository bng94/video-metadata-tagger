import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Path aliases, kept in step with "paths" in tsconfig.json.
const SHARED_ALIASES = { '@shared': resolve('src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: { ...SHARED_ALIASES, '@main': resolve('src/main') } },
  },
  preload: {
    resolve: { alias: SHARED_ALIASES },
  },
  renderer: {
    resolve: {
      alias: { ...SHARED_ALIASES, '@features': resolve('src/renderer/features'), '@utils': resolve('src/renderer/utils'),
        '@components': resolve('src/renderer/components'),
        '@hooks': resolve('src/renderer/hooks'),
      },
    },
    plugins: [react()],
  },
})
