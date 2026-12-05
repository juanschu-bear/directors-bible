import { SubmitButton } from '@/components/SubmitButton'
import { getDictionary, getLocale } from '../dictionaries'
import { listPrompts } from '@/lib/stages'
import { savePromptVersion } from '@/lib/stage-actions'

export const instant = false

async function save(slug: string, name: string, stage: number | null, form: FormData) {
  'use server'
  const text = String(form.get('text') ?? '')
  if (!text.trim()) return
  await savePromptVersion({ slug, name, ...(stage ? { stage } : {}), text })
}

export default async function PromptsPage() {
  await getLocale()
  const dict = await getDictionary()
  const t = dict.prompts
  const all = await listPrompts()
  // Newest version of each template.
  const latest = all.filter((p, i, list) => list.findIndex((x) => x.slug === p.slug) === i)
    .sort((a, b) => (a.stage ?? 99) - (b.stage ?? 99) || a.name.localeCompare(b.name))

  return (
    <section className="screen" id="prompts">
      <div className="wrap" style={{ paddingTop: 48 }}>
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        <div className="stack" style={{ maxWidth: 900 }}>
          {latest.map((p) => (
            <article className="panel block" key={p.id}>
              <div className="top2"><h2>{p.name}</h2><span className="chip s-offen">{t.version.replace('{n}', String(p.version))}</span></div>
              <p className="note">{p.stage ? `${t.stage.replace('{n}', String(p.stage))}: ${dict.write.stages[p.stage - 1]}` : t.noStage} · {p.placeholders.length > 0 ? t.fields.replace('{x}', p.placeholders.join(', ')) : t.noFields}</p>
              <details className="help">
                <summary>{t.view}</summary>
                <form action={save.bind(null, p.slug, p.name, p.stage)} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                  <textarea className="input" name="text" defaultValue={p.text} required style={{ minHeight: 360, fontSize: '.9rem' }} aria-label={p.name}></textarea>
                  <span className="note">{t.hint}</span>
                  <SubmitButton className="btn primary" style={{ justifySelf: 'start' }}>{t.save}</SubmitButton>
                </form>
              </details>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
