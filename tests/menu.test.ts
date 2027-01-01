import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS, MENU_PATH, locate, isStart, countFilm, standing, labelText, initialsOf, type FilmCounts } from '../lib/menu'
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
  // The start page lies above every film, so it belongs to no entry of the film's way.
  assert.deepEqual(locate('/de', 'de'), {})
  assert.deepEqual(locate('/de/', 'de'), {})
  assert.deepEqual(locate(null, 'de'), {})
  assert.deepEqual(locate('/de/film', 'de'), { item: 'board' })
  assert.deepEqual(locate('/de/shots/12', 'de'), { item: 'board' })
  assert.deepEqual(locate('/es/inspiration', 'es'), { item: 'inspiration', station: 'ideas', index: 0 })
  assert.deepEqual(locate('/en/write/idea', 'en'), { item: 'write', station: 'script', index: 1 })
  assert.deepEqual(locate('/de/production', 'de'), { item: 'production', station: 'shoot', index: 2 })
  assert.deepEqual(locate('/de/cut/abc', 'de'), { item: 'cut', station: 'cut', index: 3 })
  assert.deepEqual(locate('/de/toolbox', 'de'), { item: 'toolbox', station: 'cut', index: 3 })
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

test('the platform can be put on a home screen: a name, signs in 2 sizes and 1 that survives a round mask, and it opens on its own', async () => {
  const { default: manifest } = await import('../app/manifest')
  const m = manifest()
  assert.equal(m.display, 'standalone'); assert.equal(m.start_url, '/'); assert.ok(m.name && m.short_name && m.short_name.length <= 15)
  const icons = m.icons ?? []
  assert.deepEqual(icons.map((i) => i.sizes).sort(), ['192x192', '512x512', '512x512'])
  assert.ok(icons.some((i) => i.purpose === 'maskable'))
  const { existsSync } = await import('node:fs')
  for (const i of icons) assert.ok(existsSync(`public${i.src}`), i.src)
  for (const f of ['app/icon.png', 'app/apple-icon.png', 'app/favicon.ico']) assert.ok(existsSync(f), f)
  // The login guard lets a phone fetch these without being signed in.
  const { readFileSync } = await import('node:fs')
  const pattern = /matcher: \['(.+)'\]/.exec(readFileSync('proxy.ts', 'utf8'))![1].replace(/\\\\/g, '\\')
  const guarded = new RegExp(`^${pattern}$`)
  for (const open of ['/manifest.webmanifest', '/icons/icon-192.png', '/icon.png', '/apple-icon.png', '/favicon.ico']) assert.ok(!guarded.test(open), open)
  for (const shut of ['/de', '/de/hooks', '/es/login', '/']) assert.ok(guarded.test(shut), shut)
})

test('the start page is the language itself, and a film is counted the same way everywhere', () => {
  assert.equal(isStart('/de', 'de'), true)
  assert.equal(isStart('/de/', 'de'), true)
  assert.equal(isStart('/de/film', 'de'), false)
  assert.equal(isStart('/en', 'de'), false)
  assert.equal(MENU_PATH.board, '/film')
  const c = countFilm({
    ideas: 3, chains: 0, variants: 2, exports: 0,
    stages: [{ stage: 1, status: 'approved' }, { stage: 1, status: 'approved' }, { stage: 2, status: 'running' }],
    shots: [{ stillStatus: 'frei', clipStatus: 'frei' }, { stillStatus: 'frei', clipStatus: 'offen' }, { stillStatus: 'pruefung', clipStatus: 'offen' }],
  })
  assert.deepEqual(c, { ideas: 3, ideaTaken: true, stages: 1, shots: 3, stills: 2, clips: 1, variants: 2, exported: false })
})
