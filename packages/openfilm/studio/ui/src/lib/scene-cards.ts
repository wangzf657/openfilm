/**
 * The cards of Chat's home, as data: what each field means is in lib/scenes. A card is there because many people need
 * what it makes, often, and because it can be made well; one whose result would not satisfy them is left out, however
 * easy it is to think of. Its skill may still be to come: it shows a drawn sample until that has a film of its own.
 * To add a card, add an entry here under its kind and topic, with its words in each language it is for. scenes.test.ts
 * says what an entry gets wrong.
 *
 * A card's words are written the way someone who never made a film would say them. The second, what one will see, is
 * said in the conversation's first message too, as the person's own: it names no "you".
 *
 * Templates are not here: they are the library's (`templateScene`), as many as it has.
 */
import type { Language } from '../i18n/index.ts';
import type { LibraryItem } from './library.ts';
import { offered, type Days, type Scene, type Topic } from './scenes.ts';
import { NEW_YEAR_DAYS } from './season.ts';

export const SCENES: readonly Scene[] = [
  /* ── a video one shot: what is said in it ── */
  {
    id: 'add-captions', kind: 'edit', topic: 'talk', needs: 'footage', look: 'caption',
    want: [96, 0.15], shows: ['captions', 'pour'],
    words: {
      'zh-CN': ['加字幕', '听出每一句话，配上清楚好看的字幕'],
      en: ['Add captions', 'Every word heard and written out, clear and easy to read'],
    },
  },
  {
    id: 'package-talk', kind: 'edit', topic: 'talk', needs: 'footage', look: 'talk',
    want: [64, 0.35], shows: ['package', 'host', 'host-cut'],
    words: {
      'zh-CN': ['口播包装', '大字、重点和图形，跟着讲的内容一起出来'],
      en: ['Style a talking video', 'Big type, key points and graphics that land as they are said'],
    },
  },
  {
    id: 'clean-talk', kind: 'edit', topic: 'talk', needs: 'footage', picks: ['pace'],
    want: [80, 0.15], shows: ['trim', 'host'],
    words: {
      'zh-CN': ['口播剪干净', '去掉停顿、口头禅和说错的地方'],
      en: ['Clean up a talk', 'Pauses, ums and slips taken out'],
    },
  },
  {
    id: 'make-shorter', kind: 'edit', topic: 'talk', needs: 'footage', look: 'caption', picks: ['count', 'length'], wide: true,
    want: [80, 0.3], shows: ['shorts', 'stage', 'host', 'press'],
    words: {
      'zh-CN': ['长视频变短片', '挑出最精彩的几段，各成一条'],
      en: ['Long video to shorts', 'The best moments picked out, each one a short of its own'],
    },
  },
  {
    id: 'cut-by-script', kind: 'edit', topic: 'talk', needs: 'footage', takes: ['line'], picks: ['pace'],
    want: [38, 0.1], shows: ['script', 'host'],
    words: {
      'zh-CN': ['照着稿子剪', '一句话说了好几遍，按稿子挑最好的一遍连起来', '稿子', '大家好，今天讲讲怎么选第一台相机'],
      en: ['Cut to a script', 'The best take of every line, put together in the script’s order', 'The script', 'Hi everyone, today: how to pick a first camera'],
    },
  },
  {
    id: 'meeting-recap', kind: 'edit', topic: 'talk', needs: 'sound', picks: ['length'],
    want: [42, 0.2], shows: ['notes', 'hall'],
    words: {
      'zh-CN': ['会议变摘要', '一小时的会，三分钟说完重点'],
      en: ['Meeting in minutes', 'An hour of talk, down to the three minutes that matter'],
    },
  },
  /* ── its picture ── */
  {
    id: 'footage-to-film', kind: 'edit', topic: 'picture', needs: 'footage', takes: ['line'], picks: ['mood', 'pace', 'shape'],
    want: [88, 0.2], shows: ['montage', 'coast', 'train', 'ramen', 'alley'],
    words: {
      'zh-CN': ['素材剪成片', '一堆视频丢进来，挑出好的，跟着音乐剪成一条', '是什么场合', '儿子的足球赛，最后进了两个球'],
      en: ['Turn clips into a film', 'The best moments of a pile of clips, cut to music', 'What was it?', 'My son’s football match, he scored twice'],
    },
  },
  {
    id: 'to-vertical', kind: 'edit', topic: 'picture', needs: 'footage', wide: true,
    want: [60, 0], shows: ['reframe', 'hiker'],
    words: {
      'zh-CN': ['横屏变竖屏', '主角一直在画面中间，发短视频正合适'],
      en: ['Make it vertical', 'Whoever matters stays in the middle, ready for a phone screen'],
    },
  },
  {
    id: 'new-background', kind: 'edit', topic: 'picture', needs: 'footage', takes: ['line'], look: 'place', orSaid: true,
    want: [50, 0], shows: ['background', 'host', 'host-cut'],
    words: {
      'zh-CN': ['换掉背景', '人留下，身后换成另一个地方', '换成什么背景', '海边的傍晚'],
      en: ['Change the background', 'The person stays, the place behind them changes', 'What should be behind?', 'A beach at dusk'],
    },
  },
  {
    id: 'look-better', kind: 'edit', topic: 'picture', needs: 'footage', picks: ['strength'],
    want: [56, 0], shows: ['beauty', 'host'],
    words: {
      'zh-CN': ['人像美化', '皮肤匀净，眼睛有神，看着还是本人'],
      en: ['Portrait touch-up', 'Even skin and brighter eyes, still the same person'],
    },
  },
  {
    id: 'better-color', kind: 'edit', topic: 'picture', needs: 'footage', look: 'grade',
    want: [44, 0], shows: ['grade', 'coast'],
    words: {
      'zh-CN': ['调个好看的颜色', '灰蒙蒙的变通透，几段的颜色也统一'],
      en: ['Better color', 'Dull turns clear, and every clip matches the next'],
    },
  },
  {
    id: 'steady', kind: 'edit', topic: 'picture', needs: 'footage', picks: ['strength'],
    want: [30, 0], shows: ['steady', 'forest'],
    words: {
      'zh-CN': ['画面变稳', '走着拍的晃动压下去，镜头顺顺地往前走'],
      en: ['Steady the shot', 'The shake of a handheld walk smoothed into a clean glide'],
    },
  },
  {
    id: 'screen-guide', kind: 'edit', topic: 'picture', needs: 'footage', calls: 'recording', picks: ['narrate'], cost: 'some',
    want: [48, 0], shows: ['screen'],
    words: {
      'zh-CN': ['录屏变教程', '放大点到的地方，每一步写上说明'],
      en: ['Screen recording guide', 'Zooms in on each click, with a note for every step'],
    },
  },
  /* ── its sound and its language ── */
  {
    id: 'translate-video', kind: 'edit', topic: 'voice', needs: 'footage', picks: ['language', 'dub'], cost: 'some',
    want: [66, 0.35], shows: ['translate', 'press'],
    words: {
      'zh-CN': ['视频翻译', '换成另一种语言，字幕和声音都能换'],
      en: ['Translate a video', 'The same video in another language, subtitles and voice'],
    },
  },
  {
    id: 'add-voice', kind: 'edit', topic: 'voice', needs: 'footage', takes: ['line'], picks: ['voice', 'mood'], cost: 'some',
    want: [62, 0.15], shows: ['voice', 'alley'],
    words: {
      'zh-CN': ['配上旁白', '看着画面写好词，再念出来', '想讲什么', '奶奶包粽子的一个下午'],
      en: ['Add a voice-over', 'Words written to fit the pictures, then read aloud', 'What should it tell?', 'An afternoon making dumplings with Grandma'],
    },
  },
  {
    id: 'add-music', kind: 'edit', topic: 'voice', needs: 'footage', picks: ['mood'],
    want: [80, 0.35], shows: ['music', 'train'],
    words: {
      'zh-CN': ['配上音乐', '挑一首合适的，有人说话时自动变轻'],
      en: ['Add music', 'A track that fits, softer whenever someone speaks'],
    },
  },
  /* ── one photo, moving ── */
  {
    id: 'photo-alive', kind: 'effect', topic: 'alive', needs: 'photo', takes: ['line'], cost: 'much',
    want: [76, 0.4], shows: ['alive', 'hiker', 'hiker-cut'],
    words: {
      'zh-CN': ['让照片动起来', '头发被风吹起，眼睛眨了一下', '想让它怎么动', '风吹过来，她笑了'],
      en: ['Bring a photo to life', 'Hair lifts in the wind, and the eyes blink', 'How should it move?', 'A breeze comes by and she smiles'],
    },
  },
  {
    id: 'old-photo', kind: 'effect', topic: 'alive', needs: 'photo', calls: 'old', cost: 'much',
    want: [72, 0.1], shows: ['old', 'wedding'],
    words: {
      'zh-CN': ['老照片重现', '抹平折痕，补上颜色，再轻轻动起来'],
      en: ['Restore an old photo', 'Creases gone, colour back, and then a little movement'],
    },
  },
  {
    id: 'snow-on-photo', kind: 'effect', topic: 'alive', needs: 'photo', picks: ['strength'],
    want: [44, 0.2], days: { from: 1201, to: 131, only: true }, shows: ['snow', 'alley'],
    words: {
      'zh-CN': ['让照片下雪', '照片里飘起雪，屋檐和树梢亮起彩灯'],
      en: ['Let it snow', 'Snow drifts through the photo, and lights come on along the roofs and trees'],
    },
  },
  {
    id: 'santa-at-home', kind: 'effect', topic: 'alive', needs: 'photo', calls: 'room', cost: 'much',
    want: [38, 0.3], archived: true, shows: ['santa', 'living'],
    words: {
      'zh-CN': ['圣诞老人来过', '客厅的照片里，圣诞老人正悄悄放下礼物'],
      en: ['Santa was here', 'Santa, caught on camera leaving presents in the living room'],
    },
  },
  /* ── one photo, another look ── */
  {
    id: 'restyle', kind: 'effect', topic: 'style', needs: 'photo', look: 'art', spread: true, cost: 'much',
    want: [56, 0.2], shows: ['style', 'anime', 'watercolor', 'clay', 'comic', 'poster', 'papercut'],
    words: {
      'zh-CN': ['照片变画风', '同一张照片，换成动漫、水彩或黏土的样子，再动起来'],
      en: ['Repaint a photo', 'The same photo as anime, watercolour or clay, then moving'],
    },
  },
  /* ── from an idea: things and those who sell them ── */
  {
    id: 'product-ad', kind: 'film', topic: 'brand', needs: 'photo', calls: 'product', takes: ['line'], look: 'film', picks: ['length', 'shape'], start: { film: 'color' }, shape: 'tall', cost: 'some',
    want: [74, 0.4], shows: ['product', 'shoes-cut'],
    words: {
      'zh-CN': ['商品广告', '一张商品图，变成有光影、有卖点的广告片', '好在哪', '一双轻到没感觉的跑鞋，雨天不打滑'],
      en: ['Product ad', 'One product photo, lit and moving, with what is good about it', 'What is good about it', 'Running shoes light as air, with grip in the rain'],
    },
  },
  {
    id: 'product-film', kind: 'film', topic: 'brand', needs: 'page', look: 'film', picks: ['length', 'shape'], start: { film: 'dark' }, shape: 'wide', cost: 'some',
    want: [58, 0.3], shows: ['site'],
    words: {
      'zh-CN': ['官网变宣传片', '读一遍网页，挑出卖点，做成一条产品宣传片'],
      en: ['Website to promo film', 'The page read, its best points picked and made into a promo'],
    },
  },
  {
    id: 'app-demo', kind: 'film', topic: 'brand', needs: 'pictures', calls: 'screens', takes: ['line'], look: 'film', picks: ['length', 'shape'], shape: 'wide',
    want: [42, 0.1], shows: ['app'],
    words: {
      'zh-CN': ['App 演示片', '放几张截图，打开、点击、完成，一步一步走一遍', '重点看什么', '三步就能约好时间'],
      en: ['App demo', 'From a few screenshots: open, tap, done, one step after another', 'What to look at', 'Booked in three taps'],
    },
  },
  {
    id: 'shop-tour', kind: 'film', topic: 'brand', needs: 'pictures', calls: 'shop', takes: ['line'], picks: ['mood', 'shape'], shape: 'tall',
    want: [50, 0], shows: ['shop', 'bar', 'cafe', 'latte'],
    words: {
      'zh-CN': ['店铺介绍', '从门口走进去，看环境，看招牌', '店名，招牌是什么', '巷口面馆，一碗牛肉面卖了二十年'],
      en: ['Shop tour', 'In through the door, a look around, and what it is known for', 'Its name and specialty', 'Corner Noodles, the same beef broth for twenty years'],
    },
  },
  {
    id: 'house-tour', kind: 'film', topic: 'brand', needs: 'pictures', calls: 'rooms', takes: ['line'], picks: ['mood', 'shape'], shape: 'wide',
    want: [40, 0], shows: ['house', 'bedroom', 'living'],
    words: {
      'zh-CN': ['房源介绍', '户型、采光、价格，一间一间看', '在哪，多大，多少钱', '滨江花园，89 平，朝南，420 万'],
      en: ['Property tour', 'The layout, the light and the price, room by room', 'Where, how big, how much?', 'Two bedrooms in Leith, south-facing, £280,000'],
    },
  },
  {
    id: 'logo-motion', kind: 'film', topic: 'brand', needs: 'photo', calls: 'logo', look: 'film', picks: ['shape'], start: { film: 'dark' }, shape: 'wide',
    want: [46, 0], shows: ['logo'],
    words: {
      'zh-CN': ['让 Logo 动起来', '一笔画出来，再轻轻落定'],
      en: ['Animate a logo', 'Drawn in one stroke, then settling into place'],
    },
  },
  /* ── for work ── */
  {
    id: 'slides-to-video', kind: 'film', topic: 'work', needs: 'file', calls: 'slides', takes: ['line'], look: 'film', picks: ['narrate', 'length'], shape: 'wide', cost: 'some',
    want: [58, 0.3], shows: ['pages', 'team'],
    words: {
      'zh-CN': ['PPT 变视频', '每一页动起来，配上讲解', '讲给谁听', '没参加会议的同事'],
      en: ['Slides to video', 'Every slide moving, with someone talking through it', 'Who is it for?', 'Colleagues who missed the meeting'],
    },
  },
  {
    id: 'year-review', kind: 'film', topic: 'work', needs: 'line', takes: ['file', 'pictures'], look: 'film', picks: ['length'], start: { film: 'color' }, shape: 'wide',
    want: [48, 0.1], days: NEW_YEAR_DAYS, shows: ['report'],
    words: {
      'zh-CN': ['年终总结', '一年的数字和大事，一条讲完', '今年做成了什么', '新开两家店，老客回头率涨了三成'],
      en: ['Year in review', 'The numbers and the big moments of the year, in one go', 'What got done this year?', 'Two new shops, a third more regulars'],
    },
  },
  {
    id: 'moving-numbers', kind: 'film', topic: 'work', needs: 'file', calls: 'table', takes: ['line'], look: 'film', picks: ['shape', 'length'], shape: 'wide',
    want: [40, 0.1], shows: ['chart'],
    words: {
      'zh-CN': ['让数据动起来', '表格里的数字，变成会动的图', '想说明什么', '下半年涨得最快'],
      en: ['Make numbers move', 'The figures in a spreadsheet become moving charts', 'What should they show?', 'The second half of the year grew fastest'],
    },
  },
  {
    id: 'party-opening', kind: 'film', topic: 'work', needs: 'line', takes: ['pictures'], look: 'film', picks: ['length'], start: { film: 'dark' }, shape: 'wide',
    want: [38, 0], days: { from: 1210, to: 220 }, shows: ['gala', 'crowd'],
    words: {
      'zh-CN': ['年会开场', '倒数、灯光、公司的名字，全场安静下来', '公司名，今年的主题', '青禾设计，一起发光'],
      en: ['Company party opener', 'A countdown, the lights, the company name, and the room goes quiet', 'The company, and this year’s theme', 'Greenleaf Studio, Shine Together'],
    },
  },
  /* ── what one wants to explain ── */
  {
    id: 'explain-why', kind: 'film', topic: 'explain', needs: 'line', look: 'board', picks: ['length', 'narrate', 'shape'], shape: 'tall', cost: 'some',
    want: [66, 0.25], shows: ['explain'],
    words: {
      'zh-CN': ['把一件事讲明白', '一个问题，配上画面和旁白，一步一步讲清楚', '想讲什么', '为什么天空是蓝色的'],
      en: ['Explain anything', 'One question, answered step by step with pictures and a voice', 'The question', 'Why is the sky blue?'],
    },
  },
  {
    id: 'article-to-video', kind: 'film', topic: 'explain', needs: 'page', look: 'film', picks: ['length', 'narrate', 'shape'], shape: 'tall', cost: 'some',
    want: [50, 0.2], shows: ['article', 'forest'],
    words: {
      'zh-CN': ['文章变视频', '重点挑出来，一段话一个画面'],
      en: ['Article to video', 'The main points picked out, a picture for each'],
    },
  },
  {
    id: 'book', kind: 'film', topic: 'explain', needs: 'line', look: 'board', picks: ['length', 'shape'], shape: 'tall', cost: 'some',
    want: [40, 0.1], shows: ['book'],
    words: {
      'zh-CN': ['一本书讲完', '几个关键想法，配上画面', '哪本书', '《小王子》'],
      en: ['A book in minutes', 'Its key ideas, each with a picture', 'Which book?', 'The Little Prince'],
    },
  },
  {
    id: 'route-map', kind: 'film', topic: 'explain', needs: 'line', takes: ['pictures'], picks: ['length', 'shape'], shape: 'wide',
    want: [42, 0.1], shows: ['route'],
    words: {
      'zh-CN': ['旅行路线动画', '一条线从家出发，经过每一个地方', '经过哪些地方', '成都 → 康定 → 稻城 → 丽江'],
      en: ['Travel route', 'A line sets off from home and passes through every stop', 'The places along the way', 'London → Paris → Lyon → Nice'],
    },
  },
  /* ── for someone ── */
  {
    id: 'birthday-wishes', kind: 'film', topic: 'people', needs: 'line', takes: ['pictures'], look: 'card', picks: ['mood', 'shape'], shape: 'tall',
    want: [80, 0.05], shows: ['birthday', 'cake'],
    words: {
      'zh-CN': ['生日祝福', '气球、蜡烛和照片，名字写在最中间', '谁过生日，想说什么', '小米 25 岁，想去哪就去哪'],
      en: ['Birthday wishes', 'Balloons, candles and photos, with the name in the middle', 'Whose birthday, and the wish', 'Happy 25th, Mia! Go see the world'],
    },
  },
  {
    id: 'memory-film', kind: 'film', topic: 'people', needs: 'pictures', takes: ['line'], picks: ['occasion', 'mood', 'shape'], shape: 'wide',
    want: [86, 0.1], shows: ['prints', 'family', 'picnic', 'toast'],
    words: {
      'zh-CN': ['照片做成回忆片', '从一堆照片里挑好的，排好先后，配上音乐和几句话', '给谁的，想说什么', '外公八十岁，一家人都在'],
      en: ['A film of memories', 'The best of a pile of photos, in order, with music and a few words', 'Who it is for, and a few words', 'Grandpa at eighty, with all of us there'],
    },
  },
  {
    id: 'my-year', kind: 'film', topic: 'people', needs: 'pictures', calls: 'year', takes: ['line'], picks: ['mood', 'shape'], shape: 'tall',
    want: [58, 0.35], days: NEW_YEAR_DAYS, shows: ['year', 'coast', 'ramen', 'street', 'cake', 'hiker', 'latte', 'beach', 'alley', 'picnic', 'train', 'rain', 'forest'],
    words: {
      'zh-CN': ['我的这一年', '十二个月的照片，一分钟看完', '写给这一年的话', '搬了家，换了工作，养了一只猫'],
      en: ['My year', 'Twelve months of photos in one minute', 'A line about the year', 'New flat, new job, and a cat'],
    },
  },
  {
    id: 'our-story', kind: 'film', topic: 'people', needs: 'pictures', calls: 'two', takes: ['line'], picks: ['mood', 'shape'], shape: 'wide',
    want: [62, 0.05], shows: ['story', 'rings', 'beach'],
    words: {
      'zh-CN': ['我们的故事', '从小时候到遇见对方，婚礼上放给大家看', '两个人的名字，怎么认识的', '林夏和周野，在图书馆抢到同一本书'],
      en: ['Our wedding story', 'From childhood to the day they met, for everyone at the wedding', 'The names, and how they met', 'Lin and Zoe, who reached for the same library book'],
    },
  },
  {
    id: 'wedding-invite', kind: 'film', topic: 'people', needs: 'line', takes: ['pictures'], look: 'card', picks: ['mood', 'shape'], start: { card: 'elegant' }, shape: 'tall',
    want: [38, 0], shows: ['wedding', 'rings'],
    words: {
      'zh-CN': ['婚礼请柬', '请柬慢慢打开，写着名字、日子和地方', '新人、时间、地点', '林夏和周野，5 月 2 日，西湖边的草坪'],
      en: ['Wedding invitation', 'The card opens slowly on the names, the day and the place', 'Who, when and where', 'Lin and Zoe, 2 May, on the lawn by the lake'],
    },
  },
  {
    id: 'christmas-card', kind: 'film', topic: 'people', takes: ['line', 'pictures'], look: 'card', picks: ['mood', 'shape'], start: { card: 'elegant' }, shape: 'tall',
    want: [60, 0.15], archived: true, shows: ['christmas', 'toast'],
    words: {
      'zh-CN': ['圣诞贺卡', '雪夜、彩灯和照片，一句祝福慢慢写出来', '祝福的话', '圣诞快乐，外婆'],
      en: ['Christmas card', 'Snow, lights and photos, with a wish written out slowly', 'The wish', 'Merry Christmas, Grandma'],
    },
  },
  {
    id: 'santa-letter', kind: 'film', topic: 'people', needs: 'line', picks: ['shape'], shape: 'wide', cost: 'some',
    want: [40, 0.1], archived: true, shows: ['letter'],
    words: {
      'zh-CN': ['圣诞老人来信', '圣诞老人叫出孩子的名字，念一封专门写来的信', '孩子叫什么，今年做了什么', '乐乐，5 岁，今年学会了自己刷牙'],
      en: ['A letter from Santa', 'Santa says the child’s name and reads a letter written just for them', 'Their name, and what they did this year', 'Leo, 5, learned to ride a bike this year'],
    },
  },
  {
    id: 'new-year-wishes', kind: 'film', topic: 'people', takes: ['line', 'pictures'], look: 'card', picks: ['mood', 'shape'], shape: 'tall',
    want: [54, 0.4], days: { ...NEW_YEAR_DAYS, only: true }, shows: ['newyear', 'neon'],
    words: {
      'zh-CN': ['新年祝福', '烟花亮起来，家人的照片和一句新年的话', '祝福的话', '祝爸妈新的一年身体健康'],
      en: ['New Year wishes', 'Fireworks, family photos and a line for the year ahead', 'The wish', 'A healthy new year to Mum and Dad'],
    },
  },
  {
    id: 'spring-festival', kind: 'film', topic: 'people', takes: ['line', 'pictures'], look: 'card', picks: ['mood', 'shape'], shape: 'tall',
    want: [76, 0.1], days: { from: 110, to: 222, only: true }, shows: ['spring', 'lanterns'],
    words: {
      'zh-CN': ['春节拜年', '红剪纸、全家福，和羊年的一句吉祥话', '拜年的话', '祝外公外婆羊年大吉，身体硬朗'],
    },
  },
  /* ── music ── */
  {
    id: 'lyrics-video', kind: 'film', topic: 'music', needs: 'song', takes: ['pictures'], look: 'lyric', picks: ['shape'], shape: 'wide',
    want: [56, 0.1], shows: ['lyrics', 'crowd'],
    words: {
      'zh-CN': ['歌词视频', '唱到哪句，哪句亮起来'],
      en: ['Lyric video', 'Each line lights up as it is sung'],
    },
  },
  {
    id: 'visualizer', kind: 'film', topic: 'music', needs: 'song', takes: ['photo'], look: 'lyric', picks: ['shape'], shape: 'wide',
    want: [36, 0], shows: ['rings', 'neon'],
    words: {
      'zh-CN': ['跟着音乐跳动', '圆圈、波浪和光，跟着节拍一起动'],
      en: ['Moves with the music', 'Circles, waves and light, all on the beat'],
    },
  },
  {
    id: 'song-for-someone', kind: 'film', topic: 'music', needs: 'line', takes: ['pictures'], picks: ['mood', 'voice'], shape: 'tall', cost: 'much',
    want: [42, 0.3], shows: ['song', 'sunrise'],
    words: {
      'zh-CN': ['给 TA 写首歌', '名字和故事，都唱进歌里', '写给谁，讲什么', '写给阿杰，谢谢他每天送我上班'],
      en: ['A song for someone', 'Their name and their story, sung', 'For whom, and what about?', 'For Jay, who drives me to work every day'],
    },
  },
  /* ── a video one likes ── */
  {
    id: 'follow-video', kind: 'remake', topic: 'follow', needs: 'video', takes: ['line', 'pictures'], picks: ['shape'], cost: 'some',
    want: [80, 0.3], shows: ['remake', 'ramen', 'latte'],
    words: {
      'zh-CN': ['任意视频复刻', '节奏和样子照着来，内容换成新的', '换成什么内容', '我家的咖啡店'],
      en: ['Remake any video', 'The same pace and look, with new content', 'What should it be about?', 'My coffee shop'],
    },
  },
];

