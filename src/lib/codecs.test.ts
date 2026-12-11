import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codecStore } from './codecs.ts'

test('cada formato busca su extensión en la Store', () => {
  assert.match(codecStore('IMG_0042.HEIC'), /query=HEIF%20Image%20Extensions$/)
  assert.match(codecStore('foto.avif'), /query=AV1%20Video%20Extension$/)
})
