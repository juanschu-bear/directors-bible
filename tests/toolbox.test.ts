import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { DRAWERS, openDrawers, readShow, statusOf, works } from '../lib/toolbox'
import { DEMO_IMAGES, MOVING } from '../components/ToolDemo'
import { withTool } from '../lib/orders/wish'
import { CAPTION_STYLES } from '../lib/series/captions'
import de from '../app/[lang]/dictionaries/de.json'
import en from '../app/[lang]/dictionaries/en.json'
import es from '../app/[lang]/dictionaries/es.json'

const full = { free: true, angle: true }, none = { free: false, angle: false }
const ids = DRAWERS.flatMap((d) => d.tools.map((t) => t.id as string))

test('every tool has its words in 3 languages and its picture, and nothing lies around unused', () => {
  assert.equal(new Set(ids).size, ids.length)
  for (const dict of [de, en, es]) {
    assert.deepEqual(Object.keys(dict.toolbox.items).sort(), [...ids].sort())
    for (const [id, w] of Object.entries(dict.toolbox.items)) assert.ok(w.title && w.text, id)
  }
  // An example either moves by itself or is a picture named after its tool.
  const need = new Set([...ids.filter((id) => !MOVING.includes(id)).map((id) => `${id}.jpg`), ...DEMO_IMAGES])
  assert.deepEqual(readdirSync('public/series/toolbox').sort(), [...need].sort())
  for (const s of CAPTION_STYLES) assert.ok(existsSync(`public/series/style-${s}.jpg`), s)
})

test('a tool that can go into an order has a sentence for it, and no other tool promises one', () => {
  for (const dict of [de, en, es]) for (const d of DRAWERS) for (const t of d.tools) {
    const wish = (dict.toolbox.items as Record<string, { wish: string }>)[t.id].wish
    assert.equal(!!wish, statusOf(t, full) === 'on', t.id)
  }
})

test('what works comes first, and a missing access is named instead of promised', () => {
  for (const d of openDrawers(full)) {
    const first = d.tools.findIndex((t) => !works(t.status))
    assert.ok(first < 0 || d.tools.slice(first).every((t) => !works(t.status)), d.key)
  }
  const find = (id: string, a: typeof full) => openDrawers(a).flatMap((d) => d.tools).find((t) => t.id === id)!.status
  assert.deepEqual([find('free', full), find('free', none)], ['on', 'setup'])
  assert.deepEqual([find('angle', full), find('angle', none)], ['cost', 'setup'])
})

test('the 2 parts of the toolbox add up to the whole', () => {
  const size = (show: 'all' | 'now' | 'later') => openDrawers(none, show).reduce((n, d) => n + d.tools.length + d.styles.length, 0)
  assert.equal(size('now') + size('later'), size('all'))
  assert.equal(size('all'), ids.length + CAPTION_STYLES.length)
  assert.equal(openDrawers(none).reduce((n, d) => n + d.now, 0), size('now'))
  assert.deepEqual([readShow('now'), readShow('x'), readShow(undefined), readShow(['now'])], ['now', 'all', 'all', 'all'])
})

test('tools join the wish 1 after the other, never twice', () => {
  const a = de.toolbox.items.broll.wish, b = de.toolbox.items.pauses.wish
  assert.equal(withTool('', a), a)
  assert.equal(withTool(' 2 Videos. ', a), `2 Videos. ${a}`)
  assert.equal(withTool(withTool(withTool('', a), b), a), `${a} ${b}`)
})
