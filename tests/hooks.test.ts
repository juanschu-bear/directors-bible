import test from 'node:test'
import assert from 'node:assert/strict'
import { HOOK_FORMS, filterHref, formReach, groupHooks, hookIdea, hookInput, median, readFilter, readVoice, themesOf, type Hook } from '../lib/hooks-shared'
import { readIdeas } from '../lib/inspiration-shared'
import { MENU_PATH, STATIONS, locate } from '../lib/menu'
import de from '../app/[lang]/dictionaries/de.json'
import en from '../app/[lang]/dictionaries/en.json'
import es from '../app/[lang]/dictionaries/es.json'

const hook = (o: Partial<Hook>): Hook => ({ id: 'x', line: 'Line', language: 'es', theme: '', themeAbout: '', audience: '', form: '', origin: 'voice', views: null, likes: null, comments: null, saves: null, wordsPerMinute: null, seconds: null, url: '', postedOn: null, thumb: '', createdAt: '2026-12-01T00:00:00Z', ...o })
const all = { theme: null, origin: null, sort: 'views' } as const

test('the middle of the views is the median, not the mean', () => {
  assert.equal(median([]), 0); assert.equal(median([5]), 5); assert.equal(median([1, 100, 3]), 3); assert.equal(median([1, 2, 3, 100]), 3)
})
test('hooks are grouped by theme, the theme that reaches furthest first, and sorted inside', () => {
  const hooks = [hook({ id: 'a', theme: 'A', views: 10, audience: 'Founders' }), hook({ id: 'b', theme: 'B', views: 900, likes: 1, postedOn: '2026-11-15' }), hook({ id: 'c', theme: 'B', views: 100, likes: 50, postedOn: '2026-11-01' }), hook({ id: 'd', theme: '', views: 5000, origin: 'own' }), hook({ id: 'e', theme: 'B', views: 500, postedOn: '2026-12-01' })]
  const g = groupHooks(hooks, all)
  assert.deepEqual(g.map((x) => x.theme), ['B', 'A', ''])
  assert.equal(g[0].mid, 500); assert.deepEqual(g[0].hooks.map((h) => h.id), ['b', 'e', 'c']); assert.equal(g[1].audience, 'Founders')
  assert.deepEqual(groupHooks(hooks, { ...all, sort: 'reactions' })[0].hooks.map((h) => h.id), ['c', 'b', 'e'])
  assert.deepEqual(groupHooks(hooks, { ...all, sort: 'newest' })[0].hooks.map((h) => h.id), ['e', 'b', 'c'])
  assert.deepEqual(groupHooks(hooks, { ...all, theme: 'A' }).map((x) => x.theme), ['A'])
  assert.deepEqual(groupHooks(hooks, { ...all, origin: 'own' }).flatMap((x) => x.hooks.map((h) => h.id)), ['d'])
  assert.deepEqual(themesOf(hooks), ['A', 'B'])
})
test('a form is compared from 3 videos on, the one that reaches furthest first', () => {
  const hooks = [...[10, 20, 30].map((v) => hook({ form: 'thesis', views: v })), ...[500, 700, 900, 100].map((v) => hook({ form: 'question', views: v })), hook({ form: 'number', views: 99999 }), hook({ form: 'question', views: null })]
  assert.deepEqual(formReach(hooks), [{ form: 'question', count: 4, mid: 600 }, { form: 'thesis', count: 3, mid: 20 }])
})
test('the address carries the filters, and anything unknown falls back', () => {
  assert.deepEqual(readFilter({}), all)
  assert.deepEqual(readFilter({ theme: ' IA de verdad ', origin: 'script', sort: 'newest' }), { theme: 'IA de verdad', origin: 'script', sort: 'newest' })
  assert.deepEqual(readFilter({ theme: ['a'], origin: 'nope', sort: 'x' }), all)
  assert.equal(readFilter({ origin: 'borrowed' }).origin, 'borrowed')
  assert.equal(filterHref('/de/hooks', all, {}), '/de/hooks#list')
  assert.equal(filterHref('/de/hooks', { ...all, theme: 'Fe y Dios' }, { sort: 'reactions' }), '/de/hooks?theme=Fe+y+Dios&sort=reactions#list')
  assert.equal(filterHref('/de/hooks', { ...all, theme: 'A', origin: 'voice' }, { theme: null }), '/de/hooks?origin=voice#list')
})
test('the rules of the voice are read line by line from the knowledge base', () => {
  const v = readVoice('Gezählt in 28 und 28 Videos.\n\nDu sprichst im Wir | 9 mal so oft | „nosotros“ fehlt in Skripten.\nDein Tempo | 165 statt 193\n! „no es X, es Y“ | 2,6 mal in Skripten | Die Formel der Skripte.\n | leer | x')
  assert.equal(v.intro, 'Gezählt in 28 und 28 Videos.')
  assert.deepEqual(v.traits, [{ name: 'Du sprichst im Wir', value: '9 mal so oft', note: '„nosotros“ fehlt in Skripten.', avoid: false }, { name: 'Dein Tempo', value: '165 statt 193', note: '', avoid: false }, { name: '„no es X, es Y“', value: '2,6 mal in Skripten', note: 'Die Formel der Skripte.', avoid: true }])
  assert.deepEqual(readVoice('Nur Text'), { intro: 'Nur Text', traits: [] })
})
test('a hook becomes an idea the writing steps accept, with its first sentence kept word for word', () => {
  const idea = hookIdea({ line: '¿Sabes una gran ventaja?', theme: 'Mentalidad y hábitos', themeAbout: 'Verantwortung', audience: 'Breites Publikum', form: 'question', language: 'es' })
  assert.equal(readIdeas([idea]).length, 1)
  assert.equal(idea.hook, '¿Sabes una gran ventaja?'); assert.equal(idea.title, '¿Sabes una gran ventaja?'); assert.ok(idea.concept.includes('"¿Sabes una gran ventaja?"') && idea.concept.includes('Breites Publikum'))
  assert.equal(readIdeas([hookIdea({ line: 'Just a line', theme: '', themeAbout: '', audience: '', form: '', language: 'en' })])[0].title, 'Just a line')
})
test('a hook typed in by hand needs a sentence, and nothing unknown gets in', () => {
  assert.deepEqual(hookInput.parse({ line: '  Hola  ' }), { line: 'Hola', theme: '', form: '', language: 'de' })
  assert.throws(() => hookInput.parse({ line: ' ' })); assert.throws(() => hookInput.parse({ line: 'a', form: 'joke' })); assert.throws(() => hookInput.parse({ line: 'a', origin: 'voice' }))
})
test('the hooks sit in the station of the ideas, and all 3 languages name every form and kind', () => {
  assert.ok((STATIONS[0].items as readonly string[]).includes('hooks')); assert.equal(MENU_PATH.hooks, '/hooks')
  assert.deepEqual(locate('/es/hooks', 'es'), { item: 'hooks', station: 'ideas', index: 0 })
  const keys = Object.keys(de.hooks)
  for (const d of [de, en, es]) {
    assert.deepEqual(Object.keys(d.hooks), keys)
    for (const f of HOOK_FORMS) assert.ok(d.hooks.forms[f] && d.hooks.openWith[f], f)
    assert.ok(d.nav.hooks)
  }
})
