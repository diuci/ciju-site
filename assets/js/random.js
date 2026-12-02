// 随机一句：首页「随便来一句」按钮触发，从新分片运行时随机取一条渲染。
import { initRecords, randomCards } from './records.js';
import { renderCard, setMeta } from './card.js';
import { loadMeta } from './meta.js';
import { baseHref } from './util.js';

export async function mountRandom(root = document) {
  const box = root.querySelector('[data-random-box]');
  if (!box) return;
  const R = baseHref();

  // 监听先绑、数据后取：首访初始化失败时按钮也不能变成「点了没反应」。
  let ready = false;
  const ensureReady = async () => {
    if (ready) return;
    await initRecords(R);
    try { setMeta(await loadMeta()); }
    catch (e) { console.error('[random] meta 加载失败', e); }  // meta 只供释义，不挡取句
    ready = true;
  };

  const clearTip = () => {
    document.querySelectorAll('.random-tip').forEach(el => el.remove());
  };
  const showTip = btn => {
    clearTip();
    if (!btn) return;
    const tip = document.createElement('span');
    tip.className = 'random-tip';
    tip.setAttribute('role', 'status');
    tip.textContent = '没取到句子，再试一次';
    btn.insertAdjacentElement('afterend', tip);
  };

  const paint = async () => {
    await ensureReady();
    const rec = (await randomCards(1))[0];
    if (!rec) throw new Error('取句结果为空');   // randomCards 失败返回 []，不能静默当作成功
    box.hidden = false;
    box.innerHTML = renderCard(rec, { R });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-random]');
    if (!btn) return;
    e.preventDefault();
    clearTip();
    try {
      await paint();
    } catch (err) {
      console.error('[random] 取句失败', err);
      showTip(btn);   // 失败反馈给在按钮旁，不再只有 console.error
    }
  });
}
