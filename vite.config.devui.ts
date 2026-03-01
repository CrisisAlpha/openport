/**
 * Dev-only config: run the chat UI as a normal web app at http://localhost:5173
 * with hot reload. No extension build. Use for quick UI iteration.
 */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  root: '.',
})
