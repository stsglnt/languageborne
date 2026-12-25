// The French words, in a file of their own (see packs.ts).
import { packOf } from './pack';

export default packOf(import.meta.glob<unknown>('../../content/locales/fr/**/*.yaml', { eager: true, import: 'default' }));