/**
 * The library's own templates, by their names there: what each is for, how much it is wanted, its time of year, and the
 * library's music under one that has none of its own. One that is not here (a new one, someone else's) stands with the
 * rest, under `more`.
 */
interface Known { topic: Topic; want: Scene['want']; days?: Days; music?: string }
const TEMPLATES: Readonly<Record<string, Known>> = {
  'travel-diary': { topic: 'life', want: [74, 0.1], music: 'plucky-light-underscore-f5be3b' },
  'travel-vlog': { topic: 'life', want: [60, 0.1] },
  'daily-vlog-opener': { topic: 'life', want: [58, 0.2], music: 'cafe-tape-piano-8646df' },
  'food-review': { topic: 'life', want: [44, 0.1], music: 'morning-kitchen-jazz-04c7e6' },
  'weekend-vlog': { topic: 'life', want: [50, 0.1] },
  'old-days': { topic: 'life', want: [52, 0.1] },
  'weekend-recap': { topic: 'life', want: [44, 0.1], music: 'bright-electro-pop-groove-d9ec8e' },
  'birthday-party': { topic: 'days', want: [70, 0.05], music: 'birthday-celebration-piano-52fa16' },
  'new-year': { topic: 'days', want: [40, 0.4], days: NEW_YEAR_DAYS },
  birthday: { topic: 'days', want: [62, 0] },
  'love-story': { topic: 'days', want: [66, 0.05] },
  'beat-cut': { topic: 'beat', want: [82, 0.25] },
  'cinema-open': { topic: 'beat', want: [52, 0.1] },
  'comic-cuts': { topic: 'beat', want: [40, 0.1] },
  'product-promo': { topic: 'shop', want: [52, 0.1] },
  'flash-sale': { topic: 'shop', want: [44, 0] },
  'product-launch': { topic: 'shop', want: [50, 0.1], music: 'confident-tech-launch-4c279b' },
  'event-announcement': { topic: 'shop', want: [42, 0], music: 'bright-electro-pop-groove-d9ec8e' },
  'brand-intro': { topic: 'shop', want: [40, 0] },
  'tutorial-steps': { topic: 'know', want: [44, 0], music: 'indie-explainer-groove-c6b104' },
  'top-3-countdown': { topic: 'know', want: [42, 0], music: 'playful-electronic-pop-c27b46' },
  'quote-card': { topic: 'know', want: [46, 0], music: 'garden-serenade-piano-strings-5533fa' },
  'how-to': { topic: 'know', want: [38, 0] },
  'news-flash': { topic: 'know', want: [40, 0.1] },
};

/** A template of the library as a card: its own name, its own picture, and as many of one's pictures as it has places for. */
export function templateScene({ cid = '', name }: Pick<LibraryItem, 'cid' | 'name'>): Scene {
  const template = cid.replace(/^template\//, '');
  const { topic = 'more', want = [20, 0], days, music } = TEMPLATES[template] ?? {};
  return {
    id: `template-${template.replace(/[^a-z]+/g, '-')}`, kind: 'template', topic, needs: 'pictures', takes: ['line'], picks: ['frame'], want, ...(days ? { days } : {}), shows: ['template'], template, ...(music ? { music } : {}),
    words: Object.fromEntries(Object.entries(name).map(([language, said]) => [language, [said, ''] as const])),
  };
}

/** The cards offered on `day` to someone who reads `language`. */
export function cardsOn(day: Date, language: Language): readonly Scene[] {
  const cards = SCENES.filter((scene) => scene.words[language] && offered(scene, day));
  return cards.filter(({ id }) => !cards.some(({ instead }) => instead === id));
}
