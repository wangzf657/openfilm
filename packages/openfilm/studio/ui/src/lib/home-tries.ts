/**
 * What one could say to OpenFilm's own skills on Chat's home (components/chat-home/Tries), two or three each, as a
 * person would write it once the skill is picked: a press puts one in the place to write, to be sent or changed. A
 * published skill brings its own (openfilm.json `examples`); one that takes a line of words has the one its card shows
 * (lib/scene-cards), and those here are for the rest. home-tries.test.ts runs it.
 */
import type { Language } from '../i18n/index.ts';
import type { Scene } from './scenes.ts';

export const TRIES: Readonly<Record<string, Readonly<Record<Language, readonly string[]>>>> = {
  'follow-video': {
    'zh-CN': ['照着这条，换成我家咖啡店，画面用我拍的', '节奏和字幕都照它，内容换成我的新书', '同款广告，换成我的产品，做成 15 秒竖屏'],
    en: ['One like this for our coffee shop, with the clips I shot', 'Its pace and captions, about my new book instead', 'The same ad with my product, 15 seconds, vertical'],
  },
  'clean-talk': {
    'zh-CN': ['停顿和口头禅都去掉，保留自然的呼吸', '剪到三分钟以内，重点一句都不要少', '说重复的地方，只留讲得最好的一遍'],
    en: ['Take out the pauses and ums, keep it breathing naturally', 'Under three minutes, without losing a single key point', 'Where I said it twice, keep only the better take'],
  },
  'add-captions': {
    'zh-CN': ['中英双语，中文在上，英文小一点', '字大一点，关键词换个颜色', '放在画面下方，别挡住脸'],
    en: ['In English and Spanish, the Spanish smaller below', 'Bigger type, with the key words in another colour', 'Low in the frame, clear of the face'],
  },
  'make-shorter': {
    'zh-CN': ['挑三段最有意思的，每段 30 秒以内', '每条开头三秒就要抓住人', '只要讲怎么开始的那几段'],
    en: ['The three most interesting parts, each under 30 seconds', 'Each one has to hook in its first three seconds', 'Only the parts about how it all began'],
  },
  'product-ad': {
    'zh-CN': ['雨天也不滑的跑鞋，给每天通勤的人', '突出轻，一只只有 198 克', '高级一点，慢镜头，字要少'],
    en: ['Running shoes that grip in the rain, for people who commute', 'It is all about how light they are: 198 grams each', 'Quiet and premium: slow shots, very few words'],
  },
  'photo-alive': {
    'zh-CN': ['头发和衣角被风轻轻吹动', '镜头慢慢推近，她抬头笑一下', '只让水面和云动，人不动'],
    en: ['Hair and coat stirred gently by the wind', 'The camera moves in slowly, and she looks up and smiles', 'Only the water and the clouds move, the people stay still'],
  },
  'translate-video': {
    'zh-CN': ['配音自然一点，语速跟着原片', '只换字幕，原声不动', '人名和品牌名保留原文'],
    en: ['A natural voice, at the pace of the original', 'Subtitles only, keep the original sound', 'Leave names and brands as they are'],
  },
};

/** Those of one of OpenFilm's own, in the person's language; none: there is nothing to suggest. */
export const triesFor = ({ id, words }: Pick<Scene, 'id' | 'words'>, language: Language): readonly string[] => TRIES[id]?.[language] ?? [words[language]?.[3]].flatMap((one) => one ?? []);
