// 拼音检索辅助文件（架构 2.3「中文需生成拼音条目：首字母 + 全拼」）。
//
// 设计取舍：不把拼音塞进核心倒排索引（v1 那样做会让索引 brotli 达 1.07MB，压垮预加载关键路径），
// 而是单独产出一个「可独立加载」的拼音文件，运行时只有在查询里出现拉丁字母时才按需拉取。
//
// 结构：按全局 id 顺序把每条正文的「全拼」「首字母」用 \n 连接成两个大字符串。
// 运行时在 Worker 里对这两个串做子串扫描（11,378 行、每行几十字节，一次扫描 <10ms），
// 因此支持「句中任意位置」的拼音命中，比 v1 的整句前缀匹配召回更准。
import { pinyinFull, pinyinInitials, emitPack } from './dataplan.mjs';

export function buildPinyin(D, { write }) {
  const full = [];
  const init = [];
  D.pieces.forEach(p => {
    const t = p.t || '';
    full.push(pinyinFull(t));
    init.push(pinyinInitials(t));
  });
  const payload = {
    v: 1,
    total: D.pieces.length,
    // 每行一条，行号 = 全局整数 id（与分片/索引同一套 id 顺序）
    full: Buffer.from(full.join('\n'), 'utf8'),
    init: Buffer.from(init.join('\n'), 'utf8')
  };
  return Object.assign(emitPack('pinyin', payload, write), { count: D.pieces.length });
}
