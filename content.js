const t = (key) => chrome.i18n.getMessage(key);
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(() => r(null), ms))]);

// ---------- 解码 ----------
// 按元素缓存，并记下当时的图源；图源变了或图片重新加载（同 URL 刷新的登录码）都会失效。canvas 内容可变，不缓存。
const cache = new WeakMap(); // 元素 -> { src, promise }

function sourceOf(el) {
  if (el instanceof HTMLImageElement) return el.currentSrc || el.src || null;
  if (el instanceof HTMLCanvasElement) {
    try {
      return el.toDataURL();
    } catch {
      return null; // 被跨域污染的 canvas 读不了
    }
  }
  if (!(el instanceof Element)) return null;
  const bg = getComputedStyle(el).backgroundImage.match(/url\(["']?(.+?)["']?\)/);
  return bg ? new URL(bg[1], location.href).href : null;
}

function decode(el) {
  const src = el && sourceOf(el);
  if (!src) return Promise.resolve(null);
  const request = () => chrome.runtime.sendMessage({ type: 'decode', src }).catch(() => null);
  if (el instanceof HTMLCanvasElement) return request();
  const hit = cache.get(el);
  if (hit && hit.src === src) return hit.promise;
  const promise = request();
  cache.set(el, { src, promise });
  return promise;
}

// load 事件不冒泡，用捕获阶段监听：图片（重新）加载完就让缓存失效
document.addEventListener('load', (e) => cache.delete(e.target), true);

// ---------- 悬停预识别：更新右键菜单 ----------
let hoverSeq = 0;
let hoverShown = false; // 本 frame 是否让菜单显示了链接
let hoverTimer = null;

function setHover(text) {
  if (!text && !hoverShown) return;
  hoverShown = !!text;
  chrome.runtime.sendMessage({ type: 'hover', text }).catch(() => {});
}

document.addEventListener(
  'mouseover',
  (e) => {
    clearTimeout(hoverTimer);
    const el = e.target;
    const seq = ++hoverSeq;
    setHover(null); // 先隐藏上一个元素的菜单项，免得在新元素上右键时看到旧链接
    hoverTimer = setTimeout(async () => {
      const text = await decode(el);
      if (seq === hoverSeq) setHover(text); // 鼠标已经移走的过期结果直接丢弃
    }, 150);
  },
  true
);

// 鼠标离开本 frame（进入别的 iframe 或移出窗口）：作废进行中的识别并隐藏菜单项
document.addEventListener(
  'mouseout',
  (e) => {
    if (e.relatedTarget) return;
    clearTimeout(hoverTimer);
    hoverSeq++;
    setHover(null);
  },
  true
);

// ---------- 右键：给这一次右键拍快照，菜单点击时只用这次的结果 ----------
let ctx = null; // { id, pos, image: Promise, snap: Promise }
let ctxSeq = 0;

document.addEventListener(
  'contextmenu',
  (e) => {
    ctx = {
      id: ++ctxSeq,
      pos: { x: e.clientX, y: e.clientY },
      // 右键瞬间直接解图片（canvas 读的也是此刻的像素）
      image: decode(e.target),
      // 右键瞬间截图识别：之后鼠标移到菜单上，hover 弹出的二维码可能会消失
      snap: chrome.runtime
        .sendMessage({ type: 'snap', x: e.clientX, y: e.clientY, dpr: devicePixelRatio, inFrame: window !== top })
        .catch(() => null),
    };
  },
  true
);

// ---------- 页内结果浮层（Shadow DOM 隔离页面样式，文字可选中复制） ----------
let panelHost = null;

function closePanel() {
  panelHost?.remove();
  panelHost = null;
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('mousedown', onOutside, true);
}
function onKey(e) {
  if (e.key === 'Escape') closePanel();
}
function onOutside(e) {
  if (panelHost && !e.composedPath().includes(panelHost)) closePanel();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

function showPanel(text, pos = ctx?.pos ?? { x: 16, y: 16 }) {
  closePanel();
  const isUrl = !!text && /^https?:\/\//i.test(text);

  panelHost = document.createElement('div');
  panelHost.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0';
  const root = panelHost.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      .box{box-sizing:border-box;width:380px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;padding:14px 16px;
        background:#fff;color:#1f2329;border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.22);
        font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      .title{font-weight:600;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center}
      .x{cursor:pointer;color:#8f959e;font-size:16px;line-height:1;border:0;background:none;padding:0 2px}
      .text{user-select:text;-webkit-user-select:text;cursor:text;word-break:break-all;
        background:#f5f6f7;border-radius:6px;padding:8px 10px;max-height:160px;overflow:auto;white-space:pre-wrap}
      .empty{color:#8f959e}
      .btns{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
      button.b{cursor:pointer;border:1px solid #d0d3d6;background:#fff;color:#1f2329;border-radius:6px;
        padding:5px 14px;font:inherit}
      button.b:hover{background:#f2f3f5}
      button.p{background:#1664ff;border-color:#1664ff;color:#fff}
      button.p:hover{background:#3c7cff}
    </style>
    <div class="box">
      <div class="title"><span></span><button class="x">✕</button></div>
      <div class="text"></div>
      <div class="btns"></div>
    </div>`;

  root.querySelector('.title span').textContent = t(!text ? 'panelTitle' : isUrl ? 'panelTitleUrl' : 'panelTitleText');
  const textEl = root.querySelector('.text');
  if (text) textEl.textContent = text;
  else {
    textEl.textContent = t('panelNotFound');
    textEl.classList.add('empty');
  }
  const xBtn = root.querySelector('.x');
  xBtn.title = t('closeTip');
  xBtn.onclick = closePanel;

  const btns = root.querySelector('.btns');
  const addBtn = (label, primary, onClick) => {
    const b = document.createElement('button');
    b.className = primary ? 'b p' : 'b';
    b.textContent = label;
    b.onclick = () => onClick(b);
    btns.appendChild(b);
  };
  if (text) {
    addBtn(t('btnCopy'), !isUrl, async (b) => {
      b.textContent = t((await copyText(text)) ? 'btnCopied' : 'btnCopyFailed');
      setTimeout(() => (b.textContent = t('btnCopy')), 1200);
    });
  }
  if (isUrl) {
    addBtn(t('btnOpen'), true, () => {
      chrome.runtime.sendMessage({ type: 'open', url: text });
      closePanel();
    });
  }
  if (!text) addBtn(t('btnClose'), false, closePanel);

  // 挂到当前可交互的顶层：全屏元素或打开的模态框里，再用 popover 进入 top layer，避免被遮挡或处于 inert 状态
  const modals = document.querySelectorAll('dialog:modal');
  const container = document.fullscreenElement || modals[modals.length - 1] || document.documentElement;
  container.appendChild(panelHost);
  if (panelHost.showPopover) {
    panelHost.popover = 'manual';
    panelHost.showPopover();
  }

  // 放在右键位置附近，不超出视口
  const box = root.querySelector('.box');
  const { width, height } = box.getBoundingClientRect();
  const left = Math.max(8, Math.min(pos.x + 8, innerWidth - width - 8));
  const below = pos.y + 8 + height <= innerHeight - 8;
  const top = Math.max(8, below ? pos.y + 8 : Math.min(pos.y - height - 8, innerHeight - height - 8));
  panelHost.style.left = `${left}px`;
  panelHost.style.top = `${top}px`;

  document.addEventListener('keydown', onKey, true);
  setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0);
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  // 「打开：…」菜单点击：用这次右键时解出的结果（图源在鼠标不动时被页面换掉也不会打开旧链接）
  if (msg.type === 'getHover') {
    withTimeout(ctx ? ctx.image : Promise.resolve(null), 3000).then(reply);
    return true;
  }
  if (msg.type === 'show') showPanel(msg.text);
  if (msg.type === 'scan' && ctx) {
    const current = ctx;
    (async () => {
      // 直接解图片最多等 1.5 秒，图片请求卡住时不挡住截图结果
      const text = (await withTimeout(current.image, 1500)) || (await current.snap);
      if (current.id === ctxSeq) showPanel(text, current.pos); // 已经有更新的右键了，旧结果不再覆盖
    })();
  }
});
