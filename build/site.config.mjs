export const SITE = {
  name: '好词好句',
  shortName: '词句',
  tagline: '此刻，说句好的',
  origin: 'https://ciju.diuci.com',
  base: '/',
  desc: '按此刻的处境找好词好句。搜索、场景、心情、地点、作者与二十四节气，收录古今中外可复制的短句；每句标注作者、作品与年代，并附使用建议、白话译文和外文原句。',
  keywords: ['好词好句','词句','古诗词','名人名言','朋友圈文案','金句','诗词摘抄','使用建议'],
  author: '丢词夺理',
  year: new Date().getFullYear()
};

// 站内二级导航；全站七站导航由 ../diuci-core 统一渲染。
export const NAV = [
  { href: '', label: '首页' },
  { href: '/#today', label: '今日' },
  { href: '/#random', label: '随机' },
  { href: 'scenes/', label: '场景' },
  { href: 'moods/', label: '心情' },
  { href: 'places/', label: '地点' },
  { href: 'authors/', label: '作者' },
  { href: '?view=jq', label: '二十四节气' },
  { href: 'search/', label: '搜索' }
];
