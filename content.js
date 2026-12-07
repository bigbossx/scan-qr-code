const t = (key) => chrome.i18n.getMessage(key);
const cache = new WeakMap(); // 元素 -> Promise<text|null>
let lastPos = { x: 0, y: 0 };
let timer = null;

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
  if (!cache.has(el)) {
    const src = sourceOf(el);
    cache.set(el, src ? chrome.runtime.sendMessage({ type: 'decode', src }) : Promise.resolve(null));
  }
  return cache.get(el);
}

document.addEventListener(
  'mouseover',
  (e) => {
    clearTimeout(timer);
    const el = e.target;
    timer = setTimeout(async () => {
      const text = await decode(el).catch(() => null);
      chrome.runtime.sendMessage({ type: 'hover', text }).catch(() => {});
    }, 150);
  },
  true
);

let lastTarget = null;
let pendingSnap = Promise.resolve(null);

document.addEventListener(
  'contextmenu',
  (e) => {
    lastPos = { x: e.clientX, y: e.clientY };
    lastTarget = e.target;
    // 右键瞬间就截图识别：之后鼠标移到菜单上，hover 弹出的二维码可能会消失
    pendingSnap = chrome.runtime
      .sendMessage({ type: 'snap', x: e.clientX, y: e.clientY, dpr: devicePixelRatio, inFrame: window !== top })
      .catch(() => null);
    decode(e.target).catch(() => null); // 同时直接解图片，结果进缓存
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

function showPanel(text) {
  closePanel();
  const isUrl = !!text && /^https?:\/\//i.test(text);

  panelHost = document.createElement('div');
  panelHost.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0';
  const root = panelHost.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      .box{box-sizing:border-box;width:380px;max-width:calc(100vw - 16px);padding:14px 16px;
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

  document.documentElement.appendChild(panelHost);

  // 放在右键位置附近，不超出视口
  const box = root.querySelector('.box');
  const { width, height } = box.getBoundingClientRect();
  const left = Math.min(Math.max(8, lastPos.x + 8), innerWidth - width - 8);
  const top = lastPos.y + 8 + height > innerHeight - 8 ? Math.max(8, lastPos.y - height - 8) : lastPos.y + 8;
  panelHost.style.left = `${left}px`;
  panelHost.style.top = `${top}px`;

  document.addEventListener('keydown', onKey, true);
  setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0);
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'scan') {
    (async () => {
      const fromImage = lastTarget ? await decode(lastTarget).catch(() => null) : null;
      showPanel(fromImage || (await pendingSnap));
    })();
  }
});
