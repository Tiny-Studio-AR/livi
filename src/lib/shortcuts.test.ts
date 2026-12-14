/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shortcutOf } from './shortcuts.ts'

const press = (key: string, ctrlKey = false, extra = {}) => ({
  key,
  ctrlKey,
  shiftKey: false,
  altKey: false,
  ...extra,
})

test('los atajos de siempre hacen lo de siempre', () => {
  assert.equal(shortcutOf(press('o', true), false), 'add')
  assert.equal(shortcutOf(press('V', true), false), 'paste')
  assert.equal(shortcutOf(press('Enter', true), false), 'run')
  assert.equal(shortcutOf(press('Delete'), false), 'remove')
  assert.equal(shortcutOf(press('z', true), false), 'undo')
  assert.equal(shortcutOf(press('Enter'), false), null)
  assert.equal(shortcutOf(press('PageDown'), false), 'next')
  assert.equal(shortcutOf(press('PageUp'), true), null)
  assert.equal(shortcutOf(press('z', true, { shiftKey: true }), false), 'redo')
  assert.equal(shortcutOf(press('y', true), false), 'redo')
  assert.equal(shortcutOf(press('a', true, { shiftKey: true }), false), null)
  assert.equal(shortcutOf(press('p', true), true), 'print')
})

test('escribiendo un nombre, pegar, borrar y deshacer son del campo', () => {
  assert.equal(shortcutOf(press('v', true), true), null)
  assert.equal(shortcutOf(press('z', true), true), null)
  assert.equal(shortcutOf(press('a', true), true), null)
  assert.equal(shortcutOf(press('Delete'), true), null)
  assert.equal(shortcutOf(press('Enter', true), true), 'run')
})

test('F6 cambia de zona también desde un campo de texto', () => {
  assert.equal(shortcutOf(press('F6'), false), 'region')
  assert.equal(shortcutOf(press('F6'), true), 'region')
})

test('Ctrl + F busca, también desde un campo', () => {
  assert.equal(shortcutOf(press('f', true), false), 'find')
  assert.equal(shortcutOf(press('F', true), true), 'find')
})
