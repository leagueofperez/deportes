import vercel from '@astrojs/vercel'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

import { aliases } from './aliases.js'

export default defineConfig({
  output: 'server',
  adapter: vercel(),
  session: false,
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: aliases
    }
  }
})
