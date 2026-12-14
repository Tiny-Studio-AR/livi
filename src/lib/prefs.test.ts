/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultPrefs, restorePrefs } from './prefs.ts'

test('sin nada guardado, Livi sigue a Windows y muestra la bienvenida', () => {
  const fresh = {
    language: 'auto',
    theme: 'auto',
    dest: null,
    onboarded: false,
    legalSeen: false,
    guideSeen: false,
  }
  assert.deepEqual(restorePrefs(null), fresh)
  assert.deepEqual(restorePrefs('roto'), fresh)
  assert.deepEqual(defaultPrefs, fresh)
})

test('lo que no se reconoce vuelve a lo de siempre, dato por dato', () => {
  const kept = restorePrefs({ language: 'en', theme: 'azul', dest: '  ', onboarded: 'sí' })
  assert.deepEqual(kept, {
    language: 'en',
    theme: 'auto',
    dest: null,
    onboarded: false,
    legalSeen: false,
    guideSeen: false,
  })
  const folder = restorePrefs({
    theme: 'dark',
    dest: 'D:\\Livi',
    onboarded: true,
    legalSeen: false,
    guideSeen: false,
  })
  assert.deepEqual(folder, {
    language: 'auto',
    theme: 'dark',
    dest: 'D:\\Livi',
    onboarded: true,
    legalSeen: false,
    guideSeen: false,
  })
})
