import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const local = { host: 'localhost', port: 3000, strictPort: true }

export default defineConfig({
  plugins: [react()],
  server: local,
  preview: local,
})
