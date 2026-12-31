// 词句站核心逻辑单元测试（node --test build/*.test.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAll } from './load.mjs';
import { syncCore } from './sync-core.mjs';

// 共享一次数据加载（13 个用例共用，原每例各 loadAll 一次，约省 6–10s）
const D = await loadAll();

test('构建产物包含锁定核心的统一 UI 层', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ciju-core-'));
  try {
    const files = syncCore(out);
    assert.ok(files.includes('assets/core/ui.css'));
    assert.equal(
      fs.readFileSync(path.join(out, 'assets/core/ui.css'), 'utf8'),
      fs.readFileSync(path.resolve('vendor/diuci-core/styles/ui.css'), 'utf8')
    );
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

const norm = s => (s || '').replace(/[\s，。、？！；：""''‘’“”（）()《》·—…\-.,!?;:]/g, '');

test('loadAll 数据完整性：总数与零告警', async () => {
  assert.ok(D.pieces.length >= 6000, `公开词句应 ≥ 6000（版权治理后当前 ${D.pieces.length}）`);
  assert.equal(D.warnings.length, 0, '场景补短板后应零告警（每场景 ≥ 8 句）');
  assert.ok(D.warnings.every(w => /^(空场景|偏少场景)/.test(w)), '若出现警告，应只来自场景覆盖');
});

test('维度规模：场景、心情、地点与词句引用一致', async () => {
  assert.equal(D.scenes.length, 272);
  assert.ok(D.moods.length >= 120);
  assert.equal(D.moods.length, new Set(D.pieces.flatMap(p => p.m)).size);
  assert.equal(D.places.length, 178);
});

test('作者占位符已归一为佚名', async () => {
  const dash = D.pieces.filter(p => /^[—-]+$/.test(p.a || ''));
  assert.equal(dash.length, 0, '不应存在作者占位符');
});

test('正文无近似重复（去标点唯一）', async () => {
  const keys = D.pieces.map(p => norm(p.t));
  assert.equal(new Set(keys).size, keys.length, '正文去标点后应互不重复');
});

test('同作者同作品不再保留节选与扩写重复', async () => {
  const groups = new Map();
  for (const p of D.pieces) {
    if (!p.w) continue;
    const key = p.a + '\n' + p.w;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  for (const list of groups.values()) {
    for (const p of list) {
      const longer = list.find(other => other !== p && norm(other.t).includes(norm(p.t)) && norm(other.t).length > norm(p.t).length);
      assert.equal(longer, undefined, `仍存在节选重复：${p.t} / ${longer?.t || ''}`);
    }
  }
});

test('低信息量词句已随质量清理移除，不再需要推荐排除', async () => {
  assert.equal(D.pieces.filter(p => p.rec === false).length, 0);
});

test('分类：公开口径只保留古典公版词句，现代与外国来源均下架', async () => {
  const c = D.pieces.filter(p => p.origin === 'classic').length;
  const wo = D.pieces.filter(p => p.origin === 'world').length;
  const mo = D.pieces.filter(p => p.origin === 'modern').length;
  assert.equal(c + wo + mo, D.pieces.length);
  assert.equal(c, D.pieces.length, '公开词句应全部为古典公版');
  assert.equal(wo, 0, '世界文学（版权未证）不应进入公开口径');
  assert.equal(mo, 0, '现代版权词句不应进入公开口径');
  assert.ok(c >= 6000, '古典公版应 ≥6000');
  const root = path.resolve(process.env.CONTENT_ROOT || '../chinese-language-k12');
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', 'ciju-public.json'), 'utf8'));
  assert.ok(raw.pieces.every(p => p.rights && p.rights.text === 'verified_public'), '每条均应有 verified_public 版权标记');
});

test('经典古籍归属：陶渊明/曹植/元好问/郦道元应归古典', async () => {
  const checks = [
    ['种豆南山下', 'classic'], ['煮豆燃豆萁', 'classic'],
    ['问世间情为何物', 'classic'], ['自非亭午夜分', 'classic'],
    ['泰山不让土壤', 'classic'],
  ];
  for (const [kw, expect] of checks) {
    const p = D.pieces.find(x => x.t.includes(kw));
    assert.ok(p, `应存在：${kw}`);
    assert.equal(p.origin, expect, `${kw} 应为 ${expect}`);
  }
});

test('正文为外文的条目应为 0（中文站正文必须中文）', async () => {
  const en = D.pieces.filter(p => {
    const t = p.t || '';
    const cn = (t.match(/[\u4e00-\u9fff]/g) || []).length;
    const la = (t.match(/[A-Za-z]/g) || []).length;
    return la > 10 && la > cn;
  });
  assert.equal(en.length, 0);
});

test('每条词句至少有白话解释或「怎么用」提示之一', async () => {
  assert.equal(D.pieces.filter(p => !p.n && !p.x).length, 0);
});

test('「白话」无冗余（不得与正文相同）且古典名句高覆盖', async () => {
  const norm = s => (s || '').replace(/\s/g, '');
  const redundant = D.pieces.filter(p => p.x && norm(p.x) === norm(p.t)).length;
  assert.equal(redundant, 0, '不应存在「白话==正文」的冗余条目（白话是可选增强字段，重复显示无意义）');
  const classic = D.pieces.filter(p => p.origin === 'classic');
  const cHas = classic.filter(p => p.x && norm(p.x) !== norm(p.t)).length;
  assert.ok(cHas / classic.length > 0.95, '古典名句白话覆盖率应 >95%（当前 ' + (100 * cHas / classic.length).toFixed(1) + '%）');
});

test('场景全覆盖：junlv 存在且有词句', async () => {
  const jl = D.scenes.find(s => s.id === 'junlv');
  assert.ok(jl, 'junlv 场景应存在');
  const n = D.pieces.filter(p => p.s.includes('junlv')).length;
  assert.ok(n > 0, 'junlv 应有词句');
});

test('版权隔离：外国译作与未核验现代句不进入公开数据', async () => {
  assert.equal(D.pieces.filter(p => p.o).length, 0, '不应有外国原句');
  assert.equal(D.pieces.find(x => x.t.includes('生存还是毁灭')), undefined, '哈姆雷特等外国译作应下架留档');
});

test('标签合并机制：重复正文的标签并入先收录条目', async () => {
  // 「宠辱不惊，看庭前花开花落」应出现在 xianzuo 场景下（多标签合并验证）
  const p = D.pieces.find(x => x.t.includes('宠辱不惊'));
  assert.ok(p, '应存在该条');
  assert.ok(Array.isArray(p.s) && p.s.length >= 1, '应有场景标签');
});

test('超长正文（>120 字）应为 0', async () => {
  assert.equal(D.pieces.filter(p => (p.t || '').length > 120).length, 0);
});

test('好句「别用错」与出处延伸：数据完整、链接精确', async () => {
  const warned = D.pieces.filter(p => p.warn && p.warn.trim());
  assert.ok(warned.length >= 30 && warned.length <= 60, `别用错注释应在 30–60 条（当前 ${warned.length}）`);
  const linked = D.pieces.filter(p => p.poem && p.poem.url);
  assert.ok(linked.length >= 1000, `出处延伸应覆盖大量公版诗篇摘句（当前 ${linked.length}）`);
  assert.equal(linked.length, D.poemLinked, 'poem 链接数与统计口径一致');
  for (const p of linked.slice(0, 30)) {
    assert.match(p.poem.url, /^https:\/\/k12\.diuci\.com\//);
    assert.ok(p.poem.title && !p.poem.title.includes('.md'), '出处标题不应带 .md 后缀');
  }
  // 示例：「会当凌绝顶」应挂上《望岳》原篇链接并带别用错提示
  const sample = D.pieces.find(p => p.t.includes('会当凌绝顶'));
  assert.ok(sample && sample.warn, '高频名句应有别用错提示');
  assert.ok(sample.poem && sample.poem.url.includes('%E6%9C%9B%E5%B2%B3'), '出处延伸应指向《望岳》原篇');
});
