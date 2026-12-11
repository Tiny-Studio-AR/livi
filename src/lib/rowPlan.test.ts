/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultSettings } from './goals.ts'
import { translate } from './i18n.ts'
import { rowPlan } from './rowPlan.ts'

const t = translate('es')

test('cada fila dice lo que le va a pasar con lo elegido', () => {
  const web = { ...defaultSettings, preset: 'web' as const }
  assert.equal(rowPlan('shrink', 'image', 'foto.jpg', web, t)?.text, 'Se comprime y sale en WebP')
  const same = { ...defaultSettings, preset: 'weight' as const }
  assert.equal(
    rowPlan('shrink', 'image', 'foto.jpg', same, t)?.text,
    'Se comprime, en el mismo formato',
  )
  const split = { ...defaultSettings, pdfTo: 'split' as const }
  assert.equal(rowPlan('convert', 'pdf', 'a.pdf', split, t)?.text, 'Sale un PDF por cada página')
  assert.equal(rowPlan('convert', 'text', 'a.txt', split, t)?.text, 'Pasa a Markdown (.md)')
  const side = { ...defaultSettings, side: 1280 as const }
  assert.equal(
    rowPlan('resize', 'image', 'foto.png', side, t)?.text,
    'Queda de 1280 px en el lado más largo',
  )
})

test('una foto de celular que conserva el formato igual sale en JPG', () => {
  const same = { ...defaultSettings, preset: 'weight' as const }
  assert.equal(
    rowPlan('shrink', 'image', 'IMG_0042.HEIC', same, t)?.text,
    'Se comprime y sale en JPG',
  )
  assert.equal(rowPlan('shrink', 'image', 'plano.tiff', same, t)?.text, 'Se comprime y sale en PNG')
})

test('lo que queda afuera dice por qué', () => {
  const skipped = rowPlan('resize', 'pdf', 'a.pdf', defaultSettings, t)
  assert.deepEqual(skipped, {
    text: 'Queda afuera: Cambiar tamaño es para imágenes',
    skipped: true,
  })
  assert.equal(rowPlan('join', 'text', 'a.txt', defaultSettings, t)?.skipped, true)
  assert.equal(rowPlan('pages', 'pdf', 'a.pdf', defaultSettings, t), null)
})
