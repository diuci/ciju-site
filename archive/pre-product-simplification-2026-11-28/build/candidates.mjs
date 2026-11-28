// 拆句候选清单（阶段 4·④：一次录入，第四个消费点）
// 从「作品原文」的原文中切出尚未收录的可拆句，输出《拆句候选清单》，
// 直接成为下一批词句扩充的输入 —— 一段文本既是上下文、又是新卡片来源。
//
// 用法：node build/candidates.mjs
// 产出：data/拆句候选清单.md + data/拆句候选清单.json（不进 www，纯内部素材）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAll } from './load.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const normText = s => String(s || '').replace(/[\s，。、？！；：""''‘’“”（）()《》·—…\-.,!?;:]/g, '');

// 按句末标点切句（与 works.js locatePara 同口径），保留完整句
// para 档用 ||| 分隔段落，先归一为句号再切，避免段落标记混入句子
function splitSentences(text) {
  return String(text || '')
    .replace(/\|\|\|/g, '。')
    .split(/(?<=[。！？；…])/)
    .map(s => s.trim())
    .filter(Boolean);
}

// 候选句价值打分：字数适中、含实义动词/意象词优先
function score(s) {
  const bare = normText(s);
  const len = bare.length;
  if (len < 6) return 0;          // 太短无拆句价值
  if (len > 60) return 0;         // 太长不宜作单条拆句
  if (/^[0-9a-zA-Z\s]*$/.test(bare)) return 0;
  // 含完整主谓或意象的句子（动词/形容词密度）
  let v = 10 + len;
  if (/[了着过在把被].{0,3}[。！？]/.test(s)) v += 5;
  if (/^[“"『]?[^。！？]{2,20}[，,].*[。！？]$/.test(s)) v += 5;   // 逗号开头的复句
  return v;
}

async function main() {
  const D = await loadAll();

  // 已收录正文集合（去标点），用于过滤
  const existing = new Set();
  for (const p of D.pieces) existing.add(normText(p.t));

  const cands = [];   // {work, author, mode, src, sentence, len, score}
  for (const [name, w] of D.works) {
    if (!w.t) continue;
    for (const s of splitSentences(w.t)) {
      const sc = score(s);
      if (sc <= 0) continue;
      const bare = normText(s);
      if (existing.has(bare)) continue;          // 已收录
      cands.push({
        work: name, author: w.a, mode: w.mode, src: w.src,
        s: s, len: bare.length, sc
      });
    }
  }

  // 排序：高分在前；同分按作品拆句覆盖数（覆盖多的作品优先挖素材）
  cands.sort((a, b) => b.sc - a.sc);

  const json = { generated: new Date().toISOString().slice(0, 10), total: cands.length, items: cands };
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'data', '拆句候选清单.json'),
    JSON.stringify(json, null, 1), 'utf8');

  // Markdown 清单：按作品分组，便于批量录入
  const byWork = new Map();
  for (const c of cands) {
    if (!byWork.has(c.work)) byWork.set(c.work, []);
    byWork.get(c.work).push(c);
  }
  const lines = [
    `# 拆句候选清单（${json.generated}）`,
    '',
    `> 由 build/candidates.mjs 从「作品原文」原文切句生成，已剔除词句表中收录的正文。`,
    `> 共 ${cands.length} 句候选，来源作品 ${byWork.size} 篇。下一批词句扩充可直接从中挑选。`,
    '',
  ];
  for (const [work, list] of byWork) {
    lines.push(`## 《${work}》${list[0].author ? ' · ' + list[0].author : ''}（${list.length} 句）`);
    for (const c of list) {
      lines.push(`- ${c.s}${c.src ? `（${c.src}）` : ''}`);
    }
    lines.push('');
  }
  fs.writeFileSync(path.join(ROOT, 'data', '拆句候选清单.md'), lines.join('\n'), 'utf8');

  console.log(`候选句 ${cands.length} 句 · 来源作品 ${byWork.size} 篇`);
  console.log('前 10 句：');
  cands.slice(0, 10).forEach(c => console.log(`  [${c.sc}]《${c.work}》${c.s}`));
}

main().catch(e => { console.error(e); process.exit(1); });
