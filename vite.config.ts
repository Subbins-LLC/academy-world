import { defineConfig, configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // A new id on every build: appended to model URLs so phones never keep an old character model after a deploy.
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  // Screenshot folders hold evidence (and, once, a copied source tree): never discover tests there.
  test: { exclude: [...configDefaults.exclude, 'screenshots/**', 'dist/**', 'functions/lib/**'] },
})
