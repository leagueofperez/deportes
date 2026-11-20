import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'

const publicDirectory = new URL('../public/', import.meta.url)
const logo = await readFile(new URL('favicon.svg', publicDirectory))
const socialCard = await readFile(new URL('social-card.svg', publicDirectory))

await mkdir(publicDirectory, { recursive: true })

const iconSizes = [
  ['favicon-16x16.png', 16],
  ['favicon-32x32.png', 32],
  ['apple-touch-icon.png', 180],
  ['android-chrome-192x192.png', 192],
  ['android-chrome-512x512.png', 512],
  ['mstile-150x150.png', 150]
]

for (const [fileName, size] of iconSizes) {
  await sharp(logo)
    .resize(size, size)
    .png()
    .toFile(fileURLToPath(new URL(fileName, publicDirectory)))
}

await sharp(socialCard)
  .resize(1200, 630)
  .png()
  .toFile(fileURLToPath(new URL('social-card.png', publicDirectory)))
