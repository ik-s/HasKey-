import { defineConfig } from 'vite'

const proxy = { '/api': { target: 'http://127.0.0.1:8790', changeOrigin: true } }
export default defineConfig({server: {proxy}, preview: {proxy}})
