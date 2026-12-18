// Run with node scripts/generate-hero-images.mjs when replacing the original artwork.
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const logo = name => fileURLToPath(new URL(`../src/assets/logo/${name}`, import.meta.url))
const source = sharp(logo('bgLogo.png'))
const previewWidth = 440

for (const width of [previewWidth, 1280, 1920, 3200]) {
  const name = `bgLogo-${width === previewWidth ? 'preview' : width}.webp`
  const { size } = await source.clone()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: width === previewWidth ? 82 : 92, effort: 6 })
    .toFile(logo(name))
  console.log(`${name}  ${size} bytes`)
}
