/**
 * What a few looks for words are called here. The Community names them as a document would (Body, Subtitle, Note),
 * which says nothing of how a film's captions will look in them; so they are called by what one sees, as the looks
 * beside them are (White on black edge, Black label). And two names at the foot of a picture, called by where they
 * stand (Lower third), are called as the other cards with a name on are.
 *
 * The library's index has these names from the moment it is read (lib/library), so a look is called the same in the
 * Library, in the editor and wherever else it is offered.
 */
import type { LibraryNames } from './library';

const named = (en: string, zh: string): LibraryNames => ({ en, 'zh-CN': zh });

export const NAMES: Readonly<Record<string, LibraryNames>> = {
  'text/style-title': named('Extra bold white', '特粗白字'),
  'text/style-subtitle': named('Bold white', '粗体白字'),
  'text/style-body': named('Plain white', '白字'),
  'text/style-note': named('See-through box', '半透明底'),
  'text/style-lower': named('White on thin edge', '白字细边'),
  'text/lower-simple': named('Name card, simple', '人物名片·简约'),
  'text/lower-block': named('Name card, block', '人物名片·色块'),
};
