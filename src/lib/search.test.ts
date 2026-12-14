/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PageText, Span } from './preview.ts'
import { findSpans } from './search.ts'

const span = (text: string): Span => ({
  x: 0,
  y: 0,
  width: 10,
  size: 12,
  text,
  family: 'sans',
  bold: false,
  color: [0, 0, 0],
  font: 'Arial',
  scrambled: false,
})
const page = (...texts: string[]): PageText => ({
  width: 612,
  height: 792,
  spans: texts.map(span),
  turned: 0,
  signed: false,
})

test('encuentra sin mayúsculas ni tildes, en todas las páginas', () => {
  const pages = [page('Nombre: Juana Pérez', 'Fecha'), null, page('Firma de JUANA PEREZ')]
  assert.deepEqual(findSpans(pages, 'juana perez'), [
    { page: 0, index: 0, text: 'Nombre: Juana Pérez' },
    { page: 2, index: 0, text: 'Firma de JUANA PEREZ' },
  ])
})

test('sin nada escrito no encuentra nada', () => {
  assert.deepEqual(findSpans([page('Hola')], '  '), [])
})
