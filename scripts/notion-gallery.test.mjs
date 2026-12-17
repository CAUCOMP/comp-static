import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { galleryEntries } from '../src/data/gallery-entries.js'
import { mergeGallery } from '../src/data/merge-gallery.js'
import { buildNotionPhotos } from './notion-gallery.mjs'

const env = {
  NOTION_TOKEN: 'dummy-test-token',
  NOTION_GALLERY_DATA_SOURCE_ID: '11111111-2222-3333-4444-555555555555',
}
const endpoint = `https://api.notion.com/v1/data_sources/${env.NOTION_GALLERY_DATA_SOURCE_ID}/query`
const fileUrl = id => `https://files.example/${id}?signed=test-secret`
const row = (id, order, published = true) => ({
  id,
  properties: {
    기수: { number: 41 },
    순서: { number: order },
    설명: { title: [{ plain_text: '활동 ' }, { plain_text: id }] },
    사진: { files: [{ type: 'file', file: { url: fileUrl(id) } }] },
    '홈페이지 공개': { checkbox: published },
  },
})
const page = (results, next_cursor = null) =>
  Response.json({ results, has_more: Boolean(next_cursor), next_cursor })
const image = (format = 'jpeg', width = 900, height = 850) =>
  sharp({ create: { width, height, channels: 3, background: '#345' } }).toFormat(format).toBuffer()
const onlyRows = rows => url => {
  assert.equal(url, endpoint)
  return page(rows)
}

test('연동 미설정 시 외부 요청 없이 기존 갤러리를 유지한다', async () => {
  assert.deepEqual(await buildNotionPhotos({}, assert.fail, assert.fail), [])
  assert.deepEqual(mergeGallery(galleryEntries, []), galleryEntries)
})

test('환경 변수가 일부만 있거나 잘못된 경우 건너뛰지 않고 실패한다', async () => {
  for (const key of Object.keys(env)) {
    await assert.rejects(buildNotionPhotos({ ...env, [key]: '' }, assert.fail, assert.fail), /NOTION_TOKEN/)
  }
  await assert.rejects(buildNotionPhotos({ ...env, NOTION_GALLERY_DATA_SOURCE_ID: 'bad' }), /DATA_SOURCE/)
})

test('모든 페이지를 읽고 공개 사진만 정렬하며 인증 정보와 임시 URL을 내보내지 않는다', async () => {
  const requests = []
  const bytes = await image()
  const emitted = new Map()
  const photos = await buildNotionPhotos(env, (path, data) => {
    emitted.set(path, data)
    return path
  }, (url, options) => {
    requests.push({ url, options })
    if (url !== endpoint) return new Response(bytes)
    if (JSON.parse(options.body).start_cursor) return page([row('b', 1), row('a', 1)])
    return page([row('d', null), row('c', 2), row('private', 1, false),
      { ...row('old', 1), in_trash: true }], 'next')
  })
  assert.deepEqual(requests.map(r => r.url), [endpoint, endpoint, ...['a', 'b', 'c', 'd'].map(fileUrl)])
  assert.equal(JSON.parse(requests[1].options.body).start_cursor, 'next')
  for (const { url, options } of requests) {
    assert.equal(options.redirect, 'error')
    if (url === endpoint) {
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, `Bearer ${env.NOTION_TOKEN}`)
      assert.deepEqual(JSON.parse(options.body).filter, { property: '홈페이지 공개', checkbox: { equals: true } })
    } else {
      assert.equal(options.headers, undefined)
    }
  }
  assert.doesNotMatch(JSON.stringify(photos), /dummy-test-token|test-secret|private|files.example|old/)
  assert.deepEqual(photos.map(p => p.alt), ['활동 a', '활동 b', '활동 c', '활동 d'])
  assert.equal(emitted.size, 2)
  assert.deepEqual(emitted.get(photos[0].image), bytes)
  const thumb = await sharp(emitted.get(photos[0].thumbnail)).metadata()
  assert.deepEqual([thumb.format, thumb.width, thumb.height], ['webp', 800, 800])
  assert.equal(mergeGallery([], photos)[0].items.length, 1)
})

