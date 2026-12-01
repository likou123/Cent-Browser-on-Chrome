// ==UserScript==
// @name         超级拖拽 Super Drag
// @name:zh-CN   超级拖拽
// @namespace    https://nmtools.cn/superdrag
// @version      1.1.0
// @description  按住链接（或选中的文字、链接文字、网址）朝四个方向拖动即可：上复制、下下载、左前台打开、右后台打开。无菜单，方向映射固定。
// @author       Marvis
// @match        *://*/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @grant        GM_openInTab
// @grant        GM_download
// @noframes
// ==/UserScript==

(function () {
    'use strict';

    /* ---------------- 配置（固定，无菜单/无存储） ---------------- */

    var VERSION = '1.1.0';
    var THRESHOLD = 16;          // 起拖判定（CSS px）
    var ACTION_MIN = 22;         // 判定方向所需的最小位移
    var SEARCH = 'https://www.bing.com/search?q=';

    var ACTIONS = {
        copy:     '复制到剪贴板',
        download: '下载链接文件',
        open_fg:  '在前台新标签打开',
        open_bg:  '在后台新标签打开',
        search:   '搜索',
        none:     '无动作'
    };
    var ARROW = { up: '↑', down: '↓', left: '←', right: '→' };
    var MAP = { up: 'copy', down: 'download', left: 'open_fg', right: 'open_bg' };

    /* ---------------- 小工具 ---------------- */

    function toast(text) {
        try {
            var box = document.getElementById('nmt-sd-toast');
            if (!box) {
                box = document.createElement('div');
                box.id = 'nmt-sd-toast';
                box.style.cssText = [
                    'position:fixed', 'right:18px', 'bottom:18px', 'z-index:2147483647',
                    'padding:8px 14px', 'border-radius:8px', 'pointer-events:none',
                    'background:rgba(24,26,32,.92)', 'color:#fff', 'font:500 13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif',
                    'box-shadow:0 6px 24px rgba(0,0,0,.28)', 'opacity:0', 'transform:translateY(6px)',
                    'transition:opacity .16s ease,transform .16s ease'
                ].join(';');
                document.documentElement.appendChild(box);
            }
            box.textContent = text;
            box.style.opacity = '1';
            box.style.transform = 'translateY(0)';
            clearTimeout(box._t);
            box._t = setTimeout(function () {
                box.style.opacity = '0';
                box.style.transform = 'translateY(6px)';
            }, 1400);
        } catch (e) {}
    }

    function elementOf(node) {
        if (!node) return null;
        if (node.nodeType === 1) return node;
        return node.parentElement || null;
    }

    function isEditable(el) {
        if (!el || el.nodeType !== 1) return false;
        var tag = el.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return true;
        if (el.isContentEditable) return true;
        try { if (el.closest('[contenteditable="true"],[contenteditable=""]')) return true; } catch (e) {}
        return false;
    }

    function copyText(text) {
        try {
            if (typeof GM_setClipboard === 'function') { GM_setClipboard(text, 'text'); return true; }
        } catch (e) {}
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text)['catch'](function () { legacyCopy(text); });
                return true;
            }
        } catch (e) {}
        return legacyCopy(text);
    }
    function legacyCopy(text) {
        try {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
            document.documentElement.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, text.length);
            var ok = document.execCommand('copy');
            ta.remove();
            return ok;
        } catch (e) { return false; }
    }

    function openTab(url, background) {
        if (!url) return;
        try {
            if (typeof GM_openInTab === 'function') {
                GM_openInTab(url, { active: !background, insert: true, setParent: true });
                return;
            }
        } catch (e) {}
        try {
            var w = window.open(url, '_blank', 'noopener');
            if (background && w) { try { w.blur(); window.focus(); } catch (e2) {} }
        } catch (e) {}
    }

    function fileNameFor(url) {
        try {
            var u = new URL(url, location.href);
            var name = decodeURIComponent((u.pathname.split('/').pop() || '').trim());
            if (!name || name === '/') name = 'download';
            if (!/\.[a-z0-9]{1,8}$/i.test(name)) name += '.bin';
            return name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 120);
        } catch (e) { return 'download'; }
    }

    function saveFile(url) {
        var name = fileNameFor(url);
        try {
            if (typeof GM_download === 'function') {
                GM_download({
                    url: url,
                    name: name,
                    saveAs: false,
                    onerror: function () { anchorDownload(url, name); }
                });
                toast('开始下载：' + name);
                return;
            }
        } catch (e) {}
        anchorDownload(url, name);
        toast('开始下载：' + name);
    }
    function anchorDownload(url, name) {
        try {
            var a = document.createElement('a');
            a.href = url;
            a.download = name || '';
            a.rel = 'noreferrer noopener';
            a.style.display = 'none';
            document.documentElement.appendChild(a);
            a.click();
            setTimeout(function () { a.remove(); }, 0);
        } catch (e) {
            try { window.open(url, '_blank'); } catch (e2) {}
        }
    }

    function searchUrl(text) {
        return SEARCH + encodeURIComponent(String(text).slice(0, 200));
    }

    /* ---------------- 选中文字 / 链接识别 ---------------- */

    // 选中的整段文字就是一个网址（http/https 或 www. 开头）时，按链接对待
    function isUrlText(text) {
        return text.length <= 2048 && /^(?:https?:\/\/|www\.)[^\s]+$/i.test(text);
    }
    function asUrl(text) {
        return /^www\./i.test(text) ? 'https://' + text : text;
    }
    function usableLink(a) {
        return !!(a && a.href && !/^javascript:/i.test(a.href));
    }

    // 选区起点与终点落在同一个 <a href> 里 —— 选中链接文字后从任意位置起拖，都按链接处理
    function anchorOfSelection(sel) {
        try {
            if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
            var range = sel.getRangeAt(0);
            var startEl = elementOf(range.startContainer);
            var endEl = elementOf(range.endContainer);
            var a1 = startEl && startEl.closest ? startEl.closest('a[href]') : null;
            var a2 = endEl && endEl.closest ? endEl.closest('a[href]') : null;
            if (a1 && a1 === a2 && usableLink(a1)) return a1;
        } catch (e) {}
        return null;
    }

    /* ---------------- 提示层 ---------------- */

    var hintHost = null, hintWrap = null, hintArrow = null, hintLabel = null;
    function buildHint() {
        hintHost = document.createElement('div');
        hintHost.id = 'nmt-sd-hint';
        hintHost.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;display:none';
        var root = hintHost.attachShadow ? hintHost.attachShadow({ mode: 'closed' }) : hintHost;
        hintWrap = document.createElement('div');
        hintWrap.style.cssText = [
            'display:flex', 'align-items:center', 'gap:7px',
            'padding:7px 12px', 'border-radius:9px',
            'background:rgba(24,26,32,.94)', 'color:#fff',
            'font:600 13px/1 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif',
            'box-shadow:0 8px 28px rgba(0,0,0,.32)', 'white-space:nowrap',
            'letter-spacing:.2px'
        ].join(';');
        hintArrow = document.createElement('span');
        hintArrow.style.cssText = 'font:700 17px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#7fb2ff';
        hintLabel = document.createElement('span');
        hintWrap.appendChild(hintArrow);
        hintWrap.appendChild(hintLabel);
        root.appendChild(hintWrap);
        document.documentElement.appendChild(hintHost);
    }
    function showHint(dir, label, x, y) {
        if (!hintHost) buildHint();
        hintArrow.textContent = ARROW[dir] || '';
        hintLabel.textContent = label;
        var w = hintWrap.offsetWidth, h = hintWrap.offsetHeight;
        var left = Math.min(Math.max(8, x + 18), window.innerWidth - w - 8);
        var top = Math.min(Math.max(8, y + 18), window.innerHeight - h - 8);
        hintHost.style.transform = 'translate(' + left + 'px,' + top + 'px)';
        hintHost.style.display = 'block';
    }
    function hideHint() {
        if (hintHost) hintHost.style.display = 'none';
    }

    /* ---------------- 拖拽状态机 ---------------- */

    var drag = null;
    var suppressUntil = 0;

    function payloadOf(e) {
        var t = elementOf(e.target);
        if (!t) return null;

        var link = null;
        try { link = t.closest('a[href]'); } catch (e1) {}
        if (usableLink(link)) {
            return { kind: 'link', text: link.href, el: link };
        }

        var img = null;
        try { img = t.closest('img[src]'); } catch (e2) {}
        if (img && img.src && !/^data:image\/svg/i.test(img.src)) {
            return { kind: 'image', text: img.src, el: img };
        }

        var sel = window.getSelection && window.getSelection();
        if (sel && !sel.isCollapsed) {
            var text = String(sel).trim();
            if (text) {
                var selLink = anchorOfSelection(sel);
                if (selLink) return { kind: 'link', text: selLink.href, el: selLink };
                if (isUrlText(text)) return { kind: 'link', text: asUrl(text), el: null };
                return { kind: 'text', text: text, el: null };
            }
        }
        return null;
    }

    function onMouseDown(e) {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
        // 残留的拖拽态（例如在窗口外松手）先取消，避免下一次点击提交旧动作
        if (drag) endDrag(false);
        if (isEditable(e.target)) return;
        var p = payloadOf(e);
        if (!p) return;

        drag = {
            x0: e.clientX, y0: e.clientY,
            payload: p,
            dragging: false,
            dir: null,
            draggableSaved: null
        };
        if (p.kind === 'link' || p.kind === 'image') {
            try {
                drag.draggableSaved = p.el.getAttribute('draggable');
                p.el.setAttribute('draggable', 'false');
            } catch (e3) {}
        }
    }

    function onMouseMove(e) {
        if (!drag) return;
        // 在窗口外松手时 mouseup 收不到：靠 buttons=0 判定按键已放开，避免拖拽态卡死
        if (e.buttons === 0) { endDrag(false); return; }
        var dx = e.clientX - drag.x0;
        var dy = e.clientY - drag.y0;
        var dist = Math.sqrt(dx * dx + dy * dy);

        if (!drag.dragging) {
            if (dist < THRESHOLD) return;
            drag.dragging = true;
            try { document.documentElement.style.cursor = 'grabbing'; } catch (e1) {}
        }

        try { e.preventDefault(); } catch (e2) {}

        if (dist < ACTION_MIN) {
            hideHint();
            drag.dir = null;
            return;
        }
        var dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        drag.dir = dir;
        showHint(dir, ACTIONS[MAP[dir]] || ACTIONS.none, e.clientX, e.clientY);
    }

    function endDrag(commit) {
        if (!drag) return;
        var d = drag;
        drag = null;
        hideHint();
        try { document.documentElement.style.cursor = ''; } catch (e) {}
        if (d.payload.el && d.draggableSaved !== null) {
            try { d.payload.el.setAttribute('draggable', d.draggableSaved); } catch (e1) {}
        }
        if (!d.dragging) return;
        suppressUntil = Date.now() + 500;
        if (commit && d.dir) runAction(MAP[d.dir], d.payload, d.dir);
    }

    function onMouseUp(e) {
        if (!drag) return;
        // 只有左键抬起才提交；右键等其它按键抬起视为取消
        if (e.button !== 0) { endDrag(false); return; }
        endDrag(true);
    }

    function onKeyDown(e) {
        if (e.key === 'Escape' && drag) endDrag(false);
    }

    function onDragStart(e) {
        if (drag) { try { e.preventDefault(); } catch (e1) {} }
    }

    function onClick(e) {
        if (Date.now() < suppressUntil) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }

    function runAction(name, payload, dir) {
        if (!name || name === 'none') return;
        var kind = payload.kind;
        var text = payload.text;

        if (name === 'copy') {
            var ok = copyText(text);
            toast(ok ? (kind === 'text' ? '已复制选中文字' : '已复制链接') : '复制失败');
            return;
        }
        if (name === 'search') {
            openTab(searchUrl(text), dir === 'right');
            toast(dir === 'right' ? '后台标签中搜索' : '前台标签中搜索');
            return;
        }
        if (name === 'download') {
            if (kind === 'text') { openTab(searchUrl(text), false); return; }
            saveFile(text);
            return;
        }
        if (name === 'open_fg') {
            if (kind === 'text') { openTab(searchUrl(text), false); return; }
            openTab(text, false);
            return;
        }
        if (name === 'open_bg') {
            if (kind === 'text') { openTab(searchUrl(text), true); return; }
            openTab(text, true);
            return;
        }
    }

    /* ---------------- 启动 ---------------- */

    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mouseup', onMouseUp, true);
    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', function () { if (drag) endDrag(false); });

    // 只读调试信息：便于在控制台确认版本，不提供任何设置入口
    try {
        Object.defineProperty(window, '__nmtSuperDrag', {
            value: {
                version: VERSION,
                get config() { return { map: Object.assign({}, MAP) }; }
            },
            enumerable: false
        });
    } catch (e) {}
})();
