/// <reference types="node" />
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `table.ts` también llama al motor: acá se prueba lo que no lo necesita.
registerHooks({
  resolve: (name, context, next) =>
    name === '@tauri-apps/api/core'
      ? { url: 'data:text/javascript,export const invoke = () => {}', shortCircuit: true }
      : next(name, context),
})
const { areaOf, columnName, columnsBetween, inArea, offsetsOf, stepCell } =
  await import('./table.ts')

test('las columnas se llaman como en Excel', () => {
  assert.deepEqual([0, 25, 26, 51, 52, 701, 702].map(columnName), [
    'A',
    'Z',
    'AA',
    'AZ',
    'BA',
    'ZZ',
    'AAA',
  ])
})

test('un área es la misma desde cualquiera de sus esquinas', () => {
  const area = { top: 1, left: 2, bottom: 5, right: 4 }
  assert.deepEqual(areaOf({ row: 5, column: 2 }, { row: 1, column: 4 }), area)
  assert.equal(inArea(area, 5, 4), true)
  assert.equal(inArea(area, 6, 4), false)
})

test('solo se dibujan las columnas que se ven', () => {
  const offsets = offsetsOf([100, 50, 200, 80])
  assert.deepEqual(offsets, [0, 100, 150, 350, 430])
  assert.deepEqual(columnsBetween(offsets, 0, 100), { first: 0, last: 0 })
  assert.deepEqual(columnsBetween(offsets, 120, 200), { first: 1, last: 2 })
  assert.deepEqual(columnsBetween(offsets, 400, 9999), { first: 3, last: 3 })
})

test('las teclas mueven sin salirse de la tabla', () => {
  const limits = { firstRow: 1, lastRow: 50, lastColumn: 3, page: 20 }
  const move = (key: string, ctrl: boolean, row: number, column: number) =>
    stepCell(key, ctrl, { row, column }, limits)
  assert.deepEqual(move('ArrowUp', false, 1, 0), { row: 1, column: 0 })
  assert.deepEqual(move('ArrowRight', false, 5, 3), { row: 5, column: 3 })
  assert.deepEqual(move('PageDown', false, 40, 1), { row: 50, column: 1 })
  assert.deepEqual(move('Home', true, 40, 2), { row: 1, column: 0 })
  assert.deepEqual(move('End', false, 7, 0), { row: 7, column: 3 })
  assert.equal(move('a', false, 1, 1), null)
})
