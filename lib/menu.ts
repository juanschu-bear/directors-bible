/**
 * The main menu in 5 groups, in the order of the work: start, ideas, script, shoot, cut.
 * Kept free of React so the layout, the menu and the tests read the same list.
 */
export const MENU = [
  { key: 'start', tone: 'c-slate', items: ['projects', 'board', 'guide'] },
  { key: 'ideas', tone: 'c-brass', items: ['inspiration', 'knowledge'] },
  { key: 'script', tone: 'c-teal', items: ['write', 'bible', 'world', 'prompts'] },
  { key: 'shoot', tone: 'c-coral', items: ['video', 'production', 'material'] },
  { key: 'cut', tone: 'c-slate', items: ['gallery', 'cut', 'export'] },
] as const

export type MenuGroup = (typeof MENU)[number]['key']
export type MenuItem = (typeof MENU)[number]['items'][number]

/** The path of each entry below the language. The board is the start page. */
export const MENU_PATH: Record<MenuItem, string> = {
  projects: '/projects', board: '', guide: '/guide',
  inspiration: '/inspiration', knowledge: '/knowledge',
  write: '/write', bible: '/bible', world: '/world', prompts: '/prompts',
  video: '/video', production: '/production', material: '/material',
  gallery: '/gallery', cut: '/cut', export: '/export',
}

/** Which entry and group a path belongs to. Pages outside the menu (account, login) belong to none. */
export function locate(pathname: string | null, lang: string): { item?: MenuItem; group?: MenuGroup; index?: number } {
  const here = (pathname ?? '').replace(/\/+$/, '')
  const base = `/${lang}`
  if (here !== base && here !== '' && !here.startsWith(base + '/')) return {}
  const rest = here === '' ? '' : here.slice(base.length)
  // A single shot is opened from the board and stays part of it.
  const item = rest === '' || rest === '/shots' || rest.startsWith('/shots/')
    ? 'board'
    : (Object.keys(MENU_PATH) as MenuItem[]).find((k) => MENU_PATH[k] !== '' && (rest === MENU_PATH[k] || rest.startsWith(MENU_PATH[k] + '/')))
  if (!item) return {}
  const index = MENU.findIndex((g) => (g.items as readonly string[]).includes(item))
  return { item, group: MENU[index].key, index }
}
