// 建议词典器：生成「前缀联想」用的有序词条表（架构 3.7 下拉 = 前缀联想 + 本地历史）。
// 词条覆盖：场景名(+关键词)、心情名、地点名、作者名；并为名称生成拼音全拼/首字母形式，
// 使输入 "sushi"/"ss" 也能联想出「苏轼」。每条 = { t: 词条, ty: 类型, q: 目标查询串 }，
// 按 t 升序排列，运行时做二分前缀查找。q 直接复用运行时 query 协议（s=/m=/pl=/a=/q=）。
import { pinyinFull, pinyinInitials, emitPack } from './dataplan.mjs';

export function buildSuggest(D, { write }) {
  const items = [];
  const push = (t, ty, q) => { if (t && t.trim()) items.push({ t: t.trim(), ty, q }); };

  D.scenes.forEach(s => {
    push(s.name, 'scene', `s=${s.id}`);
    (s.kw || []).forEach(k => push(k, 'scene', `s=${s.id}`));
  });
  D.moods.forEach(m => push(m.name, 'mood', `m=${m.id}`));
  D.places.forEach(pl => push(pl.name, 'place', `pl=${pl.id}`));
  D.authors.forEach(a => push(a.name, 'author', `a=${a.slug}`));

  // 名称的拼音形式（全拼 + 首字母），扩联想召回
  D.authors.forEach(a => {
    const f = pinyinFull(a.name), i = pinyinInitials(a.name);
    if (f) push(f, 'author', `a=${a.slug}`);
    if (i && i.length > 1) push(i, 'author', `a=${a.slug}`);
  });
  D.scenes.forEach(s => {
    const f = pinyinFull(s.name), i = pinyinInitials(s.name);
    if (f) push(f, 'scene', `s=${s.id}`);
    if (i && i.length > 1) push(i, 'scene', `s=${s.id}`); // 首字母需 >1 才有区分度
  });

  // 去重（同 t+ty+q 只留一条），再按 t 升序
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const k = it.t + '|' + it.ty + '|' + it.q;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  out.sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0));

  return Object.assign(emitPack('suggest', out, write), { count: out.length });
}
