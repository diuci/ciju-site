// 搜索输入归一：繁体查询转简体后匹配简体索引与词典。
// 本站 UI 与数据统一简体；这里不再包含简繁开关、DOM 转换或 MutationObserver。
// 日语假名原文不参与转换，避免检索时误改外文原句。
const HAS_KANA = /[\u3040-\u30ff]/;
let t2sFn = null;
let loadP = null;
const cache = new Map();

export async function ensureOpenCC() {
  if (loadP) return loadP;
  loadP = import('./opencc/t2cn.js').then(mod => {
    t2sFn = mod.Converter({ from: 't', to: 'cn' });
  }).catch(err => { loadP = null; throw err; });
  return loadP;
}

export function t2s(text) {
  const s = String(text == null ? '' : text);
  if (!t2sFn || HAS_KANA.test(s)) return s;
  const hit = cache.get(s);
  if (hit !== undefined) return hit;
  const out = t2sFn(s);
  if (cache.size >= 30000) cache.clear();
  cache.set(s, out);
  return out;
}

// Worker 查询与联想均先经过 initSearch/ensureSuggest 等待归一字典就绪。
export function normalizeQuery(q) {
  return t2s(String(q == null ? '' : q));
}
