import node from '@astrojs/node'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

import { aliases } from './aliases.js'

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  session: false,
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: aliases
    }
  }
})
