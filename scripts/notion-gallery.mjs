import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { loadEnv } from 'vite'
import { createThumbnail } from './gallery-thumbnail.mjs'

const moduleId = 'virtual:comp-notion-gallery'
const maxBytes = 20 * 1024 * 1024

async function download(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > maxBytes) throw new RangeError()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

// Never include a signed URL, a token or a response body in a build error.
async function request(fetchImpl, url, label, decode, options = {}) {
  let response
  try {
    response = await fetchImpl(url, {
      redirect: 'error', signal: AbortSignal.timeout(30_000), ...options,
    })
    if (response.ok) return await decode(response)
  } catch (error) {
    if (error instanceof RangeError && decode === download) throw new Error(`${label} 20 MiB 초과`)
    throw new Error(`${label} 요청 또는 응답 처리 실패`)
  }
  throw new Error(`${label} 실패 (HTTP ${response.status})`)
}

function photoRow(page, index) {
  if (page.in_trash || page.archived || page.is_archived) return
  const props = page.properties
  const label = `노션 갤러리 조회 결과 ${index}번`
  if (props?.['홈페이지 공개']?.checkbox === false) return
  if (props?.['홈페이지 공개']?.checkbox !== true) throw new Error(`${label} 공개 설정 확인 필요`)
  const generation = props.기수?.number
  const order = props.순서?.number
  const files = props.사진?.files
  const title = props.설명?.title
  if (!Number.isSafeInteger(generation) || generation <= 0 ||
      (order !== null && !Number.isFinite(order)) || !Array.isArray(title)) {
    throw new Error(`${label} 기수(양의 정수), 순서(숫자), 설명(제목) 확인 필요`)
  }
  const url = files?.[0]?.file?.url
  if (files?.length !== 1 || files[0].type !== 'file' || !URL.canParse(url) ||
      new URL(url).protocol !== 'https:') {
    throw new Error(`${label} 사진에 직접 업로드한 파일 한 장 필요`)
  }
  const alt = title.map(part => part.plain_text).join('').trim() || `${generation}기 활동 사진`
  return { generation, order: order ?? Infinity, id: page.id, url, alt, label }
}

async function readRows(token, dataSourceId, fetchImpl) {
  const endpoint = `https://api.notion.com/v1/data_sources/${dataSourceId}/query`
  const rows = []
  const cursors = new Set()
  let cursor
  let index = 0
  do {
    const page = await request(fetchImpl, endpoint, '노션 갤러리 조회', res => res.json(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': '2026-12-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filter: { property: '홈페이지 공개', checkbox: { equals: true } },
        page_size: 100,
        start_cursor: cursor,
      }),
    })
    if (!Array.isArray(page?.results) || typeof page.has_more !== 'boolean' ||
        page.request_status?.incomplete_reason) {
      throw new Error('노션 갤러리 조회 결과가 완전하지 않습니다.')
    }
    for (const entry of page.results) {
      const row = photoRow(entry, ++index)
      if (row) rows.push(row)
    }
    if (!page.has_more) break
    cursor = page.next_cursor
    if (!cursor || cursors.has(cursor)) throw new Error('노션 갤러리 다음 페이지 확인 실패')
    cursors.add(cursor)
  } while (cursor)
  return rows.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

export async function buildNotionPhotos(env, emit, fetchImpl = fetch) {
  const token = env.NOTION_TOKEN?.trim()
  const id = env.NOTION_GALLERY_DATA_SOURCE_ID?.trim()
  if (!token && !id) return []
  if (!token || !/^[a-f0-9]{32}$/i.test(id?.replaceAll('-', '') ?? '')) {
    throw new Error('NOTION_TOKEN 및 NOTION_GALLERY_DATA_SOURCE_ID 설정을 확인하세요.')
  }

  const rows = await readRows(token, id, fetchImpl)
  const photos = []
  const assets = new Map()
  for (const { url, generation, alt, label } of rows) {
    // Upload URLs expire. Only send authorization to api.notion.com, never to the file host.
    const bytes = await request(fetchImpl, url, label, download)
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 32)
    if (!assets.has(hash)) {
      let metadata, thumbnail
      try {
        metadata = await sharp(bytes, { limitInputPixels: 64_000_000 }).metadata()
        if (!['jpeg', 'png', 'webp'].includes(metadata.format) || metadata.pages > 1) {
          throw new Error()
        }
        thumbnail = await createThumbnail(bytes, metadata)
      } catch {
        throw new Error(`${label} 사진 확인 필요 (정지 JPG, PNG, WebP, 최대 6400만 픽셀)`)
      }
      assets.set(hash, {
        image: emit(`${hash}.${metadata.format}`, bytes),
        thumbnail: emit(`${hash}-thumb.webp`, thumbnail.data),
        thumbnailWidth: thumbnail.info.width,
        thumbnailHeight: thumbnail.info.height,
      })
    }
    photos.push({ generation, alt, ...assets.get(hash) })
  }
  return photos
}

// Vite includes only the current build's published assets. No writes to src or public.
export function notionGallery() {
  let config
  return {
    name: 'comp-notion-gallery',
    configResolved(resolved) { config = resolved },
    resolveId(id) {
      if (id === moduleId) return '\0' + moduleId
    },
    async load(id) {
      if (id !== '\0' + moduleId) return
      if (config.command !== 'build') return 'export default []'
      const env = loadEnv(config.mode, config.envDir, 'NOTION_')
      const photos = await buildNotionPhotos(env, (name, source) => {
        const fileName = `assets/notion/${name}`
        this.emitFile({ type: 'asset', fileName, source })
        return config.base + fileName
      })
      return `export default ${JSON.stringify(photos)}`
    },
  }
}
