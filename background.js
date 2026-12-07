importScripts('jsQR.js');

const OPEN_ID = 'qr-open';
const SCAN_ID = 'qr-scan';
let currentText = null;
const t = (key, sub) => chrome.i18n.getMessage(key, sub);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: OPEN_ID, title: t('menuQr'), contexts: ['all'], visible: false });
  chrome.contextMenus.create({ id: SCAN_ID, title: t('menuScan'), contexts: ['all'] });
});

const short = (s) => (s.length > 60 ? s.slice(0, 57) + '…' : s);
const isWebUrl = (s) => /^https?:\/\//i.test(s);

function setMenu(text) {
  currentText = text;
  chrome.contextMenus.update(
    OPEN_ID,
    text
      ? {
          visible: true,
          title: t(isWebUrl(text) ? 'menuOpen' : 'menuText', short(text)),
        }
      : { visible: false }
  );
}

// 解码：长边缩到 1000px 以内，速度够快
function decodeBitmap(bmp, sx = 0, sy = 0, sw = bmp.width, sh = bmp.height) {
  if (sw <= 0 || sh <= 0) return null;
  const scale = Math.min(1, 1000 / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  return jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}

async function decodeUrl(src) {
  const blob = await (await fetch(src)).blob(); // 有 host_permissions，跨域图片也能拿到
  return decodeBitmap(await createImageBitmap(blob));
}

// 右键瞬间截图识别：这时 hover 才出现的二维码弹层还在屏幕上
async function snapDecode(tab, { x, y, dpr, inFrame }) {
  const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  const bmp = await createImageBitmap(await (await fetch(shot)).blob());
  // 先小范围再大范围（码小的时候小区域识别率更高），最后整屏；iframe 内坐标不准，直接整屏
  const radii = inFrame ? [] : [150, 300, 500];
  for (const cssR of radii) {
    const r = cssR * dpr;
    const sx = Math.max(0, x * dpr - r);
    const sy = Math.max(0, y * dpr - r);
    const text = decodeBitmap(bmp, sx, sy, Math.min(2 * r, bmp.width - sx), Math.min(2 * r, bmp.height - sy));
    if (text) return text;
  }
  return decodeBitmap(bmp);
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'decode') {
    decodeUrl(msg.src).then((t) => reply(t), () => reply(null));
    return true; // 异步 reply
  }
  if (msg.type === 'snap' && sender.tab) {
    snapDecode(sender.tab, msg).then(
      (t) => reply(t),
      (e) => {
        console.warn('截图识别失败', e);
        reply(null);
      }
    );
    return true;
  }
  if (msg.type === 'hover') setMenu(msg.text);
  if (msg.type === 'open' && isWebUrl(msg.url)) {
    chrome.tabs.create({ url: msg.url, index: sender.tab ? sender.tab.index + 1 : undefined });
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === OPEN_ID && currentText) {
    if (isWebUrl(currentText)) chrome.tabs.create({ url: currentText, index: tab.index + 1 });
    return;
  }
  if (info.menuItemId === SCAN_ID) {
    // 结果在右键时就已经开始算了，交给发生右键的那个 frame 去取结果并展示
    chrome.tabs.sendMessage(tab.id, { type: 'scan' }, { frameId: info.frameId ?? 0 }).catch(() => {});
  }
});
