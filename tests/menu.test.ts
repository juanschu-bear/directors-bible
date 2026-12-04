import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MENU, MENU_PATH, locate } from '../lib/menu'
import de from '../app/[lang]/dictionaries/de.json'
import en from '../app/[lang]/dictionaries/en.json'
import es from '../app/[lang]/dictionaries/es.json'

test('every menu entry sits in exactly 1 group and has a path', () => {
  const all = MENU.flatMap((g) => [...g.items])
  assert.equal(new Set(all).size, all.length)
  assert.deepEqual([...all].sort(), Object.keys(MENU_PATH).sort())
  assert.equal(MENU.length, 5)
})

test('a path finds its entry and its group', () => {
  assert.deepEqual(locate('/de', 'de'), { item: 'board', group: 'start', index: 0 })
  assert.deepEqual(locate('/de/', 'de'), { item: 'board', group: 'start', index: 0 })
  assert.deepEqual(locate('/de/shots/12', 'de'), { item: 'board', group: 'start', index: 0 })
  assert.deepEqual(locate('/es/inspiration', 'es'), { item: 'inspiration', group: 'ideas', index: 1 })
  assert.deepEqual(locate('/en/write/idea', 'en'), { item: 'write', group: 'script', index: 2 })
  assert.deepEqual(locate('/de/production', 'de'), { item: 'production', group: 'shoot', index: 3 })
  assert.deepEqual(locate('/de/cut/abc', 'de'), { item: 'cut', group: 'cut', index: 4 })
  // Similar beginnings must not be mixed up.
  assert.equal(locate('/de/projects', 'de').item, 'projects')
  assert.equal(locate('/de/prompts', 'de').item, 'prompts')
})

test('pages outside the menu belong to no group', () => {
  assert.deepEqual(locate('/de/account', 'de'), {})
  assert.deepEqual(locate('/de/login', 'de'), {})
  assert.deepEqual(locate('/en/cutting', 'en'), {})
  assert.deepEqual(locate(null, 'de'), { item: 'board', group: 'start', index: 0 })
})

test('all 3 languages name every entry, every group and the menu button', () => {
  for (const d of [de, en, es]) {
    for (const g of MENU) {
      assert.ok(d.nav.groups[g.key], g.key)
      for (const item of g.items) assert.ok(d.nav[item], item)
    }
    assert.ok(d.shell.menu)
  }
})
