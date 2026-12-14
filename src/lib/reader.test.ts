/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Span } from './preview.ts'
import { gapBetween, hitRange, renderWidth, stepZoom } from './reader.ts'

const span = (text: string, x: number, y: number, width = 40): Span => ({
  x,
  y,
  width,
  size: 12,
  text,
  family: 'sans',
  bold: false,
  color: [0, 0, 0],
  font: 'Helvetica',
  scrambled: false,
})

test('el zoom pasa al escalón de al lado y no se sale de los extremos', () => {
  assert.equal(stepZoom(100, 1), 110)
  assert.equal(stepZoom(100, -1), 90)
  assert.equal(stepZoom(133, 1), 150)
  assert.equal(stepZoom(133, -1), 125)
  assert.equal(stepZoom(400, 1), 400)
  assert.equal(stepZoom(50, -1), 50)
})

test('la página se dibuja en escalones, con tope', () => {
  assert.equal(renderWidth(600, 1), 768)
  assert.equal(renderWidth(600, 1.5), 1024)
  assert.equal(renderWidth(100, 1), 256)
  assert.equal(renderWidth(5000, 2), 4000)
})

test('al copiar, cada renglón termina en un salto y las palabras no se pegan', () => {
  assert.equal(gapBetween(span('Hola', 72, 100), span('mundo', 120, 100)), ' ')
  assert.equal(gapBetween(span('Hola', 72, 100), span('a', 112.5, 100)), '')
  assert.equal(gapBetween(span('Hola ', 72, 100), span('mundo', 120, 100)), '')
  assert.equal(gapBetween(span('Hola', 72, 100), span('Chau', 72, 116)), '\n')
})

test('lo buscado se marca en su lugar del tramo, sin mirar tildes ni mayúsculas', () => {
  assert.deepEqual(hitRange('Juan Pérez', 'perez'), { from: 5, to: 10 })
  assert.deepEqual(hitRange('abcd', 'b'), { from: 1, to: 2 })
  assert.equal(hitRange('abcd', 'x'), null)
  assert.equal(hitRange('abcd', '  '), null)
})
