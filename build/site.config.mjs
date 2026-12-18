export const SITE = {
  name: '积累馆',
  shortName: '积累馆',
  tagline: '说好句，写好文',
  origin: 'https://ciju.diuci.com',
  base: '/',
  desc: '积累馆（说好句）：可按处境查的好词好句、歇后语、成语典故、名言警句、对联、谚语与故事馆，附出处、白话与仿写小练。',
  keywords: ['积累馆','好词好句','说好句','歇后语','成语典故','名言警句','古诗词','每日好句','仿写','金句','成语故事','历史典故'],
  author: '丢词夺理',
  year: new Date().getFullYear()
};

// 站内二级导航；全站八站导航由 ../diuci-core 统一渲染。
export const NAV = [
  { href: '', label: '好词好句' },
  { href: 'xiehouyu/', label: '歇后语' },
  { href: 'chengyu/', label: '成语典故' },
  { href: 'gushi/', label: '故事馆' },
  { href: 'mingyan/', label: '名言警句' },
  { href: 'duilian/', label: '对联库' },
  { href: 'yanyu/', label: '谚语惯用语' },
  { href: 'daily/', label: '每日好句' },
  { href: 'scenes/', label: '场景' },
  { href: 'moods/', label: '心情' },
  { href: 'places/', label: '地点' },
  { href: 'authors/', label: '作者' }
];
