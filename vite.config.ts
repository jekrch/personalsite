import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import seo from './seo'

export default defineConfig({
  // absolute, so assets resolve from any path the router serves (and from 404.html)
  base: '/',
  plugins: [react(), seo()],
})
