/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultSettings, type Settings } from './goals.ts'
import { translate } from './i18n.ts'
import { rowPlan } from './rowPlan.ts'

const t = translate('es')
const withSettings = (patch: Partial<Settings>) => ({ ...defaultSettings, ...patch })
const shrink = (name: string, patch: Partial<Settings>) =>
  rowPlan('shrink', 'image', name, withSettings(patch), t)

test('al comprimir, un formato nuevo se promete solo si es seguro', () => {
  const upTo = t('plan.upTo', 1600)
  assert.equal(shrink('foto.jpg', { preset: 'whatsapp' }), t('plan.shrink.keeps') + upTo)
  assert.equal(
    shrink('captura.png', { preset: 'whatsapp' }),
    t('plan.shrink.lighter', 'JPG') + upTo,
  )
  assert.equal(
    shrink('IMG_0042.HEIC', { preset: 'whatsapp' }),
    t('plan.shrink.image', 'JPG') + upTo,
  )
  assert.equal(shrink('foto.jpg', { preset: 'weight' }), t('plan.shrink.imageSame'))
  assert.equal(shrink('IMG_0042.HEIC', { preset: 'weight' }), t('plan.shrink.image', 'JPG'))
  assert.equal(shrink('plano.tiff', { preset: 'weight' }), t('plan.shrink.image', 'PNG'))
  assert.equal(
    shrink('IMG_0042.HEIC', { preset: 'web' }),
    t('plan.shrink.either', { a: 'WebP', b: 'JPG' }) + t('plan.upTo', 1920),
  )
})

test('al convertir, cada fila dice a qué pasa y avisa si ya está en ese formato', () => {
  const convert = (kind: 'image' | 'pdf' | 'text', name: string, patch: Partial<Settings> = {}) =>
    rowPlan('convert', kind, name, withSettings(patch), t)
  assert.equal(convert('image', 'foto.jpeg'), t('plan.convert.same', 'JPG'))
  assert.equal(convert('image', 'foto.png'), t('plan.convert.to', 'JPG'))
  assert.equal(convert('image', 'foto.png', { format: 'pdf' }), t('plan.convert.pdf'))
  assert.equal(convert('pdf', 'a.pdf', { pdfTo: 'split' }), t('plan.convert.split'))
  assert.equal(convert('pdf', 'a.pdf', { pdfTo: 'markdown' }), t('plan.convert.text'))
  assert.equal(convert('text', 'a.txt'), t('plan.convert.text'))
  assert.equal(convert('text', 'LEEME.MD'), t('result.alreadyMarkdown'))
})

test('cambiar tamaño no promete una medida exacta y avisa el formato que cambia', () => {
  const resize = (name: string) => rowPlan('resize', 'image', name, withSettings({ side: 1280 }), t)
  assert.equal(resize('foto.png'), t('plan.resize', 1280))
  assert.equal(resize('foto.heic'), t('plan.resize.as', { n: 1280, format: 'JPG' }))
})

test('lo que queda afuera dice por qué', () => {
  assert.equal(rowPlan('resize', 'pdf', 'a.pdf', defaultSettings, t), t('plan.skip.resize'))
  assert.equal(rowPlan('join', 'text', 'a.txt', defaultSettings, t), t('plan.skip.join'))
  assert.equal(rowPlan('pages', 'pdf', 'a.pdf', defaultSettings, t), null)
})
