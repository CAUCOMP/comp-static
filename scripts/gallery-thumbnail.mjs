import sharp from 'sharp'

export async function createThumbnail(source, metadata) {
  const { width, height } = metadata ?? await sharp(source).metadata()
  const size = Math.min(800, width, height)
  return sharp(source)
    .rotate()
    .resize(size, size, { fit: 'cover', position: 'centre', withoutEnlargement: true })
    .webp({ quality: 82, effort: 4 })
    .toBuffer({ resolveWithObject: true })
}
