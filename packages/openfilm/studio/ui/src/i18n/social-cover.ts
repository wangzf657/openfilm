import type { Language } from './index';

const en = {
  project: 'Project covers',
  main: 'Main cover',
  adjust: 'Adjust cover',
  empty: 'This project has no saved covers yet.',
  loadError: 'Could not open the project cover. Try again or choose a local image.',
  crop: 'Drag the crop or use arrow keys to move it.',
  shared: 'Applies to accounts using the shared cover.',
  independent: 'This changes only the selected account’s cover.',
  zoom: 'Zoom',
  reset: 'Center and fit',
  apply: 'Apply crop',
  tiny: 'The selection is too small. Zoom out or choose another image.',
};

export const socialCoverWords: Record<Language, typeof en> = {
  en,
  'zh-CN': {
    project: '项目封面',
    main: '主封面',
    adjust: '调整封面',
    empty: '这个项目还没有保存的封面。',
    loadError: '项目封面读取失败，请重试或选择本地图片。',
    crop: '拖动取景框或用方向键调整位置。',
    shared: '保存后同步到跟随通用封面的账号。',
    independent: '只修改当前账号的封面。',
    zoom: '缩放',
    reset: '恢复居中',
    apply: '应用裁切',
    tiny: '选区太小，请缩小画面或换一张图。',
  },
};
