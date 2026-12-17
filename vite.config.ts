import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // A new id on every build: appended to model URLs so phones never keep an old character model after a deploy.
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
})
