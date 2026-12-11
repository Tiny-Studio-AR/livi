/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canRun, goalsFor, touches } from './goals.ts'

const counts = (image: number, pdf: number, text: number) => ({ image, pdf, text })

test('con un PDF solo, lo primero que se ofrece es comprimir', () => {
  assert.deepEqual(goalsFor(counts(0, 1, 0)), ['shrink', 'join', 'convert', 'pages'])
})

test('cada lista ofrece solo lo que se puede hacer con ella', () => {
  assert.deepEqual(goalsFor(counts(2, 0, 0)), ['shrink', 'join', 'convert', 'resize'])
  assert.deepEqual(goalsFor(counts(0, 0, 1)), ['convert'])
  assert.deepEqual(goalsFor(counts(0, 0, 0)), [])
})

test('juntar pide dos archivos, o una imagen para pasarla a PDF', () => {
  assert.equal(canRun('join', counts(0, 1, 0)), false)
  assert.equal(canRun('join', counts(1, 0, 0)), true)
  assert.equal(canRun('join', counts(1, 1, 0)), true)
  assert.equal(canRun('join', counts(0, 2, 3)), true)
})

test('un texto no se comprime ni se junta, pero sí cambia de formato', () => {
  assert.equal(touches('shrink', 'text'), false)
  assert.equal(touches('join', 'text'), false)
  assert.equal(touches('convert', 'text'), true)
})
