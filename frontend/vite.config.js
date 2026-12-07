import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      port: parseInt(env.VITE_APP_PORT),
      allowedHosts: ['saralsamadhan.in', 'erp.saralsamadhan.in', 'cargoyaan.saralsamadhan.in']
    },
    preview: {
      port: parseInt(env.VITE_APP_PORT),
      allowedHosts: ['saralsamadhan.in', 'erp.saralsamadhan.in', 'cargoyaan.saralsamadhan.in']
    }
  }
})