test('설명이 비면 기수를 사용하고 작은 PNG와 WebP는 확대하지 않는다', async () => {
  const input = row('small', null)
  input.properties.설명.title = []
  for (const format of ['png', 'webp']) {
    const bytes = await image(format, 20, 10)
    const [photo] = await buildNotionPhotos(env, path => path, url =>
      url === endpoint ? page([input]) : new Response(bytes))
    assert.equal(photo.alt, '41기 활동 사진')
    assert.deepEqual([photo.thumbnailWidth, photo.thumbnailHeight], [10, 10])
  }
})

test('기존 모든 사진과 순서를 보존하고 신규 및 통합 기수에 추가한다', () => {
  const local = galleryEntries.map(({ generation, items }) => ({
    generation, items: items.map(({ file, alt }) => ({ image: file, alt })),
  }))
  const before = structuredClone(local)
  const result = mergeGallery(local, [41, 35, 40, 38, 34, 36].map(generation =>
    ({ generation, image: 'new-' + generation })))
  assert.deepEqual(local, before)
  assert.deepEqual(result.map(g => g.generation), [41, 40, 39, 38, 37, '34 & 35 & 36'])
  for (const { generation, items } of before) {
    assert.deepEqual(result.find(g => g.generation === generation).items.slice(0, items.length), items)
  }
  assert.deepEqual(result.at(-1).items.slice(-3).map(p => p.image), ['new-35', 'new-34', 'new-36'])
})

test('공개 해제 이후에는 노션 항목만 빌드에서 빠진다', async () => {
  for (const rows of [[], [row('private', 1, false)]]) {
    const added = await buildNotionPhotos(env, assert.fail, onlyRows(rows))
    assert.deepEqual(added, [])
    assert.deepEqual(mergeGallery(galleryEntries, added), galleryEntries)
  }
})

test('공개 행의 기수 오류, 누락, 여러 파일, 외부 링크는 다운로드 전에 중단한다', async () => {
  for (const invalid of [
    { 기수: { number: 0 } }, { 순서: {} }, { 사진: { files: [] } }, { 설명: {} },
    { 사진: { files: [{ type: 'external', external: { url: fileUrl('url') } }] } },
    { 사진: { files: [{ type: 'file', file: { url: 'http://example.org/' } }] } },
    { 사진: { files: Array(2).fill({ type: 'file', file: { url: fileUrl('x') } }) } },
  ]) {
    const item = row('bad', 1)
    Object.assign(item.properties, invalid)
    await assert.rejects(buildNotionPhotos(env, assert.fail, onlyRows([item])), /확인 필요|파일 한 장/)
  }
})

test('조회 실패, 불완전한 응답, 반복 커서를 빈 갤러리로 처리하지 않는다', async () => {
  const attempt = fetch => buildNotionPhotos(env, assert.fail, fetch)
  await assert.rejects(attempt(() => new Response(null, { status: 403 })), /HTTP 403/)
  await assert.rejects(attempt(() => Response.json({ results: [] })), /완전하지/)
  await assert.rejects(attempt(() => Response.json({
    results: [], has_more: false, request_status: { incomplete_reason: 'query_limit_reached' },
  })), /완전하지/)
  await assert.rejects(attempt(() => page([], 'repeated')), /다음 페이지/)
})

test('다운로드 실패, 크기 초과, 손상 파일은 URL을 출력하지 않고 실패한다', async () => {
  const attempt = download => buildNotionPhotos(env, assert.fail, url =>
    url === endpoint ? page([row('signed', 1)]) : download(url))
  await assert.rejects(attempt(url => { throw new Error(url) }), error =>
    error.message.includes('처리 실패') && !error.message.includes('test-secret'))
  await assert.rejects(attempt(() => new Response(null, { status: 403 })), /HTTP 403/)
  await assert.rejects(attempt(() => new Response(Buffer.alloc(20 * 1024 * 1024 + 1))), /20 MiB/)
  await assert.rejects(attempt(() => new Response('not an image')), /사진 확인 필요/)
})
