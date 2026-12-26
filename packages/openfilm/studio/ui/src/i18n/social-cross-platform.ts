import type { Language } from './index.ts';

export const platformAliases = { 'b站': 'bilibili', 微信视频号: 'weixin' } as const;
export const batchHeaders = {
  platform: ['platform', '平台', '发布平台', '投稿先', '플랫폼', 'plataforma'],
  version: ['version', 'draftid', '成片id', '版本id', 'バージョン', '버전', 'versión'],
  accountId: ['accountid', '账号id', 'アカウントid', '계정id', 'id de cuenta'],
  period: ['period', '统计范围', '周期', '集計期間', '기간', 'período'],
  traffic: ['traffic', '流量口径', '来源范围', '流入区分', '유입', 'tráfico'],
};

const en = {
  summary: 'Performance by account', portfolio: 'Video performance', metric: 'Metric',
  available: 'Accounts with data', pending: 'Awaiting data', absent: 'Metric unavailable', shared: 'Shared history',
  comparison: 'Times use UTC+8. Daily reports keep their original date. Changes use the same period and traffic settings. Platforms count views differently.',
  batch: 'Import across platforms', download: 'Download template', apply: 'Import ready rows',
  fileHint: 'Fill in the template for this video. Keep its platform, account and version columns. UTF-8 CSV, up to 2 MB and 1,000 rows.',
  dateHint: 'Use YYYY-MM-DD, with optional HH:mm for cumulative counts. Times are UTC+8. Leave unavailable metrics blank. Enter completion as 0–100 and average watch time in seconds.',
  scopeHint: 'Defaults are lifetime and unknown. Use daily for one day, organic for unpaid traffic or all to include paid traffic.',
  sharedHint: 'Accounts with shared history are excluded. Open the account details to refresh its saved post.',
  columns: 'Use platform, asOf and at least one metric. Remove unknown or repeated columns. Check the template for accepted fields.',
  wrongAccount: 'No unique submitted account. Check platform and account ID.',
  wrongVersion: 'Different video version', wrongScope: 'Check period and traffic', wrongMetric: 'Unsupported metric',
  confirm: 'I checked the video, accounts, dates and metrics. Import only ready rows.',
  changed: 'Records changed. Choose the file again to check it against the latest data.',
  imported: 'Rows imported', metrics: 'New values', reading: 'Reading file…',
};

export const crossWords: Record<Language, typeof en> = {
  en,
  'zh-CN': {
    summary: '各平台表现', portfolio: '成片复盘', metric: '对比指标',
    available: '已有数据的账号', pending: '待回流', absent: '该项暂无数据', shared: '共享记录',
    comparison: '只比较同账号、同口径的两次读数。各平台的播放定义不同。时刻按 UTC+8 显示，日报保留原日期。',
    batch: '批量导入 CSV', download: '下载成片模板', apply: '导入可用行',
    fileHint: '按模板填写这条成片的数据，保留平台、账号和版本列。支持 UTF-8 CSV，最多 2 MB、1,000 行。',
    dateHint: '日期用 YYYY-MM-DD，累计读数可加 HH:mm，按 UTC+8。缺失项留空，完播率填 0 到 100，平均观看时长填秒数。',
    scopeHint: '默认累计（lifetime）、未区分流量（unknown）。单日填 daily，仅自然流量填 organic，含推广填 all。',
    sharedHint: '共享记录的账号已排除。请打开对应账号详情，刷新已关联的作品。',
    columns: '需有平台、日期和至少一个指标。请按模板检查列名，移除未知列和重复列。',
    wrongAccount: '未匹配到唯一的已提交账号，请核对平台和账号 ID。',
    wrongVersion: '成片版本不匹配', wrongScope: '请核对统计范围和流量口径', wrongMetric: '该平台不支持此指标',
    confirm: '我已核对成片、账号、日期和读数，仅导入标为可导入的行。',
    changed: '记录已更新，请重新选择文件并预览。', imported: '已导入行数', metrics: '新增读数', reading: '正在读取文件…',
  },
};
