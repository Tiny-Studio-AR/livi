/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { unwritable } from './winAnsi.ts'

test('el castellano entra entero en las fuentes del PDF', () => {
  assert.deepEqual(unwritable('Ñandú, ¿cómo estás? «Sí» – 15 € “ok”\nAdiós'), [])
})

test('lo que no entra se nombra una sola vez', () => {
  assert.deepEqual(unwritable('✓ listo ✓ → ok'), ['✓', '→'])
})
