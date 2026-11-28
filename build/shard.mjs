// 分片器：把 D.pieces 按 SHARD_SIZE 切片，每片 msgpack 编码后以「内容哈希」命名，
// 输出 .gz 压缩（浏览器 DecompressionStream 标准不含 brotli，只产 .gz；见 hashsearch.js）。
// 全局整数 id = 分片下标 * SHARD_SIZE + 片内下标；索引器与此保持一致（见 dataplan.mjs）。
import zlib from 'node:zlib';
import msgpack from 'msgpack-lite';
import { createHash } from 'node:crypto';
import { SHARD_SIZE, pieceToRecord } from './dataplan.mjs';

export function buildShards(D, { write }) {
  const pieces = D.pieces;
  const total = pieces.length;
  const shardCount = Math.max(1, Math.ceil(total / SHARD_SIZE));
  const shards = [];
  for (let si = 0; si < shardCount; si++) {
    const slice = pieces
      .slice(si * SHARD_SIZE, (si + 1) * SHARD_SIZE)
      .map(pieceToRecord);
    const mp = msgpack.encode({ v: 1, pieces: slice });
    const gz = zlib.gzipSync(mp, { level: 6 });          // 最高压缩：传输体积优先，构建时间可接受
    // h = 未压缩 msgpack 的内容哈希（与压缩方式无关，用于命名与版本锁定）
    // hgz = gz 产物的校验值：运行时下载到的就是压缩字节，直接校验它才不必先解压（架构 3.4）
    const h = createHash('sha256').update(mp).digest('hex').slice(0, 12);
    const hgz = createHash('sha256').update(gz).digest('hex').slice(0, 12);
    const n = `shard.${h}.mpack`;
    write(`data/${n}.gz`, gz);
    shards.push({ h, hgz, n, count: slice.length, bytes: mp.length, gz: gz.length });
  }
  return { shards, shardCount, total };
}
