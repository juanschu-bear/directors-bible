import de from './de.json'
import en from './en.json'
import es from './es.json'
export const backendDictionary = (locale: 'de' | 'en' | 'es') => ({ de, en, es })[locale]
