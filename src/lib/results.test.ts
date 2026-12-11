/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { FileEntry } from './jobs.ts'
import { summarize } from './results.ts'

const file = (entry: Partial<FileEntry> & Pick<FileEntry, 'path' | 'kind'>): FileEntry => ({
  name: entry.path,
  bytes: 1000,
  ...entry,
})

test('el ahorro suma imágenes y PDF de la misma tanda', () => {
  const summary = summarize([
    file({
      path: 'a.jpg',
      kind: 'image',
      status: 'done',
      bytesAfter: 400,
      outputPath: 'a-livi.jpg',
    }),
    file({ path: 'b.pdf', kind: 'pdf', status: 'done', bytesAfter: 900, outputPath: 'b-livi.pdf' }),
    file({ path: 'c.txt', kind: 'text' }),
  ])
  assert.equal(summary.saved, 700)
  assert.deepEqual([summary.done, summary.total], [2, 2])
  assert.equal(summary.firstOutput, 'a-livi.jpg')
})

test('los que fallan se cuentan aunque otros hayan salido bien', () => {
  const summary = summarize([
    file({
      path: 'a.jpg',
      kind: 'image',
      status: 'done',
      bytesAfter: 400,
      outputPath: 'a-livi.jpg',
    }),
    file({ path: 'b.jpg', kind: 'image', status: 'error', error: 'decode' }),
    file({ path: 'c.jpg', kind: 'image', status: 'unchanged' }),
    file({ path: 'd.jpg', kind: 'image', status: 'working' }),
  ])
  assert.equal(summary.failed, 1)
  assert.deepEqual([summary.done, summary.total], [3, 4])
  assert.equal(summary.saved, 600)
})

test('sin tarea no hay nada que contar', () => {
  const summary = summarize([file({ path: 'a.jpg', kind: 'image' })])
  assert.deepEqual(summary, { done: 0, total: 0, failed: 0, saved: 0, firstOutput: null })
})
