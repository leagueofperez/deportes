import { fileURLToPath } from 'node:url'

const fromRoot = (path) => fileURLToPath(new URL(path, import.meta.url))

// Keep specific aliases before the catch-all "@" so they take precedence.
export const aliases = {
  '@components': fromRoot('./src/components'),
  '@docs': fromRoot('./src/docs'),
  '@layouts': fromRoot('./src/layouts'),
  '@lib': fromRoot('./src/lib'),
  '@pages': fromRoot('./src/pages'),
  '@styles': fromRoot('./src/styles'),
  '@app-types': fromRoot('./src/app-types'),
  '@': fromRoot('./src')
}
