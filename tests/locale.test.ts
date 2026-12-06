import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionLocale } from '../app/[lang]/locale'

test('a server action gets a valid language, unknown input falls back to German', () => {
  assert.equal(actionLocale('es'), 'es')
  assert.equal(actionLocale('en'), 'en')
  assert.equal(actionLocale('de'), 'de')
  assert.equal(actionLocale('fr'), 'de')
  assert.equal(actionLocale(undefined), 'de')
})
