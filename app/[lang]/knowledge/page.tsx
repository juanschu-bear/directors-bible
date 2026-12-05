import { getDictionary, getLocale } from '../dictionaries'
import { getBrand, listKnowledge } from '@/lib/knowledge'
import { BRAND_FIELDS, MIND_IDS } from '@/lib/knowledge-shared'
import { BRAND_DRAFT } from '@/lib/brand-draft'
import { SubmitButton } from '@/components/SubmitButton'
import { KnowledgeAdd } from '@/components/KnowledgeAdd'
import { addKnowledgeAction, removeKnowledgeAction, saveBrandAction } from './actions'

const TONE = ['c-brass', 'c-teal', 'c-coral', 'c-slate']

export default async function KnowledgePage() {
  const dict = await getDictionary(), lang = await getLocale()
  const t = dict.knowledge
  // Until the migration has run, the page says so instead of failing.
  const data = await Promise.all([getBrand(), listKnowledge()]).catch(() => null)
  if (!data) return <section className="screen" id="knowledge"><div className="wrap"><div className="head hero h-knowledge" style={{ marginTop: 40 }}><div><h1>{t.title}</h1><p className="lead">{t.setup}</p></div></div></div></section>
  const [brand, items] = data
  const shown = brand.saved ? brand.brand : BRAND_DRAFT
  const groups = new Map<string, typeof items>()
  for (const item of items) groups.set(item.category, [...(groups.get(item.category) ?? []), item])
  const categories = [...groups.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b))
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' })

  return (
    <section className="screen" id="knowledge">
      <div className="wrap">
        <div className="head hero h-knowledge" style={{ marginTop: 40 }}>
          <div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div>
          <div className="panel next tint c-coral"><h3>{t.ruleTitle}</h3><p>{t.rule}</p></div>
        </div>

        <div className="sectitle tint c-brass"><h2>{t.brandTitle}</h2><p>{brand.saved ? t.brandSaved : t.brandDraft}</p></div>
        <form className="kb-brand panel" action={saveBrandAction}>
          {!brand.saved && <p className="in-msg">{t.draftNote}</p>}
          <div className="kb-fields">
            {BRAND_FIELDS.map((k, i) => (
              <label key={k} className={`kb-field tint ${TONE[i % TONE.length]}`}>
                <span><b>{t.fields[k].name}</b>{t.fields[k].hint}</span>
                <textarea name={k} rows={k === 'stands' || k === 'proof' || k === 'rules' ? 9 : 5} defaultValue={shown[k]} maxLength={k === 'proof' ? 4000 : 2500} />
              </label>
            ))}
          </div>
          <fieldset className="kb-minds">
            <legend><b>{t.mindsTitle}</b><span>{t.mindsHint}</span></legend>
            <div>
              {MIND_IDS.map((id, i) => (
                <label key={id} className={`kb-mind tint ${TONE[i % TONE.length]}`}>
                  <input type="checkbox" name={`mind-${id}`} defaultChecked={brand.minds.includes(id)} />
                  <span><b>{t.minds[id].name}</b>{t.minds[id].hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <SubmitButton className="btn primary">{brand.saved ? t.save : t.saveDraft}</SubmitButton>
        </form>

        <div className="sectitle tint c-teal"><h2>{t.feedTitle}</h2><p>{t.feedLead}</p></div>
        <KnowledgeAdd action={addKnowledgeAction} categories={categories} t={t.add} />

        {items.length === 0 ? <p className="note kb-empty">{t.empty}</p> : [...groups.entries()].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b))).map(([category, list], g) => (
          <details key={category || '-'} className={`kb-group tint ${TONE[g % TONE.length]}`} open>
            <summary><b>{category || t.uncategorised}</b><span>{t.count.replace('{n}', String(list.length))}</span></summary>
            {list.map((item) => (
              <details key={item.id} className="kb-item">
                <summary><b>{item.title}</b><span>{date.format(new Date(item.created_at))}</span></summary>
                <p>{item.body}</p>
                <div className="kb-itemfoot">
                  {item.source ? <a className="gl-link" href={item.source} target="_blank" rel="noreferrer">{t.open}</a> : <span />}
                  <form action={removeKnowledgeAction.bind(null, item.id)}><SubmitButton className="gl-link">{dict.gallery.remove}</SubmitButton></form>
                </div>
              </details>
            ))}
          </details>
        ))}
      </div>
    </section>
  )
}
