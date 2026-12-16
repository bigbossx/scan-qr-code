<p align="center"><img src="icons/icon128.png" width="96" alt="icon"></p>

<h1 align="center">Scan QR Code</h1>

<p align="center">在网页上的二维码处右键，菜单里直接显示识别出的链接，点一下就能打开。</p>

<p align="center"><img src="docs/demo.gif" width="800" alt="在 facebook.com 登录页的二维码上右键识别"></p>

## 功能

- **悬停预识别**：鼠标停在二维码图片上约半秒，右键菜单顶部会出现「打开：https://…」，点击就在右侧新标签页打开。
- **识别此处二维码**：适用于 canvas、SVG、CSS 背景、视频画面、鼠标悬停才弹出的二维码等情况。在你右键的那一刻截图，从鼠标位置附近由小到大识别，最后整屏兜底。
- **结果浮层**：识别结果显示在右键位置旁边，可以选中文字、一键复制，也可以直接打开。按 Esc 或点击浮层外面关闭。
- **中英双语**：界面语言跟随浏览器，中文环境显示中文，其他语言显示英文。
- **安全**：只会打开 `http` / `https` 链接，其他内容（如 `javascript:`、纯文本）只展示、可复制，不会执行。

## 安装

本插件没有上架 Chrome 应用商店，用开发者模式加载：

1. 到 [Releases](https://github.com/bigbossx/scan-qr-code/releases) 下载最新的 `scan-qr-code-vX.Y.zip` 并解压；或者 clone 本仓库：

   ```bash
   git clone https://github.com/bigbossx/scan-qr-code.git
   ```

2. Chrome 地址栏打开 `chrome://extensions`。
3. 打开右上角的 **开发者模式**。
4. 点 **加载已解压的扩展程序**，选择解压出来的目录（或 clone 下来的 `scan-qr-code` 目录）。
5. **刷新**已经打开的网页（安装之前打开的页面不会注入脚本）。

Edge、Arc、Brave 等 Chromium 内核浏览器同样适用（Edge 的扩展页是 `edge://extensions`）。

## 使用

| 场景 | 操作 |
|---|---|
| 普通二维码图片 | 鼠标在码上停一下 → 右键 → 点「打开：https://…」 |
| 菜单里没出现链接 | 右键 → 点「识别此处二维码」→ 在浮层里复制或打开 |
| 鼠标悬停才弹出的二维码 | 先让二维码弹出来，在**二维码上**右键 → 「识别此处二维码」 |

## 常见问题

**右键菜单里没有「打开：…」？**
悬停时间太短，识别还没完成；或者二维码不是普通图片。直接用「识别此处二维码」。

**提示「附近没有识别到二维码」？**
- 右键时二维码要完整显示在屏幕上，不能被遮挡，也不能滚出可视区域。
- 二维码太小或太模糊时可以放大页面（⌘ + / Ctrl +）后再试。
- `chrome://` 页面、Chrome 应用商店等页面禁止扩展运行，无法识别。

**修改代码后不生效？**
在 `chrome://extensions` 点本插件的刷新按钮，再刷新网页。

**想切换显示语言？**
插件跟随 Chrome 的界面语言（设置 → 语言），改完重启 Chrome 即可。要加别的语言，在 `_locales/` 下新建对应目录（如 `ja`）并复制一份 `messages.json` 翻译。

**排查报错**
- 后台：`chrome://extensions` → 本插件 → 点「Service Worker」打开控制台。
- 页面：在网页上按 F12 打开控制台。

## 权限说明

| 权限 | 用途 |
|---|---|
| `contextMenus` | 添加右键菜单项 |
| `activeTab`、`tabs` | 截取当前标签页画面、在旁边打开新标签页 |
| `clipboardWrite` | 复制识别结果 |
| `<all_urls>` | 在所有网页注入脚本、读取跨域二维码图片 |

所有识别都在本地完成，不会上传任何图片或数据。

## 项目结构

```
scan-qr-code/
├── manifest.json   # 插件配置（Manifest V3）
├── background.js   # 后台：右键菜单、图片 / 截图解码、打开链接
├── content.js      # 页面脚本：悬停预识别、记录右键位置、结果浮层
├── jsQR.js         # 二维码解码库 jsQR 1.4.0（Apache-2.0）
├── _locales/       # 多语言文案：en（默认）、zh_CN
└── icons/          # 插件图标（SVG 源文件 + 各尺寸 PNG）
```

## 发布新版本

1. 修改 `manifest.json` 里的 `version`（如 `1.1`）并提交。
2. 打同名 tag 并推送：

   ```bash
   git tag v1.1 && git push origin v1.1
   ```

GitHub Actions（`.github/workflows/release.yml`）会校验 tag 与 `version` 一致，把插件打包成 `scan-qr-code-v1.1.zip`，并创建对应的 Release。

## 致谢

- [jsQR](https://github.com/cozmo/jsQR)：纯 JavaScript 二维码解码库，Apache-2.0 协议。
