import { galleryEntries } from './gallery-entries'
import { galleryAssets } from './generated/gallery-assets'
import { mergeGallery } from './merge-gallery'
import notionPhotos from 'virtual:comp-notion-gallery'

const localGroups = galleryEntries.map(({ generation, items }) => ({
  generation,
  items: items.map(({ file, alt }) => ({ ...galleryAssets[file], alt })),
}))

export const galleryGroups = mergeGallery(localGroups, notionPhotos)
