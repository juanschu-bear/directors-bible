import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS, MENU_PATH, locate, standing, labelText, initialsOf, type FilmCounts } from '../lib/menu'
import de from '../app/[lang]/dictionaries/de.json'
import en from '../app/[lang]/dictionaries/en.json'
import es from '../app/[lang]/dictionaries/es.json'

const empty: FilmCounts = { ideas: 0, ideaTaken: false, stages: 0, shots: 0, stills: 0, clips: 0, variants: 0, exported: false }

test('every page sits in at most 1 station and has a path', () => {
  const all = STATIONS.flatMap((g) => [...g.items])
  assert.equal(new Set(all).size, all.length)
  assert.deepEqual([...all, 'board', 'projects', 'guide'].sort(), Object.keys(MENU_PATH).sort())
  assert.equal(STATIONS.length, 4)
})

test('a path finds its page and its station', () => {
  assert.deepEqual(locate('/de', 'de'), { item: 'board' })
  assert.deepEqual(locate('/de/', 'de'), { item: 'board' })
  assert.deepEqual(locate('/de/shots/12', 'de'), { item: 'board' })
  assert.deepEqual(locate(null, 'de'), { item: 'board' })
  assert.deepEqual(locate('/es/inspiration', 'es'), { item: 'inspiration', station: 'ideas', index: 0 })
  assert.deepEqual(locate('/en/write/idea', 'en'), { item: 'write', station: 'script', index: 1 })
  assert.deepEqual(locate('/de/production', 'de'), { item: 'production', station: 'shoot', index: 2 })
  assert.deepEqual(locate('/de/cut/abc', 'de'), { item: 'cut', station: 'cut', index: 3 })
  // Similar beginnings must not be mixed up.
  assert.deepEqual(locate('/de/projects', 'de'), { item: 'projects' })
  assert.equal(locate('/de/prompts', 'de').station, 'script')
  assert.deepEqual(locate('/de/guide', 'de'), { item: 'guide' })
})

test('pages outside the menu belong to nothing', () => {
  assert.deepEqual(locate('/de/account', 'de'), {})
  assert.deepEqual(locate('/de/login', 'de'), {})
  assert.deepEqual(locate('/en/cutting', 'en'), {})
})

test('a new film stands at the ideas, and each station waits for the one before', () => {
  const s = standing(empty)
  assert.equal(s.current, 'ideas')
  assert.deepEqual(s.next, { item: 'inspiration', id: 'findIdea' })
  assert.deepEqual(Object.values(s.stations).map((x) => x.state), ['open', 'open', 'open', 'open'])
  assert.deepEqual(s.stations.shoot.label, { id: 'shootWaits' })
  assert.deepEqual(s.stations.cut.label, { id: 'cutWaits' })
})

test('an idea taken into writing finishes the ideas; the script counts its approved steps', () => {
  const s = standing({ ...empty, ideas: 3, ideaTaken: true, stages: 5 })
  assert.equal(s.stations.ideas.state, 'done')
  assert.equal(s.current, 'script')
  assert.deepEqual(s.stations.script.label, { id: 'stages', n: 5 })
  assert.equal(labelText(s.stations.ideas.label, de.rail), '3 Ideen, 1 gewählt')
  assert.equal(labelText(s.stations.script.label, de.rail), '5 von 8 Schritten frei')
})

test('a film with shots has its script, however it was written, and stands at the shoot until every clip is approved', () => {
  const s = standing({ ...empty, shots: 31, stills: 31, clips: 0 })
  assert.deepEqual([s.stations.ideas.state, s.stations.script.state, s.stations.shoot.state], ['done', 'done', 'open'])
  assert.equal(s.current, 'shoot')
  assert.deepEqual(s.next, { item: 'video', id: 'makeClips' })
  assert.equal(labelText(s.stations.shoot.label, de.rail), '31 von 31 Bildern · 0 von 31 Clips')
  assert.equal(labelText(s.stations.script.label, de.rail), '31 Shots geschrieben')
  assert.equal(labelText(s.stations.ideas.label, de.rail), 'Die Idee steht')
  // While images are still open, they come first.
  assert.deepEqual(standing({ ...empty, shots: 31, stills: 20 }).next, { item: 'board', id: 'approveStills' })
})

test('the cut is ready after the last clip, in work with a cut in the gallery, and done with an export', () => {
  const shot = { ...empty, shots: 4, stills: 4, clips: 4 }
  assert.deepEqual(standing(shot).stations.cut.label, { id: 'cutReady' })
  assert.equal(standing(shot).current, 'cut')
  assert.equal(labelText(standing({ ...shot, variants: 2 }).stations.cut.label, es.rail), '2 versiones en edición')
  const done = standing({ ...shot, variants: 2, exported: true })
  assert.equal(done.current, null)
  assert.equal(done.next, null)
})

test('all 3 languages name every page, every station and every sentence of the rail', () => {
  const sentences = Object.keys(de.rail)
  for (const d of [de, en, es]) {
    for (const g of STATIONS) {
      assert.ok(d.nav.groups[g.key], g.key)
      for (const item of g.items) assert.ok(d.nav[item], item)
    }
    assert.ok(d.nav.home && d.nav.homeHint && d.nav.projects && d.nav.guide)
    assert.deepEqual(Object.keys(d.rail), sentences)
    for (const k of sentences) assert.ok((d.rail as Record<string, string>)[k], k)
  }
})

test('the round sign shows the initials of the name, or of the mail address without one', () => {
  assert.equal(initialsOf('Juan Schubert', 'juanschu@example.com'), 'JS')
  assert.equal(initialsOf('  Ana María de la Cruz ', 'x@example.com'), 'AC')
  assert.equal(initialsOf('Björk', 'x@example.com'), 'BJ')
  assert.equal(initialsOf('', 'juanschu@example.com'), 'JU')
  assert.equal(initialsOf('', 'juan.schubert@example.com'), 'JS')
  assert.equal(initialsOf('', ''), '')
})
