# 超级拖拽 Super Drag

一个通用油猴脚本（Tampermonkey / Violentmonkey）：按住链接、图片或选中的文字，朝四个方向拖动即可执行动作。

| 方向 | 动作 |
| --- | --- |
| ↑ 上 | 复制到剪贴板 |
| ↓ 下 | 下载链接文件 |
| ← 左 | 在前台新标签打开 |
| → 右 | 在后台新标签打开 |

映射固定，没有菜单、没有设置项：开关由 Tampermonkey 自己那行开关负责。

## 安装

安装了 Tampermonkey 后，直接打开
<https://raw.githubusercontent.com/likou123/super-drag/main/super-drag.user.js>
，Tampermonkey 会弹出安装页，点「安装」。

国内直连 `raw.githubusercontent.com` 经常被阻断，打不开就换镜像（内容相同）：

- <https://fastly.jsdelivr.net/gh/likou123/super-drag@main/super-drag.user.js>
- <https://gh-proxy.com/https://raw.githubusercontent.com/likou123/super-drag/main/super-drag.user.js>

也可以下载本仓库后，在「实用工具 → 从文件导入」里选 `super-drag.user.js`，或直接把文件拖进浏览器窗口。

**验收**：任意网页按住链接往右拖，应出现「→ 在后台新标签打开」的跟随提示条，松手后新标签打开；按 Esc 取消。

## 用法细节

- 拖动超过 16px 进入拖拽态，再拖出 22px 判定方向，跟随鼠标出现「方向箭头 + 动作名」提示条；松手执行。
- 按 **Esc** 取消；拖拽结束后的 500ms 内吞掉一次 click，避免误触发链接跳转。
- 按住 Ctrl / Cmd / Shift 时不接管（保留浏览器原生行为）；输入框、`contenteditable` 里不接管；`javascript:` 链接不接管。
- 取内容的优先级：光标下的链接 → 光标下的图片（跳过 `data:image/svg` 占位图）→ 文字选区。
- 文字没有可下载/可打开的实体，所以「下载 / 前台 / 后台」遇到纯文字时退化为搜索（Bing）。
- 打开标签优先用 `GM_openInTab`，没有则 `window.open(..., 'noopener')`；下载优先 `GM_download`，失败退到隐藏 `<a download>`。
- 提示层挂在 closed shadow root 里，样式不受页面影响；另有 1.4 秒自动消失的 toast。
- 拖到窗口外松手不会卡住：鼠标移动时一旦发现左键已松开就取消；拖拽中右键抬起也算取消；万一是残留态，下一次按下时先清掉，不会把旧动作提交出去。

## 选中文字链接

选中的内容如果是「链接」，拖拽时按链接处理，而不是当普通文字：

| 选中的是什么 | 判定 |
| --- | --- |
| 选区起点和终点都在同一个 `<a href>` 里（选的是链接文字） | 按链接处理，从链接外的空白处开始拖也有效 |
| 选中的整段文字本身就是 `https://…` / `www.…` 网址 | 按链接处理 |
| 其他文字 | 按文字处理（复制；下载/前台/后台退化为 Bing 搜索） |

这样在不可直接点击的链接文字、聊天记录里的裸网址上，也能用同一套方向手势复制 URL 或打开页面。

## 调试

`window.__nmtSuperDrag` 只读，暴露 `version` 和 `config.map`，用于在控制台确认当前生效的映射；没有任何设置入口。

## 版本记录

- **1.1.0**：删掉全部 7 个菜单项（启用/提示/四向切换/查看），方向映射固定为默认值；新增「选中链接文字 / 网址也按链接拖拽」。
- **1.0.1**：修拖拽态卡死（窗口外松手、右键抬起）。
- 1.0.0：首版。

## 兼容性

Chrome / Edge 等 Chromium 内核浏览器 + Tampermonkey；Violentmonkey 亦可，`GM_*` 缺失时会回退到 `navigator.clipboard`、`window.open`、`<a download>`。

## License

[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) — 除 Anthropic, PBC 及其关联方外，其余使用者按 MIT 条款授权。
