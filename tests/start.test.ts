import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickIdeas, creditSummary, needsOf, heroOf, START_TARGET, RUNNING, awaitsDecision } from '../lib/start-shared'
import type { StartFilm } from '../lib/start-shared'

const idea = (title: string) => ({ title, concept: 'So geht es weiter.', hook: 'Erster Satz', mind: '', figures: [], resolution: '', world: '' })

test('the newest ideas come first, and an idea that already became a film is left out', () => {
  const rows = [
    { id: '11111111-1111-4111-8111-111111111111', title: 'Altes Video', status: 'ready', created_at: '2026-12-01T10:00:00Z', ideas: [idea('Die Tafel'), idea('Ein Satz')] },
    { id: '22222222-2222-4222-8222-222222222222', title: 'Neues Video', status: 'ready', created_at: '2026-12-04T10:00:00Z', ideas: [idea('Gesichter vor Worten')] },
    { id: '33333333-3333-4333-8333-333333333333', title: 'Läuft noch', status: 'analysing', created_at: '2026-12-05T10:00:00Z', ideas: [idea('Noch nicht da')] },
  ]
  const picks = pickIdeas(rows, ['die tafel '])
  assert.deepEqual(picks.map((p) => p.title), ['Gesichter vor Worten', 'Ein Satz'])
  assert.equal(picks[0].ref, '22222222-2222-4222-8222-222222222222.1')
  assert.equal(picks[1].ref, '11111111-1111-4111-8111-111111111111.2')
  assert.equal(picks[1].source, 'Altes Video')
  assert.equal(pickIdeas(rows, [], 1).length, 1)
})

test('credits add up per film and in all; released reservations cost nothing and archived films set no limit', () => {
  const c = creditSummary(
    [{ project_id: 'a', amount: 300, status: 'spent' }, { project_id: 'a', amount: 120, status: 'reserved' }, { project_id: 'b', amount: 50, status: 'released' }, { project_id: 'c', amount: 40, status: 'spent' }],
    [{ id: 'a', title: 'A', monthly_credit_limit: 2000, archived_at: null }, { id: 'b', title: 'B', monthly_credit_limit: 1000, archived_at: null }, { id: 'c', title: 'C', monthly_credit_limit: 5000, archived_at: '2026-11-01T00:00:00Z' }],
  )
  assert.equal(c.used, 460)
  assert.equal(c.limit, 3000)
  assert.deepEqual(c.films.map((f) => [f.id, f.used]), [['a', 420], ['c', 40], ['b', 0]])
})

test('what waits for you skips shots whose picture is being made, and leaves out what is empty', () => {
  const shots = [{ id: 's1', stillStatus: 'pruefung' }, { id: 's2', stillStatus: 'pruefung' }, { id: 's3', stillStatus: 'korrigieren' }, { id: 's4', stillStatus: 'frei' }]
  const n = needsOf({ id: 'p', title: 'The Long Table', thumb: null }, shots, new Set(['s2']), 0, 2)
  assert.deepEqual(n.map((x) => [x.kind, x.n, x.path]), [['review', 1, '/film'], ['fix', 1, '/film'], ['versions', 2, '/gallery']])
})

test('the page opens with the film you had open, otherwise the newest', () => {
  const f = (id: string, active: boolean) => ({ id, active }) as StartFilm
  assert.equal(heroOf([f('a', false), f('b', true)])?.id, 'b')
  assert.equal(heroOf([f('a', false), f('b', false)])?.id, 'a')
  assert.equal(heroOf([]), null)
})

test('the start page only sends you to pages of a film', () => {
  for (const ok of ['/film', '/production', '/gallery', '/video', '/cut/0d6c0c1e-6a36-4a49-9d1e-3b3c2a9f7c11', '/inspiration?show=0d6c0c1e-6a36-4a49-9d1e-3b3c2a9f7c11#i-0d6c0c1e-6a36-4a49-9d1e-3b3c2a9f7c11']) assert.ok(START_TARGET.test(ok), ok)
  for (const bad of ['//evil.com', '/film/../account', 'https://x.y', '/account', '/cut/abc', '/inspiration?show=x']) assert.ok(!START_TARGET.test(bad), bad)
})

test('a job counts as running in every state the production page treats as active', () => {
  for (const st of ['queued', 'running', 'submitting', 'executing', 'polling', 'checking', 'retry_ready']) assert.ok((RUNNING as readonly string[]).includes(st), st)
  for (const st of ['complete', 'failed', 'needs_juan', 'quoted', 'cancelled']) assert.ok(!(RUNNING as readonly string[]).includes(st), st)
})

test('a job waits for a decision only while nobody settled it and its shot has no approved image', () => {
  const ok = new Set(['s1'])
  assert.equal(awaitsDecision({ kind: 'image', status: 'needs_juan', settled_at: null, shot_id: 's2' }, ok), true)
  assert.equal(awaitsDecision({ kind: 'image', status: 'needs_juan', settled_at: null, shot_id: 's1' }, ok), false)
  assert.equal(awaitsDecision({ kind: 'voice', status: 'needs_juan', settled_at: null, shot_id: 's1' }, ok), true)
  assert.equal(awaitsDecision({ kind: 'clip', status: 'needs_juan', settled_at: null, shot_id: 's1' }, ok), true)
  assert.equal(awaitsDecision({ kind: 'image', status: 'needs_juan', settled_at: '2026-12-05T10:00:00Z', shot_id: 's2' }, ok), false)
  assert.equal(awaitsDecision({ kind: 'image', status: 'needs_juan', settled_at: null, shot_id: null }, ok), true)
  assert.equal(awaitsDecision({ kind: 'image', status: 'complete', settled_at: null, shot_id: 's2' }, ok), false)
})
