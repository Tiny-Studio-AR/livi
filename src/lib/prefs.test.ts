/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultPrefs, restorePrefs } from './prefs.ts'

test('sin nada guardado, Livi sigue a Windows y muestra la bienvenida', () => {
  assert.deepEqual(restorePrefs(null), defaultPrefs)
  assert.equal(defaultPrefs.onboarded, false)
  assert.equal(defaultPrefs.dest, null)
})

test('lo que no se reconoce vuelve a lo de siempre, dato por dato', () => {
  const kept = restorePrefs({ language: 'en', theme: 'azul', dest: '  ', onboarded: 'sí' })
  assert.deepEqual(kept, { language: 'en', theme: 'auto', dest: null, onboarded: false })
  const folder = restorePrefs({ theme: 'dark', dest: 'D:\\Livi', onboarded: true })
  assert.deepEqual(folder, { language: 'auto', theme: 'dark', dest: 'D:\\Livi', onboarded: true })
})
