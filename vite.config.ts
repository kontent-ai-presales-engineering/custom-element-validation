import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

// https://vitejs.dev/config/
export default defineConfig({
  // Relative asset paths, so the build also works when hosted in a sub folder.
  base: './',
  plugins: [react(), basicSsl()],
  server: {
    port: 5173,
    strictPort: true,
  },
})
