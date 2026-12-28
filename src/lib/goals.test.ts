/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canRun,
  compressOptions,
  defaultSettings,
  fallbackFormat,
  formatOf,
  goalsFor,
  restore,
  sideOf,
  touches,
} from './goals.ts'

const counts = (image: number, pdf: number, text: number, table = 0) => ({
  image,
  pdf,
  text,
  table,
})

test('con un PDF solo, lo primero que se ofrece es comprimir', () => {
  assert.deepEqual(goalsFor(counts(0, 1, 0)), [
    'shrink',
    'join',
    'convert',
    'pages',
    'write',
    'unmark',
  ])
})

test('cada lista ofrece solo lo que se puede hacer con ella', () => {
  assert.deepEqual(goalsFor(counts(2, 0, 0)), ['shrink', 'join', 'convert', 'resize'])
  assert.deepEqual(goalsFor(counts(0, 0, 1)), ['convert'])
  assert.deepEqual(goalsFor(counts(0, 0, 0, 1)), ['convert'])
  assert.deepEqual(goalsFor(counts(0, 0, 0)), [])
})

test('juntar pide dos archivos, o una imagen para pasarla a PDF', () => {
  assert.equal(canRun('join', counts(0, 1, 0)), false)
  assert.equal(canRun('join', counts(1, 0, 0)), true)
  assert.equal(canRun('join', counts(1, 1, 0)), true)
  assert.equal(canRun('join', counts(0, 2, 3)), true)
})

test('el formato de una imagen sale de su extensión, y el que lo reemplaza si no se escribe', () => {
  assert.equal(formatOf('Foto.JPEG'), 'jpg')
  assert.equal(formatOf('logo.webp'), 'webp')
  assert.equal(formatOf('IMG_0042.heic'), null)
  assert.equal(fallbackFormat('IMG_0042.heic'), 'jpg')
  assert.equal(fallbackFormat('plano.tif'), 'png')
  assert.equal(restore({ format: 'pdf' }).format, 'pdf')
})

test('un texto no se comprime ni se junta, pero sí cambia de formato', () => {
  assert.equal(touches('shrink', 'text'), false)
  assert.equal(touches('join', 'text'), false)
  assert.equal(touches('convert', 'text'), true)
})

test('lo guardado de otra versión o roto vuelve a lo de siempre, dato por dato', () => {
  assert.deepEqual(restore(null), defaultSettings)
  assert.deepEqual(restore('whatsapp'), defaultSettings)
  const kept = restore({
    preset: 'custom',
    level: 'ultra',
    custom: { format: 'webp', quality: 5, maxSide: 1200 },
    side: 'custom',
    customSide: 99999,
  })
  assert.equal(kept.preset, 'custom')
  assert.equal(kept.level, defaultSettings.level)
  assert.deepEqual(kept.custom, { format: 'webp', quality: 80, maxSide: 1200 })
  assert.equal(kept.side, 'custom')
  assert.equal(kept.customSide, defaultSettings.customSide)
})

test('Ajustar usa lo elegido a mano; los preajustes, lo suyo', () => {
  const custom = { format: 'avif' as const, quality: 55, maxSide: 900 }
  assert.deepEqual(compressOptions({ ...defaultSettings, preset: 'custom', custom }), custom)
  assert.equal(compressOptions({ ...defaultSettings, custom }).format, 'jpg')
  assert.equal(sideOf({ ...defaultSettings, side: 'custom', customSide: 2400 }), 2400)
  assert.equal(sideOf(defaultSettings), 1920)
})
