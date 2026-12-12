window.__ModuleLoader__.load({
  id: 'dsh-unearthed-favorites',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    let pluginCtx = null

    const API = '/unearthed-favorites'
    const WORKBENCH_NAME = '收藏出土'
    const FILTERS = [
      { id: 'all', label: '全部' },
      { id: 'pending', label: '待整理' },
      { id: 'ready', label: '已整理' },
      { id: 'failed', label: '失败' },
      { id: 'archived', label: '已移出' },
    ]
    const STAGE_LABEL = {
      discovered: '待整理',
      fetching: '读取逐字稿',
      summarizing: '生成纪要',
      delivering: '写入飞书文档',
      ready: '已整理',
      failed: '处理失败',
      skipped: '已跳过',
    }

    const isPending = (status) =>
      status === 'discovered' || status === 'fetching' || status === 'summarizing' || status === 'delivering'

    // ---------------------------------------------------------------- styles

    const CSS = `
.lm-douyin-panel {
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: auto;
  padding: 18px;
  border: 1px solid var(--lm-border);
  border-radius: var(--lm-card-radius);
  background: var(--lm-surface);
  box-shadow: var(--lm-card-shadow);
}
.lm-workbench-nav {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--lm-border-soft);
  border-radius: 10px;
  background: var(--lm-hover);
  flex: none;
  align-self: flex-start;
}
.lm-head .lm-workbench-nav { align-self: center; }
.lm-workbench-nav .lm-btn[aria-pressed="true"] {
  background: var(--lm-surface);
  color: var(--lm-text);
  font-weight: 600;
  box-shadow: var(--lm-shadow);
}
.lm-douyin-tools {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}
.lm-douyin-settings { margin-bottom: 14px; }
.lm-douyin-settings summary { cursor: pointer; width: fit-content; }
.lm-douyin-settings summary::-webkit-details-marker { display: none; }
.lm-douyin-settings[open] summary svg { transform: rotate(90deg); }
.lm-douyin-settings-content {
  display: grid;
  gap: 12px;
  padding: 12px;
  margin-top: 8px;
  border: 1px solid var(--lm-border);
  border-radius: 10px;
}
.lm-douyin-settings-content .lm-douyin-actions,
.lm-douyin-settings-content .lm-douyin-form { margin-bottom: 0; }
.lm-douyin-select {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--lm-hover);
}
.lm-douyin-select .lm-btn-primary:disabled {
  background: var(--lm-surface);
  color: var(--lm-text-2);
  border-color: var(--lm-border);
}
.lm-douyin-actions, .lm-douyin-row, .lm-douyin-form {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.lm-douyin-actions { margin-bottom: 14px; }
.lm-schedule-form, .lm-schedule-field { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.lm-schedule-field { font-size: 12px; }
.lm-schedule-field input, .lm-schedule-field select {
  color: var(--lm-text);
  background: var(--lm-bg);
  border: 1px solid var(--lm-border);
  border-radius: 7px;
  padding: 5px 8px;
  font: inherit;
}
.lm-schedule-field input[type="number"] { width: 88px; }
.lm-sync-settings { position: relative; flex: none; }
.lm-sync-settings summary { cursor: pointer; list-style: none; }
.lm-sync-settings summary::-webkit-details-marker { display: none; }
.lm-sync-settings-panel {
  position: absolute; z-index: 4; top: calc(100% + 6px); right: 0;
  width: max-content; max-width: min(280px, 85vw); padding: 12px;
  border: 1px solid var(--lm-border); border-radius: 10px;
  background: var(--lm-surface); box-shadow: 0 6px 18px rgb(0 0 0 / 15%);
}
.lm-index-migration { display: grid; gap: 8px; margin-top: 10px; }
.lm-index-migration p { margin: 0; font-size: 12px; overflow-wrap: anywhere; }
.lm-index-notice { display: grid; gap: 4px; color: var(--lm-ok-ink); }
.lm-index-notice a { width: fit-content; }
.lm-index-picker { position: relative; }
.lm-index-picker-menu {
  position: absolute; top: calc(100% + 6px); right: 0; z-index: 30;
  display: grid; gap: 4px; min-width: 190px; padding: 6px;
  border: 1px solid var(--lm-border); border-radius: 8px;
  background: var(--lm-surface); box-shadow: var(--lm-shadow-pop);
}
.lm-index-picker-menu a {
  display: flex; align-items: center; gap: 8px; padding: 7px 9px;
  border-radius: 5px; text-decoration: none;
}
.lm-index-picker-menu a:hover { background: var(--lm-hover); }
.lm-index-picker-menu [role="status"], .lm-index-picker-menu [role="alert"] { padding: 6px 8px; font-size: 12px; }
.lm-index-backends { display: flex; flex-wrap: wrap; gap: 12px; margin: 0; padding: 8px; border: 1px solid var(--lm-border); border-radius: 6px; }
.lm-index-backends legend { padding: 0 4px; font-size: 12px; }
.lm-index-backends label { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
.lm-model-settings-dialog {
  width: min(400px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  margin: auto;
  padding: 20px;
  overflow: auto;
  color: var(--lm-text);
  background: var(--lm-surface);
  border: 1px solid var(--lm-border);
  border-radius: 14px;
  box-shadow: var(--lm-shadow-pop);
}
.lm-model-settings-dialog::backdrop { background: rgba(15, 17, 21, .24); }
.lm-model-settings-dialog h2 { margin: 0 0 14px; font-size: 16px; line-height: 22px; }
.lm-model-settings-panel { display: grid; gap: 12px; }
.lm-model-settings-panel .lm-schedule-field { display: grid; gap: 4px; }
.lm-model-settings-panel select { width: 100%; min-width: 0; min-height: 34px; }
.lm-model-settings-panel p { margin: 0; overflow-wrap: anywhere; font-size: 12px; }
.lm-model-settings-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.lm-douyin-form { margin-bottom: 10px; }
.lm-douyin-form input {
  flex: 1 1 220px;
  background: var(--lm-bg);
  border: 1px solid var(--lm-border);
  border-radius: 8px;
  padding: 8px 10px;
  color: inherit;
  font: inherit;
}
.lm-douyin-row {
  padding: 12px 0;
  border-top: 1px solid var(--lm-border);
}
.lm-douyin-row-text { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
.lm-douyin-row-text > a { font-weight: 550; }
.lm-douyin-row .lm-pill { margin-top: 5px; }
.lm-douyin-status { color: var(--lm-text-2); font-size: 12px; margin: 4px 0; }
.lm-douyin-message { margin: 10px 0; }
.lm-douyin-account { margin: 6px 0 12px; }
.lm-douyin-login-qr {
  display: block;
  width: min(216px, 100%);
  aspect-ratio: 1;
  object-fit: contain;
  margin: 0 auto;
  padding: 8px;
  background: #fff;
  border-radius: 8px;
}
.lm-douyin-login-command {
  box-sizing: border-box;
  width: 100%;
  border: 1px solid var(--lm-border);
  border-radius: 8px;
  padding: 8px 10px;
  background: var(--lm-bg);
  color: inherit;
  font-family: monospace;
}

.lm-root {
  --lm-bg: var(--dsw-alias-bg-base, #ffffff);
  --lm-surface: var(--dsw-alias-bg-layer-2, #ffffff);
  --lm-border: var(--dsw-alias-border-l2, rgba(0, 0, 0, .1));
  --lm-border-soft: var(--dsw-alias-border-l1, rgba(0, 0, 0, .04));
  --lm-text: var(--dsw-alias-label-primary, #0f1115);
  --lm-text-2: var(--dsw-alias-label-secondary, #61666b);
  --lm-text-3: var(--dsw-alias-label-tertiary, #81858c);
  --lm-caption: var(--dsw-alias-label-caption, #adb2b8);
  --lm-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, .06));
  --lm-active: var(--dsw-alias-interactive-bg-active, rgba(38, 49, 72, .1));
  --lm-brand: var(--dsw-alias-brand-primary, #0f1115);
  --lm-on-brand: var(--dsw-alias-bg-base, #ffffff);
  --lm-link: var(--dsw-alias-link, #4176e6);
  --lm-ok: var(--dsw-alias-state-success-primary, #22c55e);
  --lm-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --lm-err: var(--dsw-alias-state-error-primary, #ec1313);
  --lm-ok-ink: color-mix(in srgb, var(--lm-ok) 55%, var(--lm-text));
  --lm-warn-ink: color-mix(in srgb, var(--lm-warn) 55%, var(--lm-text));
  --lm-err-ink: color-mix(in srgb, var(--lm-err) 84%, var(--lm-text));
  --lm-shadow: var(--dsw-shadow-lv1, 0 1px 2px rgba(0, 0, 0, .05));
  --lm-shadow-pop: var(--dsw-elevation-prominent, 0 8px 28px rgba(0, 0, 0, .12));
  --lm-mono: var(--dsw-font-mono, ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace);
  /* 画布与卡片 */
  --lm-card-radius: 14px;
  --lm-workspace-gap: 22px;
  --lm-canvas-dot: color-mix(in srgb, var(--lm-text) 14%, transparent);
  --lm-card-shadow:
    0 1px 2px rgba(15, 23, 42, .05),
    0 12px 26px -14px rgba(15, 23, 42, .18),
    0 30px 60px -30px rgba(15, 23, 42, .22),
    inset 0 1px 0 rgba(255, 255, 255, .38);
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background-color: var(--lm-bg);
  background-image: radial-gradient(circle, var(--lm-canvas-dot) 1px, transparent 1.15px);
  background-size: 22px 22px;
  background-position: 11px 11px;
  color: var(--lm-text);
  font-family: var(--dsw-font-family, inherit);
  font-size: 13px;
  line-height: 20px;
  letter-spacing: 0;
  container-type: inline-size;
}
.lm-root *, .lm-root *::before, .lm-root *::after { box-sizing: border-box; }
.lm-root button { font: inherit; }
.lm-root a { color: var(--lm-link); }
.lm-root a.lm-btn { text-decoration: none; }
.lm-root :focus-visible { outline: 2px solid color-mix(in srgb, var(--lm-link) 70%, transparent); outline-offset: 2px; }

/* ---------------------------------------------------------------- header */
.lm-head {
  flex: none;
  position: relative;
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 62px;
  padding: 10px 20px 8px;
  background: transparent;
  z-index: 2;
}
.lm-brand { display: flex; align-items: center; gap: 9px; min-width: 0; flex: none; }
.lm-brand-mark {
  width: 34px; height: 34px; flex: none;
  display: grid; place-items: center;
  color: var(--lm-text);
}
.lm-brand-mark svg { display: block; max-width: 100%; height: auto; }
.lm-brand-text { display: flex; align-items: baseline; gap: 7px; min-width: 0; }
.lm-brand-title {
  font-size: 15px; line-height: 22px; font-weight: 600;
  letter-spacing: -.012em; white-space: nowrap;
}
.lm-head-spacer { flex: 1; min-width: 4px; }

/* 一句话检索：静息 248px，聚焦（或已输入超过 12 字）时加宽到 420px。
   它在 .lm-head 这个 flex 行里、左边是 flex:1 的 spacer——加宽时 spacer 自动
   收缩，右边的「索引 / 同步」纹丝不动，视觉上就是往左长，不需要绝对定位。 */
.lm-search {
  position: relative;
  z-index: 20;
  display: flex;
  align-items: center;
  width: 248px;
  height: 32px;
  flex: none;
  border-radius: 9px;
  background: var(--lm-surface);
  border: 1px solid var(--lm-border);
  box-shadow: var(--lm-shadow);
  transition:
    width .18s cubic-bezier(.2, .8, .2, 1),
    background .15s ease, border-color .15s ease, box-shadow .15s ease;
}
.lm-search.is-wide { width: 420px; }
.lm-search-count {
  flex: none; margin-right: 6px;
  color: var(--lm-text-3); font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.lm-search:focus-within {
  border-color: color-mix(in srgb, var(--lm-link) 45%, var(--lm-border));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--lm-link) 10%, transparent), var(--lm-shadow);
}
.lm-search-icon { color: var(--lm-text-3); margin: 0 6px 0 10px; flex: none; display: inline-flex; }
.lm-search input {
  flex: 1; min-width: 0; height: 100%;
  border: 0; outline: 0; background: transparent;
  color: var(--lm-text); font: inherit; font-size: 12.5px;
  padding: 0;
}
.lm-search input::placeholder { color: var(--lm-text-2); }
.lm-search input:focus, .lm-search input:focus-visible { outline: none; box-shadow: none; }
.lm-search input::-webkit-search-cancel-button,
.lm-search input::-webkit-search-decoration { -webkit-appearance: none; appearance: none; }
.lm-search-clear {
  display: inline-flex; align-items: center; justify-content: center;
  width: 20px; height: 20px; margin-right: 4px; padding: 0;
  border: 0; border-radius: 5px; background: transparent;
  color: var(--lm-text-3); cursor: pointer; flex: none;
}
.lm-search-clear:hover { background: var(--lm-hover); color: var(--lm-text-2); }
.lm-kbd {
  margin-right: 8px; flex: none;
  height: 17px; padding: 0 5px;
  display: inline-flex; align-items: center;
  border: .5px solid var(--lm-border); border-radius: 4px;
  color: var(--lm-text-2); font-size: 10px; line-height: 1;
  font-family: var(--lm-mono);
}
.lm-search:focus-within .lm-kbd { display: none; }

/* 检索结果：贴着输入框右边缘展开，宽度不够时向左延伸 */
.lm-drops {
  position: absolute;
  top: 38px;
  right: 0;
  width: 100%;
  min-width: 320px;
  padding: 6px;
  background: var(--lm-surface);
  border: 1px solid var(--lm-border);
  border-radius: 11px;
  box-shadow:
    0 1px 2px rgba(15, 23, 42, .06),
    0 10px 28px -8px rgba(15, 23, 42, .18);
  z-index: 40;
  animation: lm-drop .14s ease;
}
@keyframes lm-drop {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: none; }
}
.lm-drop-head {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px; padding: 5px 8px 7px;
  color: var(--lm-text-3); font-size: 11px;
}
.lm-hit {
  display: flex; gap: 9px; align-items: flex-start;
  padding: 8px; border-radius: 7px; cursor: pointer;
}
.lm-hit:hover, .lm-hit:focus-visible { background: var(--lm-hover); }
.lm-hit-rank {
  flex: none; width: 18px; height: 18px; margin-top: 1px;
  display: grid; place-items: center;
  border-radius: 5px;
  background: color-mix(in srgb, var(--lm-link) 12%, transparent);
  color: var(--lm-link);
  font-size: 10.5px; font-weight: 600;
}
.lm-hit-main { min-width: 0; flex: 1; }
.lm-hit-title {
  font-size: 12.5px; line-height: 18px; font-weight: 540;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lm-hit-why {
  margin-top: 2px;
  font-size: 11.5px; line-height: 16px;
  color: var(--lm-text-2);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.lm-hit-meta {
  margin-top: 3px;
  font-size: 10.5px; color: var(--lm-text-3);
  font-variant-numeric: tabular-nums;
}
.lm-drop-empty {
  padding: 13px 10px;
  font-size: 12px; line-height: 1.65;
  color: var(--lm-text-2);
}
.lm-drop-empty b { color: var(--lm-text); font-weight: 560; }
.lm-drop-empty .lm-drop-hint { display: block; margin-top: 4px; }
.lm-skel-wrap { display: grid; gap: 8px; padding: 10px 9px; }
.lm-skel {
  height: 10px; border-radius: 4px;
  background: var(--lm-hover);
  animation: lm-pulse 1.2s ease-in-out infinite;
}
@keyframes lm-pulse { 0%, 100% { opacity: .5; } 50% { opacity: 1; } }

.lm-btn {
  display: inline-flex; align-items: center; justify-content: center;
  gap: 5px; height: 30px; padding: 0 9px;
  border: .5px solid transparent; border-radius: 8px;
  background: transparent; color: var(--lm-text-2);
  font-size: 12.5px; line-height: 1; white-space: nowrap;
  cursor: pointer; transition: background .12s ease, color .12s ease, border-color .12s ease;
}
@media (hover: hover) {
  .lm-btn:hover { background: var(--lm-hover); color: var(--lm-text); }
  .lm-btn[aria-expanded="true"]:hover { background: var(--lm-hover); }
}
.lm-btn:active { background: var(--lm-active); }
.lm-btn:disabled { opacity: .5; cursor: default; background: transparent; }
.lm-btn svg { flex: none; }
.lm-btn-quiet { color: var(--lm-text-2); }
.lm-btn-link { color: var(--lm-link); }
@media (hover: hover) {
  .lm-btn-link:hover {
    color: var(--lm-link);
    background: color-mix(in srgb, var(--lm-link) 9%, transparent);
  }
}
.lm-btn-primary {
  height: 30px; padding: 0 12px;
  background: var(--lm-brand); color: var(--lm-on-brand);
  border-color: transparent; font-weight: 500;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .18);
}
@media (hover: hover) {
  .lm-btn-primary:hover {
    background: color-mix(in srgb, var(--lm-brand) 88%, var(--lm-bg));
    color: var(--lm-on-brand);
  }
}
.lm-btn-primary:active { background: color-mix(in srgb, var(--lm-brand) 94%, var(--lm-text)); }
.lm-btn-primary:disabled { opacity: .55; background: var(--lm-brand); }
.lm-btn-icon, .lm-icon-btn { width: 30px; padding: 0; }
.lm-btn-icon .lm-btn-label, .lm-icon-btn .lm-btn-label { display: none; }
.lm-btn-outline { border-color: var(--lm-border); background: var(--lm-surface); }
@media (hover: hover) {
  .lm-btn-outline:hover { background: var(--lm-hover); border-color: var(--lm-border); }
}
.lm-spin { animation: lm-spin .9s linear infinite; }

/* 同步按钮：一个控件同时承担「动作 + 上次同步结果」 */
.lm-sync { gap: 6px; padding: 0 8px; color: var(--lm-text-2); }
.lm-sync-state { max-width: 168px; min-width: 54px; overflow: hidden; text-overflow: ellipsis; }
.lm-sync-state[data-tone="err"] { color: var(--lm-err-ink); }
.lm-sync-state[data-tone="warn"] { color: var(--lm-warn-ink); }
.lm-sync-failed, .lm-sync-failed .lm-btn-label { color: var(--lm-err-ink); }
.lm-tool-meta {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 11.5px; line-height: 18px; color: var(--lm-text-3);
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.lm-auth-warn {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 12px; line-height: 18px; color: var(--lm-err-ink);
  white-space: nowrap;
}

/* ---------------------------------------------------------------- banner */
.lm-banner {
  flex: none;
  width: calc(100% - 40px);
  max-width: 1200px;
  margin: 0 auto 12px;
  display: flex; align-items: flex-start; gap: 8px;
  padding: 10px 14px;
  border: 1px solid color-mix(in srgb, var(--lm-err) 20%, var(--lm-border));
  border-radius: 10px;
  font-size: 12px; line-height: 18px;
  background: color-mix(in srgb, var(--lm-err) 5%, var(--lm-surface));
  color: var(--lm-err-ink);
  box-shadow: var(--lm-shadow);
}
.lm-banner[data-tone="warn"] {
  border-color: color-mix(in srgb, var(--lm-warn) 24%, var(--lm-border));
  background: color-mix(in srgb, var(--lm-warn) 7%, var(--lm-surface));
  color: var(--lm-warn-ink);
}
.lm-banner-icon { flex: none; margin-top: 1px; display: inline-flex; }
.lm-banner-body { flex: 1; min-width: 0; }
.lm-banner-title { font-weight: 500; }
.lm-banner-text { color: var(--lm-text-2); margin-top: 1px; word-break: break-word; }
.lm-banner-actions { display: inline-flex; align-items: center; gap: 2px; flex: none; }
.lm-banner .lm-btn { height: 24px; padding: 0 7px; color: inherit; }

/* ---------------------------------------------------------------- workspace + cards */
.lm-body {
  flex: 1;
  min-height: 0;
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 0 20px 20px;
  display: flex;
  align-items: stretch;
  gap: var(--lm-workspace-gap);
}
.lm-list-pane,
.lm-detail {
  min-width: 0;
  min-height: 0;
  background: var(--lm-surface);
  border: 1px solid var(--lm-border);
  border-radius: var(--lm-card-radius);
  box-shadow: var(--lm-card-shadow);
  overflow: hidden;
}
.lm-list-pane {
  flex: 0 0 clamp(240px, 30%, 312px);
  display: flex;
  flex-direction: column;
}
.lm-detail {
  flex: 1;
  display: flex;
  flex-direction: column;
}

/* ---------------------------------------------------------------- list head / tabs */
.lm-list-head {
  flex: none;
  padding: 12px 12px 8px;
}
.lm-tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--lm-text) 6%, transparent);
  min-width: 0;
}
.lm-tab {
  flex: 1 0 auto;
  height: 26px;
  padding: 0 2px;
  display: inline-flex; align-items: center; justify-content: center;
  gap: 4px;
  border: 0; border-radius: 7px;
  background: transparent; color: var(--lm-text-2);
  font-size: 11.5px; line-height: 1; white-space: nowrap;
  cursor: pointer;
  transition: background .12s ease, color .12s ease, box-shadow .12s ease;
}
@media (hover: hover) {
  .lm-tab:hover { color: var(--lm-text); }
}
.lm-tab[aria-selected="true"] {
  background: var(--lm-surface);
  color: var(--lm-text); font-weight: 600;
  box-shadow:
    0 1px 2px rgba(15, 23, 42, .12),
    inset 0 0 0 .5px color-mix(in srgb, var(--lm-text) 8%, transparent);
}
.lm-tab-count {
  min-width: 0; height: auto; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 0; background: transparent;
  color: var(--lm-text-2);
  font-size: 10.5px; line-height: 1; font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.lm-tab[aria-selected="true"] .lm-tab-count {
  background: transparent; color: var(--lm-text-2);
}

/* ---------------------------------------------------------------- list */
.lm-list-scroll .lm-center { min-height: 100%; }
.lm-list-scroll {
  flex: 1; min-height: 0; overflow-y: auto;
  padding: 2px 8px 12px;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-scrollbar-bg-l1, rgba(0,0,0,.16)) transparent;
}
.lm-list-scroll::-webkit-scrollbar,
.lm-detail-scroll::-webkit-scrollbar,
.lm-transcript-body::-webkit-scrollbar { width: 10px; height: 10px; }
.lm-list-scroll::-webkit-scrollbar-thumb,
.lm-detail-scroll::-webkit-scrollbar-thumb,
.lm-transcript-body::-webkit-scrollbar-thumb {
  background: var(--dsw-alias-scrollbar-bg-l1, rgba(0,0,0,.16));
  border: 3px solid transparent; border-radius: 6px; background-clip: content-box;
}
.lm-list-scroll::-webkit-scrollbar-thumb:hover,
.lm-detail-scroll::-webkit-scrollbar-thumb:hover {
  background: var(--dsw-alias-scrollbar-hover-l1, rgba(0,0,0,.28));
  border: 3px solid transparent; border-radius: 6px; background-clip: content-box;
}

.lm-row {
  position: relative;
  display: grid;
  grid-template-columns: 15px minmax(0, 1fr);
  column-gap: 8px;
  width: 100%;
  margin: 0 0 1px;
  padding: 8px 10px 9px;
  border: .5px solid transparent;
  border-radius: 9px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background .12s ease, box-shadow .12s ease, border-color .12s ease;
  -webkit-tap-highlight-color: transparent;
}
@media (hover: hover) {
  .lm-row:hover { background: color-mix(in srgb, var(--lm-text) 3.5%, transparent); }
}
.lm-row:active { background: color-mix(in srgb, var(--lm-text) 5%, transparent); }
.lm-row[aria-current="true"] {
  background: color-mix(in srgb, var(--lm-text) 6%, transparent);
  border-color: color-mix(in srgb, var(--lm-text) 5%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--lm-text) 3%, transparent);
}
.lm-row-flag {
  grid-column: 1;
  grid-row: 1;
  width: 15px; height: 15px;
  margin-top: 2px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--lm-text-3);
}
.lm-row-flag svg { width: 15px; height: 15px; }
.lm-row-flag[data-tone="ok"] { color: var(--lm-ok-ink); }
.lm-row-flag[data-tone="warn"] { color: var(--lm-warn-ink); }
.lm-row-flag[data-tone="err"] { color: var(--lm-err-ink); }
.lm-row-flag[data-tone="muted"] { color: var(--lm-text-3); }
.lm-row-main {
  grid-column: 2;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.lm-row-title {
  min-width: 0;
  font-size: 13.5px; line-height: 19px; font-weight: 500;
  color: var(--lm-text); letter-spacing: -.005em;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lm-row[aria-current="true"] .lm-row-title { font-weight: 600; }
.lm-row-time {
  min-width: 0;
  font-size: 11.5px; line-height: 16px;
  color: var(--lm-text-2); font-variant-numeric: tabular-nums;
  letter-spacing: -.01em; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
}
.lm-ghead {
  position: sticky; top: 0; z-index: 2;
  display: flex; align-items: center; gap: 7px;
  height: 28px; padding: 0 10px; margin-bottom: 1px;
  font-size: 11px; font-weight: 500; letter-spacing: .01em;
  color: var(--lm-text-2);
  background: var(--lm-surface);
}
.lm-list-foot {
  flex: none; padding: 8px 14px;
  border-top: .5px solid var(--lm-border-soft);
  display: flex; align-items: center; gap: 6px;
  font-size: 11.5px; line-height: 16px; color: var(--lm-text-2);
  background: var(--lm-surface);
}

/* ---------------------------------------------------------------- skeletons */
.lm-sk-row { padding: 9px 10px; margin-bottom: 1px; }
.lm-sk-line {
  height: 9px; border-radius: 5px; overflow: hidden; position: relative;
  background: var(--dsw-alias-bg-skeleton, rgba(0, 0, 0, .05));
}
.lm-sk-line + .lm-sk-line { margin-top: 8px; }
.lm-sk-line::after {
  content: ''; position: absolute; inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--lm-text) 6%, transparent), transparent);
  animation: lm-shimmer 1.5s ease-in-out infinite;
}
.lm-sk-block { height: 12px; margin-top: 12px; }
.lm-sk-block:nth-child(3n) { width: 82%; }
.lm-sk-block:nth-child(4n) { width: 64%; }

/* ---------------------------------------------------------------- empty */
.lm-center { flex: 1; min-height: 0; display: grid; place-items: center; padding: 28px; }
.lm-list-pane .lm-center { padding: 24px 16px; }
.lm-list-pane .lm-empty-steps { flex-wrap: wrap; white-space: normal; row-gap: 5px; }
.lm-empty { max-width: 340px; text-align: center; }
.lm-empty-mark {
  width: 44px; height: 44px; margin: 0 auto 13px;
  display: grid; place-items: center;
  border-radius: 13px;
  background: color-mix(in srgb, var(--lm-text) 5%, transparent);
  color: var(--lm-text-2);
}
.lm-empty-title { font-size: 15.5px; line-height: 23px; font-weight: 600; letter-spacing: -.012em; }
.lm-empty-desc { margin-top: 5px; font-size: 13px; line-height: 20px; color: var(--lm-text-2); }
.lm-empty-actions { margin-top: 16px; display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
.lm-empty-steps {
  margin: 18px auto 0; padding-top: 14px;
  border-top: .5px solid var(--lm-border-soft);
  display: flex; align-items: center; justify-content: center; gap: 7px;
  font-size: 11px; color: var(--lm-text-2); white-space: nowrap;
}
.lm-empty-steps svg { color: var(--lm-text-3); }

/* ---------------------------------------------------------------- detail head */
.lm-detail-head {
  flex: none;
  padding: 17px 26px 13px;
  border-bottom: 1px solid var(--lm-border-soft);
  background: var(--lm-surface);
}
.lm-detail-head-inner {
  width: 100%; max-width: 680px;
  margin: 0 auto; padding: 0;
}
.lm-detail-top { display: flex; align-items: flex-start; gap: 14px; min-width: 0; }
.lm-back { display: none; width: 30px; padding: 0; flex: none; margin-left: -4px; }
.lm-detail-title {
  flex: 1; min-width: 0; margin: 0;
  font-size: 17px; line-height: 25px; font-weight: 600;
  letter-spacing: -.015em;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lm-actions { display: flex; align-items: center; gap: 3px; flex: none; margin-top: -2px; }
.lm-note-menu { position: relative; flex: none; }
.lm-note-menu summary { list-style: none; }
.lm-note-menu summary::-webkit-details-marker { display: none; }
.lm-note-menu-actions {
  position: absolute; z-index: 5; top: calc(100% + 4px); right: 0;
  padding: 4px; border: 1px solid var(--lm-border-soft); border-radius: 8px;
  background: var(--lm-surface); box-shadow: var(--lm-shadow-pop);
}
.lm-note-menu-actions button { white-space: nowrap; }
.lm-detail-meta {
  display: flex; align-items: center; flex-wrap: wrap;
  gap: 4px 8px; margin-top: 6px;
  font-size: 12px; line-height: 18px; color: var(--lm-text-2);
}
.lm-meta-item { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.lm-meta-item svg { color: var(--lm-text-3); }
.lm-sep { width: 2px; height: 2px; border-radius: 50%; background: var(--lm-caption); flex: none; }
.lm-pill {
  display: inline-flex; align-items: center; gap: 5px;
  height: 20px; padding: 0 7px; border-radius: 999px;
  font-size: 11px; line-height: 1; font-weight: 500;
  white-space: nowrap;
}
.lm-pill[data-tone="ok"] { background: color-mix(in srgb, var(--lm-ok) 13%, transparent); color: var(--lm-ok-ink); }
.lm-pill[data-tone="warn"] { background: color-mix(in srgb, var(--lm-warn) 15%, transparent); color: var(--lm-warn-ink); }
.lm-pill[data-tone="err"] { background: color-mix(in srgb, var(--lm-err) 11%, transparent); color: var(--lm-err-ink); }
.lm-pill[data-tone="muted"] { background: color-mix(in srgb, var(--lm-text) 6%, transparent); color: var(--lm-text-2); }
.lm-pill-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex: none; }
.lm-pill[data-live="true"] .lm-pill-dot { animation: lm-pulse 1.6s ease-in-out infinite; }

/* 交付凭证：一行绿色对号，比单个 chip 更直白 */
.lm-delivery {
  display: flex; flex-wrap: wrap; align-items: center;
  gap: 4px 14px;
  margin-top: 7px;
  color: var(--lm-text-2);
  font-size: 11.5px; line-height: 16px;
}
.lm-delivery span { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.lm-delivery svg { flex: none; color: var(--lm-ok-ink); }
.lm-delivery[data-tone="muted"] { color: var(--lm-text-3); }
.lm-delivery[data-tone="muted"] svg { color: var(--lm-text-3); }

.lm-detail-scroll {
  flex: 1; min-height: 0; overflow-y: auto;
  padding: 0 26px;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-scrollbar-bg-l1, rgba(0,0,0,.16)) transparent;
}
.lm-detail-inner {
  width: 100%; max-width: 680px; margin: 0 auto;
  min-height: 100%;
  padding: 22px 0 42px;
  display: flex; flex-direction: column;
  animation: lm-fade .2s ease-out;
}

/* ---------------------------------------------------------------- content */
.lm-quote {
  position: relative;
  padding: 13px 16px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--lm-text) 3.2%, transparent);
  border: 1px solid color-mix(in srgb, var(--lm-text) 4%, transparent);
}
.lm-quote-label {
  font-size: 11px; line-height: 15px; font-weight: 600;
  letter-spacing: .04em; color: var(--lm-text-2);
  margin-bottom: 4px;
}
.lm-quote-text { font-size: 14px; line-height: 1.72; color: var(--lm-text); }

.lm-md { margin-top: 20px; font-size: 14px; line-height: 1.78; color: var(--lm-text); }
.lm-md p { margin: 7px 0; }
.lm-md h2 {
  display: flex; align-items: center; gap: 10px;
  margin: 0 0 8px;
  font-size: 15px; line-height: 22px; font-weight: 600;
  letter-spacing: -.01em; color: var(--lm-text);
}
.lm-md h2::after { content: ''; flex: 1; height: .5px; background: var(--lm-border); }
.lm-md h3 { margin: 18px 0 5px; font-size: 13.5px; line-height: 21px; font-weight: 600; color: var(--lm-text); }
.lm-md h1 { margin: 20px 0 10px; font-size: 16px; line-height: 26px; font-weight: 600; }
.lm-md ul { list-style: none; margin: 5px 0 10px; padding: 0; }
.lm-md ul li { position: relative; padding-left: 15px; margin: 3px 0; }
.lm-md ul li::before {
  content: ''; position: absolute; left: 2px; top: .72em;
  width: 4px; height: 4px; border-radius: 50%;
  background: var(--lm-caption);
}
.lm-md ol { margin: 4px 0 10px; padding-left: 20px; }
.lm-md ol li { margin: 4px 0; padding-left: 2px; }
.lm-md ol li::marker { color: var(--lm-text-2); font-variant-numeric: tabular-nums; font-size: 12px; }
.lm-md strong { font-weight: 600; color: var(--lm-text); }
.lm-md em { font-style: italic; }
.lm-md code {
  padding: 1px 5px; border-radius: 4px;
  background: var(--dsw-alias-markdown-inline-code, rgba(0, 0, 0, .05));
  font-family: var(--lm-mono); font-size: 13px;
}
.lm-md a {
  color: var(--lm-link); text-decoration: none;
  border-bottom: .5px solid color-mix(in srgb, var(--lm-link) 35%, transparent);
}
.lm-md a:hover { border-bottom-color: var(--lm-link); }
.lm-md blockquote {
  margin: 8px 0; padding: 2px 0 2px 12px;
  border-left: 2px solid var(--lm-border);
  color: var(--lm-text-2);
}

.lm-section { margin-top: 22px; }
.lm-section-head { display: flex; align-items: center; gap: 7px; margin-bottom: 7px; }
.lm-section-title { font-size: 14.5px; line-height: 21px; font-weight: 600; letter-spacing: -.008em; }
.lm-count {
  min-width: 18px; height: 18px; padding: 0 5px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 999px; background: color-mix(in srgb, var(--lm-text) 6%, transparent);
  color: var(--lm-text-2); font-size: 10.5px; line-height: 1;
  font-variant-numeric: tabular-nums; font-weight: 400;
}

/* todos */
.lm-todos { display: flex; flex-direction: column; gap: 1px; }
.lm-todo {
  display: flex; align-items: flex-start; gap: 9px;
  padding: 6px 8px 6px 6px; border-radius: 8px;
  transition: background .12s ease;
}
@media (hover: hover) { .lm-todo:hover { background: var(--lm-hover); } }
.lm-check {
  width: 15px; height: 15px; flex: none; margin-top: 4px; padding: 0;
  display: grid; place-items: center;
  border: 1px solid color-mix(in srgb, var(--lm-text) 22%, transparent);
  border-radius: 5px; background: transparent; color: transparent;
  cursor: pointer; transition: background .12s ease, border-color .12s ease, color .12s ease;
}
@media (hover: hover) { .lm-check:hover { border-color: var(--lm-brand); color: color-mix(in srgb, var(--lm-text) 25%, transparent); } }
.lm-todo[data-done="true"] .lm-check {
  background: var(--lm-brand); border-color: var(--lm-brand); color: var(--lm-on-brand);
}
.lm-todo-main { flex: 1; min-width: 0; display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 7px; }
.lm-todo-text { flex: 0 1 auto; min-width: 0; font-size: 13.5px; line-height: 22px; color: var(--lm-text); }
.lm-todo[data-done="true"] .lm-todo-text {
  color: var(--lm-text-3);
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, var(--lm-text) 28%, transparent);
}
.lm-tag {
  display: inline-flex; align-items: center; gap: 3px;
  height: 18px; padding: 0 7px; border-radius: 999px;
  background: color-mix(in srgb, var(--lm-text) 5%, transparent);
  color: var(--lm-text-2); font-size: 11px; line-height: 1;
  white-space: nowrap;
}
.lm-tag[data-kind="due"] { background: color-mix(in srgb, var(--lm-warn) 12%, transparent); color: var(--lm-warn-ink); }
.lm-tag[data-kind="due"] svg { color: currentColor; }

/* topics */
.lm-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.lm-chip {
  display: inline-flex; align-items: center;
  height: 24px; padding: 0 9px; border-radius: 999px;
  background: var(--lm-surface);
  border: 1px solid var(--lm-border);
  color: var(--lm-text-2); font-size: 11.5px; line-height: 1;
}
.lm-chip::before { content: '#'; margin-right: 3px; color: var(--lm-caption); }

/* transcript */
.lm-transcript-head { display: flex; align-items: center; gap: 6px; }
.lm-transcript-copy {
  height: 38px; width: 38px; flex: none;
  border: 1px solid var(--lm-border); border-radius: 10px;
  background: var(--lm-surface);
}
.lm-transcript-toggle {
  display: flex; align-items: center; gap: 8px;
  flex: 1; min-width: 0; height: 38px; padding: 0 11px;
  border: 1px solid var(--lm-border); border-radius: 10px;
  background: var(--lm-surface); cursor: pointer; text-align: left;
  color: var(--lm-text-2); font-size: 12.5px;
  transition: background .12s ease, border-color .12s ease;
}
@media (hover: hover) { .lm-transcript-toggle:hover { background: var(--lm-hover); } }
.lm-transcript-toggle[aria-expanded="true"] { background: color-mix(in srgb, var(--lm-text) 2.5%, transparent); }
.lm-chevron { flex: none; color: var(--lm-text-3); transition: transform .16s ease; }
.lm-transcript-toggle[aria-expanded="true"] .lm-chevron { transform: rotate(90deg); }
.lm-transcript-meta { flex: 1; min-width: 0; color: var(--lm-text-2); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lm-transcript-toggle .lm-btn { height: 24px; }
.lm-transcript {
  margin-top: 8px; padding: 7px;
  border: 1px solid var(--lm-border-soft); border-radius: 10px;
  background: color-mix(in srgb, var(--lm-text) 2.4%, transparent);
}
.lm-transcript-body { max-height: 460px; overflow-y: auto; scrollbar-width: thin; }
.lm-turn { display: flex; gap: 9px; padding: 6px 8px; border-radius: 8px; }
@media (hover: hover) { .lm-turn:hover { background: color-mix(in srgb, var(--lm-text) 3%, transparent); } }
.lm-avatar {
  width: 22px; height: 22px; flex: none; margin-top: 2px;
  display: grid; place-items: center;
  border-radius: 50%;
  background: color-mix(in srgb, var(--tone, #4176e6) 16%, transparent);
  color: color-mix(in srgb, var(--tone, #4176e6) 68%, var(--lm-text));
  font-size: 10.5px; line-height: 1; font-weight: 500;
}
.lm-turn-main { flex: 1; min-width: 0; }
.lm-turn-head { display: flex; align-items: baseline; gap: 6px; }
.lm-turn-who { font-size: 11.5px; line-height: 18px; font-weight: 500; color: var(--lm-text-2); }
.lm-turn-time { font-size: 10.5px; line-height: 16px; color: var(--lm-text-2); font-family: var(--lm-mono); }
.lm-turn-text { margin-top: 1px; font-size: 13px; line-height: 1.72; color: var(--lm-text-2); word-break: break-word; }
.lm-transcript-more {
  width: 100%; height: 30px; margin-top: 4px;
  border: 1px solid var(--lm-border); border-radius: 8px;
  background: transparent; color: var(--lm-text-2);
  font-size: 12px; cursor: pointer;
}
@media (hover: hover) { .lm-transcript-more:hover { background: var(--lm-hover); color: var(--lm-text-2); } }
.lm-transcript-loading {
  display: flex; align-items: center; gap: 8px;
  padding: 14px 12px; font-size: 12px; line-height: 18px; color: var(--lm-text-2);
}
.lm-transcript-loading[data-tone="err"] { color: var(--lm-err-ink); flex-wrap: wrap; }
.lm-transcript-loading .lm-btn { margin-left: auto; }

/* footer */
.lm-foot {
  margin-top: 26px; padding-top: 13px;
  border-top: .5px solid var(--lm-border-soft);
  display: flex; flex-wrap: wrap; align-items: center;
  gap: 5px 14px;
  font-size: 11.5px; line-height: 17px; color: var(--lm-text-2);
}
.lm-foot-item { display: inline-flex; align-items: center; gap: 4px; }
.lm-foot a { color: var(--lm-text-2); text-decoration: none; }
.lm-foot a:hover { color: var(--lm-link); }

/* ---------------------------------------------------------------- process */
.lm-progress {
  max-width: 480px; margin: 6px auto 0;
  padding: 17px 18px 15px;
  border: 1px solid var(--lm-border); border-radius: 12px;
  background: var(--lm-surface);
  box-shadow: var(--lm-shadow);
}
.lm-progress-head { display: flex; align-items: center; gap: 9px; }
.lm-progress-spinner {
  width: 20px; height: 20px; flex: none;
  display: grid; place-items: center;
  border-radius: 50%;
  background: color-mix(in srgb, var(--lm-warn) 12%, transparent);
  color: var(--lm-warn-ink);
}
.lm-progress-title { font-size: 14px; font-weight: 600; letter-spacing: -.005em; }
.lm-progress-hint { margin-top: 3px; font-size: 12px; line-height: 18px; color: var(--lm-text-2); }
.lm-bar {
  height: 2px; margin: 14px 0 13px;
  border-radius: 2px; overflow: hidden;
  background: color-mix(in srgb, var(--lm-text) 7%, transparent);
}
.lm-bar span {
  display: block; width: 34%; height: 100%;
  border-radius: 2px; background: var(--lm-brand);
  animation: lm-indeterminate 1.4s ease-in-out infinite;
}
.lm-steps { display: flex; flex-direction: column; gap: 2px; }
.lm-step {
  display: flex; align-items: center; gap: 9px;
  padding: 4px 0; font-size: 12px; line-height: 18px; color: var(--lm-text-2);
}
.lm-step[data-state="done"] { color: var(--lm-text-2); }
.lm-step[data-state="active"] { color: var(--lm-text); font-weight: 500; }
.lm-step-mark {
  width: 16px; height: 16px; flex: none;
  display: grid; place-items: center;
  border-radius: 50%;
  border: 1.2px solid color-mix(in srgb, var(--lm-text) 18%, transparent);
  color: transparent;
}
.lm-step[data-state="done"] .lm-step-mark {
  border-color: var(--lm-ok); background: var(--lm-ok); color: #fff;
}
.lm-step[data-state="active"] .lm-step-mark { border-color: var(--lm-brand); }
.lm-step[data-state="active"] .lm-step-mark::after {
  content: ''; width: 6px; height: 6px; border-radius: 50%;
  background: var(--lm-brand); animation: lm-pulse 1.2s ease-in-out infinite;
}
.lm-step-note { margin-left: auto; font-size: 11px; color: var(--lm-text-2); font-weight: 400; }

/* ---------------------------------------------------------------- failure */
.lm-center .lm-fail { width: 100%; max-width: 560px; }
.lm-fail {
  width: 100%; margin: 0 0 18px;
  border: 1px solid color-mix(in srgb, var(--lm-err) 22%, transparent);
  border-radius: 12px; overflow: hidden;
  background: color-mix(in srgb, var(--lm-err) 4%, transparent);
}
.lm-fail-head { display: flex; align-items: center; gap: 8px; padding: 12px 15px; color: var(--lm-err-ink); font-size: 13px; font-weight: 600; }
.lm-fail-body { padding: 0 15px 14px; }
.lm-fail-text {
  padding: 9px 11px; border-radius: 8px;
  background: var(--lm-bg); border: .5px solid var(--lm-border-soft);
  font-family: var(--lm-mono); font-size: 12px; line-height: 17px;
  color: var(--lm-text-2); word-break: break-word;
  max-height: 140px; overflow: auto;
}
.lm-fail-actions { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
.lm-fail-note { margin-top: 9px; font-size: 12px; line-height: 17px; color: var(--lm-text-2); }

/* ---------------------------------------------------------------- toast */
.lm-toast {
  position: absolute; left: 50%; bottom: 18px; z-index: 30;
  transform: translateX(-50%);
  display: flex; align-items: center; gap: 8px;
  max-width: min(440px, calc(100% - 32px));
  padding: 9px 14px;
  border-radius: 10px;
  background: var(--dsw-alias-toast-bg, #353638);
  color: var(--dsw-alias-toast-label, #fff);
  box-shadow: var(--lm-shadow-pop);
  font-size: 12px; line-height: 18px;
  animation: lm-toast-in .18s ease-out;
}
.lm-toast[data-tone="ok"] svg { color: #6ee7a3; }
.lm-toast[data-tone="err"] svg { color: #ff9b9b; }
.lm-toast[data-tone="warn"] svg { color: #ffd18a; }
.lm-toast-action {
  cursor: pointer; border: 0; background: transparent; color: inherit;
  font: inherit; font-weight: 600; text-decoration: underline; white-space: nowrap;
}

/* ---------------------------------------------------------------- keyframes */
@keyframes lm-spin { to { transform: rotate(360deg); } }
@keyframes lm-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@keyframes lm-shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
@keyframes lm-indeterminate { 0% { transform: translateX(-110%); } 100% { transform: translateX(330%); } }
@keyframes lm-fade { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
@keyframes lm-toast-in { from { opacity: 0; transform: translate(-50%, 6px); } to { opacity: 1; transform: translate(-50%, 0); } }

@media (prefers-reduced-motion: reduce) {
  .lm-root *, .lm-root *::before, .lm-root *::after {
    animation-duration: .001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
  }
  .lm-bar span { width: 100%; }
}

/* ---------------------------------------------------------------- narrow */
@container (max-width: 980px) {
  .lm-head { padding: 10px 16px 8px; flex-wrap: wrap; }
  .lm-body { padding: 0 16px 16px; }
  .lm-search { width: 210px; }
  .lm-search.is-wide { width: 340px; }
  .lm-list-head { padding: 12px 10px 8px; }
  .lm-detail-head { padding: 15px 20px 12px; }
  .lm-detail-scroll { padding: 0 20px; }
  .lm-detail-inner { padding: 20px 0 38px; }
  .lm-banner { width: calc(100% - 32px); }
}
@container (max-width: 860px) {
  .lm-list-pane { flex-basis: clamp(232px, 30%, 280px); }
  .lm-actions .lm-btn-quiet .lm-btn-label { display: none; }
  .lm-detail-title { font-size: 16px; line-height: 24px; }
}
@container (max-width: 700px) {
  /* 这个宽度下一行塞不下「品牌 + 一句话检索 + 两个按钮」：检索框独占一行，
     否则它会被压到一百多像素，长问题直接看不见。 */
  .lm-head { min-height: 56px; padding: 9px 12px 7px; gap: 8px; flex-wrap: wrap; row-gap: 7px; }
  .lm-head-spacer { display: none; }
  .lm-model-settings { margin-left: auto; }
  .lm-body { padding: 0 12px 12px; gap: 12px; }
  .lm-list-pane { flex: 1 1 auto; max-width: none; }
  .lm-detail { display: none; }
  .lm-root[data-mobile-detail="true"] .lm-list-pane { display: none; }
  .lm-root[data-mobile-detail="true"] .lm-detail { display: flex; }
  .lm-root[data-mobile-detail="true"] .lm-head,
  .lm-root[data-mobile-detail="true"] .lm-banner { display: none; }
  .lm-root[data-mobile-detail="true"] .lm-body { padding: 10px; gap: 0; }
  .lm-back { display: inline-flex; }
  .lm-search, .lm-search.is-wide { order: 5; flex: 1 1 100%; width: 100%; min-width: 0; }
  .lm-search .lm-kbd { display: none; }
  .lm-list-head { padding: 10px 10px 7px; }
  .lm-tab { padding: 0 7px; }
  .lm-tool-meta { display: none; }
  .lm-btn-quiet .lm-btn-label { display: none; }
  .lm-btn-icon { width: 30px; height: 30px; }
  .lm-detail-title {
    font-size: 15.5px; line-height: 23px;
    white-space: normal;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .lm-detail-head { padding: 14px 16px 11px; }
  .lm-detail-scroll { padding: 0 16px; }
  .lm-detail-inner { padding: 16px 0 40px; }
  .lm-quote-text { font-size: 13.5px; }
  .lm-md { font-size: 13.5px; }
  .lm-transcript-body { max-height: 380px; }
  .lm-progress, .lm-fail { margin-top: 0; }
  .lm-banner { width: calc(100% - 24px); margin-bottom: 10px; }
}
@container (max-width: 560px) {
  .lm-head { flex-wrap: wrap; row-gap: 7px; padding: 9px 10px 9px; }
  .lm-head-spacer { display: none; }
  .lm-search, .lm-search.is-wide { order: 5; flex: 1 1 100%; width: 100%; }
  .lm-body { padding: 0 10px 10px; }
  .lm-douyin-panel { padding: 12px; }
  .lm-list-foot { padding: 8px 12px; }
  .lm-banner { width: calc(100% - 20px); }
}
@container (max-width: 440px) {
  .lm-head { gap: 6px; }
  .lm-brand { gap: 7px; }
  .lm-brand-mark { width: 30px; height: 30px; }
  .lm-brand-title { font-size: 14px; }
  .lm-btn { padding: 0 7px; }
  .lm-tab { gap: 3px; padding: 0 5px; }
  .lm-detail-head { padding: 12px 13px 10px; }
  .lm-detail-scroll { padding: 0 13px; }
  .lm-detail-inner { padding: 13px 0 36px; }
  .lm-avatar { width: 21px; height: 21px; }
  .lm-transcript { padding: 2px; }
  .lm-turn { padding: 6px 5px; gap: 7px; }
}
@container (max-width: 380px) {
  .lm-detail-top { flex-wrap: wrap; row-gap: 6px; }
  .lm-actions { flex: 1 1 100%; justify-content: flex-end; }
  .lm-search { display: flex; }
  .lm-brand-text { display: none; }
}
`

    function ensureStyles() {
      if (typeof document === 'undefined') return
      const id = 'dsh-unearthed-favorites/styles'
      let tag = document.querySelector(`style[data-plugin-css="${id}"]`)
      if (!tag) {
        tag = document.createElement('style')
        tag.dataset.plugin = 'dsh-unearthed-favorites'
        tag.dataset.pluginCss = id
        document.head.appendChild(tag)
      }
      if (tag.textContent !== CSS) tag.textContent = CSS
    }

    // ---------------------------------------------------------------- icons

    function Svg(props) {
      return h('svg', {
        width: props.size ?? 16,
        height: props.size ?? 16,
        viewBox: props.viewBox ?? '0 0 20 20',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        className: props.className,
        style: props.style,
      }, props.children)
    }

    const stroke = { stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }

    function IconWave(props) {
      return h(Svg, props,
        h('path', { d: 'M4 8.3v3.4M6.8 6.2v7.6M9.6 4.4v11.2M12.4 6.2v7.6M15.6 8.3v3.4', ...stroke, strokeWidth: 1.6 }))
    }

    function IconWaveSolid(props) {
      return h(Svg, props,
        h('path', { d: 'M4.2 8.1v3.8M7 5.6v8.8M9.9 7v6M12.8 5.2v9.6M15.7 8.3v3.4', ...stroke, strokeWidth: 1.9 }))
    }

    function IconChat(props) {
      return h(Svg, props,
        h('path', { d: 'M4 5.6h12v7.2H8.9L4.9 15.6v-2.8H4z', ...stroke }),
        h('path', { d: 'M6.8 8.3h6.4M6.8 10.5h4.2', ...stroke, strokeWidth: 1.2 }))
    }

    function IconSearch(props) {
      return h(Svg, props,
        h('circle', { cx: 8.7, cy: 8.7, r: 4.7, ...stroke }),
        h('path', { d: 'M12.2 12.2L16.2 16.2', ...stroke }))
    }

    function IconRefresh(props) {
      return h(Svg, props,
        h('path', { d: 'M15.6 8.2A5.9 5.9 0 1 0 16 10.6', ...stroke }),
        h('path', { d: 'M16.1 4.3v3.9h-3.9', ...stroke }))
    }

    function IconExternal(props) {
      return h(Svg, props,
        h('path', { d: 'M8.4 4.4H5.7A1.7 1.7 0 0 0 4 6.1v8.2A1.7 1.7 0 0 0 5.7 16h8.2a1.7 1.7 0 0 0 1.7-1.7v-2.7', ...stroke }),
        h('path', { d: 'M11.6 3.6h4.8v4.8', ...stroke }),
        h('path', { d: 'M16.4 3.6L9.2 10.8', ...stroke }))
    }

    function IconDoc(props) {
      return h(Svg, props,
        h('path', { d: 'M6 3.4h5l3.6 3.6v9.1a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V4.9A1.5 1.5 0 0 1 6 3.4z', ...stroke }),
        h('path', { d: 'M10.8 3.6v3.6h3.6', ...stroke }),
        h('path', { d: 'M7.4 12.1l1.9 1.9 3.4-3.7', ...stroke }))
    }

    function IconCheck(props) {
      return h(Svg, props, h('path', { d: 'M4.6 10.4l3.5 3.5 7.3-7.8', ...stroke, strokeWidth: 1.6 }))
    }

    function IconCheckSmall(props) {
      return h(Svg, props, h('path', { d: 'M4.6 10.4l3.5 3.5 7.3-7.8', ...stroke, strokeWidth: 2 }))
    }

    function IconAlert(props) {
      return h(Svg, props,
        h('circle', { cx: 10, cy: 10, r: 6.6, ...stroke }),
        h('path', { d: 'M10 6.6v4.1', ...stroke }),
        h('path', { d: 'M10 13.4h.01', ...stroke, strokeWidth: 1.9 }))
    }

    function IconSparkle(props) {
      return h(Svg, props,
        h('path', { d: 'M10 3.4l1.45 4.05L15.5 8.9l-4.05 1.45L10 14.4 8.55 10.35 4.5 8.9l4.05-1.45L10 3.4z', ...stroke }),
        h('path', { d: 'M15.6 13.1l.55 1.55 1.55.55-1.55.55-.55 1.55-.55-1.55L13.5 15.2l1.55-.55.55-1.55z', ...stroke, strokeWidth: 1.1 }))
    }

    function IconChevron(props) {
      return h(Svg, props, h('path', { d: 'M7.8 4.8l5.2 5.2-5.2 5.2', ...stroke }))
    }

    function IconChevronDown(props) {
      return h(Svg, props, h('path', { d: 'M5.2 7.8L10.4 13l5.2-5.2', ...stroke }))
    }

    function IconBack(props) {
      return h(Svg, props,
        h('path', { d: 'M15.2 10H5', ...stroke }),
        h('path', { d: 'M9.2 5l-4.6 5 4.6 5', ...stroke }))
    }

    function IconClock(props) {
      return h(Svg, props,
        h('circle', { cx: 10, cy: 10, r: 6.4, ...stroke }),
        h('path', { d: 'M10 6.2v4.1l2.8 1.7', ...stroke }))
    }

    function IconUsers(props) {
      return h(Svg, props,
        h('circle', { cx: 8, cy: 7.3, r: 2.6, ...stroke }),
        h('path', { d: 'M3.4 15.4c.3-2.4 2.2-3.8 4.6-3.8s4.3 1.4 4.6 3.8', ...stroke }),
        h('path', { d: 'M13.2 5.2a2.4 2.4 0 0 1 0 4.5M14.2 12c1.4.4 2.3 1.6 2.5 3.4', ...stroke }))
    }

    function IconCopy(props) {
      return h(Svg, props,
        h('rect', { x: 7.2, y: 7.2, width: 8.4, height: 8.4, rx: 1.6, ...stroke }),
        h('path', { d: 'M12.6 7.2V5.8A1.6 1.6 0 0 0 11 4.2H5.8A1.6 1.6 0 0 0 4.2 5.8V11a1.6 1.6 0 0 0 1.6 1.6h1.4', ...stroke }))
    }

    function IconX(props) {
      return h(Svg, props,
        h('path', { d: 'M5.4 5.4l9.2 9.2M14.6 5.4l-9.2 9.2', ...stroke }))
    }

    function IconInbox(props) {
      return h(Svg, props,
        h('path', { d: 'M3.4 11.2h3.1l1.2 2h4.6l1.2-2h3.1v4.1a1.5 1.5 0 0 1-1.5 1.5H4.9a1.5 1.5 0 0 1-1.5-1.5v-4.1z', ...stroke }),
        h('path', { d: 'M4.7 11.2l2.1-6.4a1.2 1.2 0 0 1 1.15-.8h4.1a1.2 1.2 0 0 1 1.15.8l2.1 6.4', ...stroke }))
    }

    function IconSpinner(props) {
      return h(Svg, props,
        h('circle', { cx: 10, cy: 10, r: 6.4, ...stroke, opacity: .25 }),
        h('path', { d: 'M10 3.6a6.4 6.4 0 0 1 6.4 6.4', ...stroke, strokeWidth: 1.7 }))
    }

    // ---------------------------------------------------------------- utils

    function cx(...values) {
      return values.filter(Boolean).join(' ')
    }

    async function api(path, options) {
      const response = await fetch(`${API}${path}`, {
        headers: { 'content-type': 'application/json' },
        ...options,
      })
      const text = await response.text()
      try {
        return JSON.parse(text)
      } catch {
        throw new Error(`接口返回异常（${response.status}）`)
      }
    }

    function pad(n) {
      return String(n).padStart(2, '0')
    }

    function relativeTime(ms) {
      if (!ms) return ''
      const date = new Date(ms)
      const today = new Date()
      const sameDay = date.toDateString() === today.toDateString()
      const yesterday = new Date(today.getTime() - 86400000)
      const isYesterday = date.toDateString() === yesterday.toDateString()
      const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`
      if (sameDay) return `今天 ${hm}`
      if (isYesterday) return `昨天 ${hm}`
      const sameYear = date.getFullYear() === today.getFullYear()
      return sameYear
        ? `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hm}`
        : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    // 列表按「今天 / 昨天 / 更早」分桶；只有「更早」的行在行内补日期
    function dayBucket(ms) {
      if (!ms) return '更早'
      const date = new Date(ms)
      const today = new Date()
      const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
      const startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
      const diff = Math.round((startToday - startDate) / 86400000)
      if (diff <= 0) return '今天'
      if (diff === 1) return '昨天'
      return '更早'
    }

    function listTime(ms) {
      if (!ms) return ''
      const date = new Date(ms)
      const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`
      if (dayBucket(ms) !== '更早') return hm
      const sameYear = date.getFullYear() === new Date().getFullYear()
      return sameYear
        ? `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`
        : `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${hm}`
    }

    function durationText(ms) {
      if (!ms) return ''
      const minutes = Math.max(1, Math.round(ms / 60000))
      if (minutes < 60) return `${minutes} 分钟`
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`
    }

    function syncLabel(ms) {
      if (!ms) return '尚未同步'
      const diff = Date.now() - ms
      if (diff < 60000) return '刚刚同步'
      if (diff < 3600000) return `${Math.max(1, Math.round(diff / 60000))} 分钟前同步`
      return `同步于 ${relativeTime(ms)}`
    }

    // 走字版：正常间隔约 60 秒，秒数能把「后台真的在轮询」这件事显示出来。
    // 只在前两分钟走秒；再久说明同步卡住/失败/机器休眠过，退回分钟，不展示
    // 「3000 秒前」这种既吓人又没信息量的数字。
    const TICK_QUIET_MS = 6000
    const TICK_SECONDS_MAX_MS = 120000

    function syncTickLabel(ms, at) {
      if (!ms) return ''
      const diff = Math.max(0, at - ms)
      if (diff < TICK_QUIET_MS) return '刚刚'
      if (diff < TICK_SECONDS_MAX_MS) return `${Math.floor(diff / 1000)} 秒前`
      if (diff < 3600000) return `${Math.max(1, Math.round(diff / 60000))} 分钟前`
      return relativeTime(ms)
    }

    function remainingText(expiresAt) {
      const at = Date.parse(String(expiresAt ?? ''))
      if (!Number.isFinite(at)) return ''
      const diff = at - Date.now()
      if (diff <= 0) return '已过期'
      const minutes = Math.round(diff / 60000)
      if (minutes < 60) return `${Math.max(1, minutes)} 分钟后过期`
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      return rest ? `${hours} 小时 ${rest} 分后过期` : `${hours} 小时后过期`
    }

    function formatChars(n) {
      const value = Number(n) || 0
      return value >= 10000 ? `${(value / 10000).toFixed(1)} 万字` : `${value.toLocaleString('zh-CN')} 字`
    }

    function safeHref(value) {
      const url = String(value ?? '').trim()
      return /^https?:\/\//i.test(url) ? url : ''
    }

    function renderInline(text, keyPrefix) {
      const parts = String(text ?? '').split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g)
      return parts.filter(Boolean).map((part, index) => {
        const key = `${keyPrefix}-${index}`
        if (/^\*\*[^*]+\*\*$/.test(part)) return h('strong', { key }, part.slice(2, -2))
        if (/^`[^`]+`$/.test(part)) return h('code', { key }, part.slice(1, -1))
        const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
        if (link) {
          const href = safeHref(link[2])
          return href
            ? h('a', { key, href, target: '_blank', rel: 'noreferrer' }, link[1])
            : h(React.Fragment, { key }, link[1])
        }
        return h(React.Fragment, { key }, part)
      })
    }

    function renderMarkdown(markdown) {
      const lines = String(markdown ?? '').split('\n')
      const blocks = []
      let list = null
      let listOrdered = false
      let blockIndex = 0

      const flush = () => {
        if (!list) return
        const items = list
        list = null
        const tag = listOrdered ? 'ol' : 'ul'
        blockIndex += 1
        blocks.push(h(tag, { key: `list-${blockIndex}` }, items.map((item, index) => h('li', {
          key: index,
          style: item.indent ? { marginLeft: item.indent * 14 } : undefined,
        }, renderInline(item.text, `li-${blockIndex}-${index}`)))))
        listOrdered = false
      }

      lines.forEach((raw, index) => {
        const line = raw.replace(/\s+$/, '')
        if (!line.trim()) {
          flush()
          return
        }
        const heading = /^(#{1,3})\s+(.*)$/.exec(line)
        if (heading) {
          flush()
          const level = heading[1].length
          blockIndex += 1
          blocks.push(h(`h${Math.min(3, level + 1)}`, { key: `h-${blockIndex}` }, renderInline(heading[2], `h-${blockIndex}`)))
          return
        }
        const bullet = /^(\s*)[-*]\s+(.+)$/.exec(line)
        if (bullet) {
          const indent = Math.min(3, Math.floor(bullet[1].length / 2))
          if (!list || listOrdered) {
            flush()
            list = []
            listOrdered = false
          }
          list.push({ text: bullet[2], indent })
          return
        }
        const number = /^\s*\d+[.)]\s+(.+)$/.exec(line)
        if (number) {
          if (!list || !listOrdered) {
            flush()
            list = []
            listOrdered = true
          }
          list.push({ text: number[1], indent: 0 })
          return
        }
        const quote = /^>\s?(.*)$/.exec(line)
        if (quote) {
          flush()
          blockIndex += 1
          blocks.push(h('blockquote', { key: `q-${blockIndex}` }, renderInline(quote[1], `q-${blockIndex}`)))
          return
        }
        flush()
        blockIndex += 1
        blocks.push(h('p', { key: `p-${blockIndex}` }, renderInline(line, `p-${blockIndex}`)))
      })
      flush()
      return blocks
    }

    function parseTranscript(raw) {
      const entries = []
      let current = null
      for (const rawLine of String(raw ?? '').split('\n')) {
        const line = rawLine.replace(/\s+$/, '')
        if (!line.trim()) continue
        if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(line)) {
          current = null
          continue
        }
        if (/^keywords?:/i.test(line)) {
          current = null
          continue
        }
        const match = /^(.{1,24}?)\s+(\d{1,2}:\d{2}:\d{2}(?:\.\d{1,3})?)\s*$/.exec(line)
        if (match && !/\d{1,2}:\d{2}:\d{2}/.test(match[1])) {
          current = { who: match[1].trim(), time: match[2], text: '' }
          entries.push(current)
          continue
        }
        if (current) current.text = current.text ? `${current.text} ${line.trim()}` : line.trim()
      }
      return entries.filter((entry) => entry.text)
    }

    function shortTimestamp(value) {
      const match = /^(\d{1,2}):(\d{2}):(\d{2})/.exec(String(value ?? ''))
      if (!match) return ''
      const hours = Number(match[1])
      return hours ? `${hours}:${match[2]}:${match[3]}` : `${Number(match[2])}:${match[3]}`
    }

    const SPEAKER_TONES = ['#4176e6', '#10b981', '#d97706', '#8b5cf6', '#e11d48', '#0d9488']

    function speakerTone(name) {
      let hash = 0
      const text = String(name ?? '')
      for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) >>> 0
      return SPEAKER_TONES[hash % SPEAKER_TONES.length]
    }

    function speakerInitial(name) {
      const text = String(name ?? '').trim()
      if (!text) return '?'
      return /^[a-zA-Z]/.test(text) ? text[0].toUpperCase() : text[0]
    }

    function statusPill(item, working) {
      if (working) return { tone: 'warn', label: '正在整理', live: true }
      if (item.status === 'failed') return { tone: 'err', label: '处理失败' }
      if (item.status === 'skipped') return { tone: 'muted', label: '已跳过' }
      if (isPending(item.status)) {
        if (item.status === 'discovered') return { tone: 'warn', label: '待整理', live: false }
        return { tone: 'warn', label: `正在${STAGE_LABEL[item.status]}`, live: true }
      }
      return { tone: 'ok', label: '已整理' }
    }

    function todoStorageKey(token) {
      return `dsh-unearthed-favorites:todos:${token}`
    }

    // ---------------------------------------------------------------- shared

    function SkeletonList() {
      return h('div', { style: { padding: '2px 0' } },
        [0, 1, 2, 3, 4].map((index) => h('div', { key: index, className: 'lm-sk-row' },
          h('div', { className: 'lm-sk-line', style: { width: `${64 + (index % 3) * 9}%` } }),
          h('div', { className: 'lm-sk-line', style: { width: `${38 + (index % 2) * 12}%` } }))))
    }

    function SkeletonDetail() {
      return h('div', { className: 'lm-detail' },
        h('div', { className: 'lm-detail-head' },
          h('div', { className: 'lm-detail-head-inner' },
            h('div', { className: 'lm-sk-line', style: { width: '38%', height: 18, borderRadius: 6 } }),
            h('div', { className: 'lm-sk-line', style: { width: '24%', marginTop: 11 } }))),
        h('div', { className: 'lm-detail-scroll' },
          h('div', { className: 'lm-detail-inner' },
            h('div', { className: 'lm-sk-line', style: { width: '100%', height: 72, borderRadius: 10 } }),
            h('div', { style: { marginTop: 24 } },
              [0, 1, 2, 3, 4, 5, 6, 7].map((index) => h('div', {
                key: index,
                className: 'lm-sk-line lm-sk-block',
                style: { width: `${[96, 88, 72, 93, 84, 61, 90, 66][index]}%` },
              }))))))
    }

    function EmptyState(props) {
      return h('div', { className: 'lm-center' },
        h('div', { className: 'lm-empty' },
          h('div', { className: 'lm-empty-mark' }, props.icon || h(IconInbox, { size: 21 })),
          h('div', { className: 'lm-empty-title' }, props.title),
          props.desc ? h('div', { className: 'lm-empty-desc' }, props.desc) : null,
          props.actions ? h('div', { className: 'lm-empty-actions' }, props.actions) : null,
          props.steps ? h('div', { className: 'lm-empty-steps' }, props.steps) : null))
    }

    function Toast(props) {
      const tone = props.toast.tone || 'ok'
      return h('div', { className: 'lm-toast', 'data-tone': tone, role: 'status', 'aria-live': 'polite' },
        tone === 'ok' ? h(IconCheck, { size: 15 })
          : tone === 'err' ? h(IconAlert, { size: 15 })
            : h(IconClock, { size: 15 }),
        h('span', null, props.toast.text),
        props.toast.undo ? h('button', {
          type: 'button', className: 'lm-toast-action', onClick: props.toast.undo,
          disabled: props.busy,
          onFocus: () => props.onUndoFocus(true),
          onBlur: () => props.onUndoFocus(false),
        }, '撤销') : null)
    }

    // ---------------------------------------------------------------- sync badge

    // 独立组件：每秒重渲染只发生在这一小块，不会带着整棵列表/逐字稿一起重算。
    function SyncBadge(props) {
      const lastSync = props.lastSync
      const [at, setAt] = useState(() => Date.now())

      useEffect(() => {
        setAt(Date.now())
        if (!lastSync) return undefined
        let timer = null
        let slow = false
        function arm(ms) {
          if (timer) clearInterval(timer)
          timer = setInterval(tick, ms)
        }
        function tick() {
          const current = Date.now()
          setAt(current)
          // 走出秒数区间后把表调慢：分钟档不需要每秒重渲染，但得继续走，
          // 否则「2 分钟前」会永远停在那儿。
          if (!slow && current - lastSync >= TICK_SECONDS_MAX_MS) {
            slow = true
            arm(30000)
          }
        }
        arm(1000)
        // 切回前台时立刻对表：后台节流/休眠会让秒数跳变，这是真实值，不该藏
        const onVisible = () => {
          if (!document.hidden) tick()
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          if (timer) clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [lastSync])

      const text = syncTickLabel(lastSync, at)
      if (!text) return null
      // aria-hidden：按钮已有固定的 aria-label，别让读屏软件每秒念一次
      return h('span', {
        className: 'lm-tool-meta lm-sync-state',
        'data-tone': props.tone,
        'aria-hidden': 'true',
      }, `· ${text}`)
    }

    // ---------------------------------------------------------------- list row

    function ListRow(props) {
      const item = props.item
      const selected = props.selected
      const time = listTime(item.createTime)
      // 状态图标在最左，标题独占中间，时间贴右缘；时长只在详情头出现
      const flag = item.docUrl
        ? { tone: 'ok', icon: IconDoc, title: item.source === 'douyin' ? '已生成飞书笔记' : '已生成纪要文档' }
        : item.status === 'failed'
          ? { tone: 'err', icon: IconAlert, title: item.error || '处理失败' }
          : item.status === 'skipped'
            ? { tone: 'muted', icon: IconClock, title: '已跳过：逐字稿太短' }
            : isPending(item.status)
              ? {
                tone: 'warn',
                icon: item.status === 'discovered' ? IconSparkle : IconSpinner,
                title: item.status === 'discovered' ? '待整理' : (STAGE_LABEL[item.status] || '处理中'),
              }
              : null
      return h('button', {
        type: 'button',
        id: `lm-row-${item.token}`,
        className: 'lm-row',
        title: item.status === 'failed' ? (item.error || '处理失败') : (item.oneLiner || item.title),
        'aria-current': selected ? 'true' : undefined,
        onClick: () => props.onSelect(item.token),
        onKeyDown: (event) => props.onKeyDown(event, item),
      },
      flag
        ? h('span', { className: 'lm-row-flag', 'data-tone': flag.tone, title: flag.title, role: 'img', 'aria-label': flag.title },
          h(flag.icon, {
            size: 15,
            className: flag.icon === IconSpinner ? 'lm-spin' : undefined,
          }))
        : h('span', { className: 'lm-row-flag', 'aria-hidden': 'true' }),
      h('span', { className: 'lm-row-main' },
        h('span', { className: 'lm-row-title' }, item.title),
        time || item.source === 'douyin'
          ? h('span', { className: 'lm-row-time' }, [item.source === 'douyin' ? '抖音' : '', time].filter(Boolean).join(' · '))
          : null))
    }

    // ---------------------------------------------------------------- detail

    function ProgressCard(props) {
      const stage = props.stage
      const steps = ['读取逐字稿', '生成标题与纪要', '写入飞书文档与索引']
      const active = stage === 'fetching' ? 0 : stage === 'summarizing' ? 1 : stage === 'delivering' ? 2 : 0
      const rows = steps.map((label, index) => h('div', {
        key: label,
        className: 'lm-step',
        'data-state': index < active ? 'done' : index === active ? 'active' : 'todo',
      },
      h('span', { className: 'lm-step-mark' }, index < active ? h(IconCheckSmall, { size: 10 }) : null),
      h('span', null, label),
      index < active ? h('span', { className: 'lm-step-note' }, '完成') : null))
      return h('div', { className: 'lm-progress', role: 'status', 'aria-live': 'polite' },
        h('div', { className: 'lm-progress-head' },
          h('span', { className: 'lm-progress-spinner' }, h(IconSpinner, { size: 13, className: 'lm-spin' })),
          h('div', null,
            h('div', { className: 'lm-progress-title' }, '正在生成纪要'),
            h('div', { className: 'lm-progress-hint' }, '基于完整逐字稿生成标题、结论与分节纪要，通常需要 20–60 秒。'))),
        h('div', { className: 'lm-bar' }, h('span')),
        h('div', { className: 'lm-steps' }, rows))
    }

    function FailureCard(props) {
      const item = props.item
      const [existing, setExisting] = useState('')
      const pending = item.pendingNoteWrite
      const note = props.hasContent
        ? '上次生成的纪要已保留，这次失败只影响本次更新。'
        : item.transcriptChars
          ? `逐字稿已保存在本地（${formatChars(item.transcriptChars)}），可以直接重试，不必重新读取妙记。`
          : '可以直接重试；如果反复失败，先检查飞书登录状态和文档权限。'
      return h('div', { className: 'lm-fail' },
        h('div', { className: 'lm-fail-head' }, h(IconAlert, { size: 16 }), '这次没有整理成功'),
        h('div', { className: 'lm-fail-body' },
          h('div', { className: 'lm-fail-text' }, item.error || '未知错误'),
          h('div', { className: 'lm-fail-actions' },
            pending ? h('form', {
              className: 'lm-douyin-form',
              onSubmit: (event) => { event.preventDefault(); if (existing.trim()) props.onProcess({ existing: existing.trim() }) },
            }, h('input', {
              value: existing, onChange: (event) => setExisting(event.target.value), maxLength: 1000,
              'aria-label': '已有飞书文档链接',
              placeholder: pending === 'transcript' ? '已有飞书文字记录链接' : '已有飞书内容纪要链接',
            }), h('button', { type: 'submit', className: 'lm-btn', disabled: props.busy || props.busyElsewhere || !existing.trim() }, '使用已有文档'),
            h('button', { type: 'button', className: 'lm-btn', disabled: props.busy || props.busyElsewhere,
              onClick: () => props.onProcess({ retryWrite: true }),
            }, '确认飞书未创建，重试')) : h('button', {
              type: 'button',
              className: 'lm-btn lm-btn-outline',
              onClick: props.onProcess,
              disabled: props.busy || props.busyElsewhere,
              title: props.busyElsewhere ? '正在整理另一条妙记，请稍候' : '重试整理',
            }, props.busy ? h(IconSpinner, { size: 14, className: 'lm-spin' }) : h(IconRefresh, { size: 14 }), props.busy ? '重试中…' : '重试整理')),
          h('div', { className: 'lm-fail-note' }, note)))
    }

    function StartCard(props) {
      return h(EmptyState, {
        title: '这条妙记还没整理',
        desc: '基于逐字稿生成内容纪要和文字记录，章节、原话及待办可以跳回来源。',
        icon: h(IconSparkle, { size: 21 }),
        actions: [
          h('button', {
            key: 'start',
            type: 'button',
            className: 'lm-btn lm-btn-primary',
            onClick: props.onProcess,
            disabled: props.busy,
            title: props.busy ? '正在整理，请稍候' : '生成纪要',
          }, props.busy ? h(IconSpinner, { size: 14, className: 'lm-spin' }) : h(IconSparkle, { size: 14 }), props.busy ? '正在整理…' : '生成纪要'),
        ],
      })
    }

    function TranscriptBlock(props) {
      const [expanded, setExpanded] = useState(false)
      const [visible, setVisible] = useState(80)
      // 本机没有这个文件时，展开会现场拉一次；拉回来的正文先放这里，等详情刷新后再以 props 为准
      const [localRaw, setLocalRaw] = useState('')
      const [fetching, setFetching] = useState(false)
      const [fetchError, setFetchError] = useState('')

      const raw = props.raw || localRaw
      const chars = props.chars || raw.length
      // 没有本地逐字稿、但在线妙记还在：不再整块消失，给一个「点开可拉取」的入口
      const canFetch = !raw && Boolean(props.canFetch)
      if (!raw && !chars && !canFetch) return null

      const turns = useMemo(
        () => (raw && raw !== props.raw ? parseTranscript(raw) : props.turns),
        [raw, props.raw, props.turns],
      )

      const load = async () => {
        if (fetching) return
        setFetching(true)
        setFetchError('')
        try {
          const text = await props.onFetch()
          if (text) setLocalRaw(text)
        } catch (error) {
          setFetchError(error?.message || '读取逐字稿失败')
        } finally {
          setFetching(false)
        }
      }

      const shown = turns.slice(0, visible)
      const rest = turns.length - shown.length
      const label = fetching
        ? '正在从飞书读取…'
        : fetchError
          ? '读取失败 · 点开重试'
          : canFetch
            ? '未同步到本机 · 点开可拉取'
            : turns.length
              ? `${turns.length} 段${props.speakers.length ? ` · ${props.speakers.length} 位发言人` : ''} · ${formatChars(chars)}`
              : formatChars(chars)

      const body = fetching
        ? h('div', { className: 'lm-transcript-loading' },
          h(IconSpinner, { size: 13, className: 'lm-spin' }),
          h('span', null, '正在从飞书读取逐字稿…'))
        : fetchError
          ? h('div', { className: 'lm-transcript-loading', 'data-tone': 'err' },
            h('span', null, `读取失败：${fetchError}`),
            h('button', {
              type: 'button',
              className: 'lm-btn lm-btn-quiet',
              onClick: load,
            }, '重试'))
          : turns.length
            ? h('div', { className: 'lm-transcript-body' },
              shown.map((turn, index) => h('div', { key: index, className: 'lm-turn' },
                h('span', {
                  className: 'lm-avatar',
                  style: { '--tone': speakerTone(turn.who) },
                }, speakerInitial(turn.who)),
                h('div', { className: 'lm-turn-main' },
                  h('div', { className: 'lm-turn-head' },
                    h('span', { className: 'lm-turn-who' }, turn.who),
                    h('span', { className: 'lm-turn-time' }, shortTimestamp(turn.time))),
                  h('div', { className: 'lm-turn-text' }, turn.text)))),
              rest > 0
                ? h('button', {
                  type: 'button',
                  className: 'lm-transcript-more',
                  onClick: () => setVisible((value) => value + 200),
                }, `继续显示剩余 ${rest} 段`)
                : null)
            : h('div', { style: { padding: '14px 12px', fontSize: 12, color: 'var(--lm-text-2)' } },
              raw ? '逐字稿格式无法解析，已按原文展示。' : '本地没有留存逐字稿。')

      return h('div', { className: 'lm-section' },
        h('div', { className: 'lm-transcript-head' },
          h('button', {
            type: 'button',
            className: 'lm-transcript-toggle',
            'aria-expanded': expanded ? 'true' : 'false',
            onClick: () => {
              const next = !expanded
              setExpanded(next)
              if (next) {
                setVisible(80)
                // 只在真正展开时拉：同步循环和普通刷新都不碰这条妙记
                if (!raw && canFetch && !fetching) load()
              }
            },
          },
          h(IconChevron, { size: 13, className: 'lm-chevron' }),
          h('span', null, '逐字稿'),
          h('span', { className: 'lm-transcript-meta' }, label)),
          raw
            ? h('button', {
              type: 'button',
              className: 'lm-btn lm-icon-btn lm-transcript-copy',
              title: '复制逐字稿',
              'aria-label': '复制逐字稿',
              // 传当前正文：刚拉回来、详情还没刷新时 props 里还是空的
              onClick: () => props.onCopy(raw),
            }, h(IconCopy, { size: 14 }))
            : null),
        expanded
          ? h('div', { className: 'lm-transcript' },
            body,
            !turns.length && raw
              ? h('pre', { style: { margin: '0 8px 8px', whiteSpace: 'pre-wrap', fontSize: 11.5, lineHeight: 1.7, color: 'var(--lm-text-2)', fontFamily: 'var(--lm-mono)', maxHeight: 300, overflow: 'auto' } }, raw)
              : null)
          : null)
    }

    function modelDescription(info) {
      if (!info?.model) return ''
      return `模型 ${[info.provider, info.model].filter(Boolean).join(' / ')} · 推理 ${info.reasoningEffort || '模型默认（未报告）'}`
    }

    function DetailContent(props) {
      const detail = props.detail
      const item = detail.item
      const generated = detail.generated
      const transcriptRaw = detail.transcript || ''
      const turns = useMemo(() => parseTranscript(transcriptRaw), [transcriptRaw])
      const [doneTodos, setDoneTodos] = useState({})

      useEffect(() => {
        let stored = {}
        try {
          stored = JSON.parse(localStorage.getItem(todoStorageKey(item.token)) || '{}') || {}
        } catch {
          stored = {}
        }
        setDoneTodos(stored)
      }, [item.token])

      const toggleTodo = useCallback((index) => {
        setDoneTodos((previous) => {
          const next = { ...previous, [index]: !previous[index] }
          try {
            localStorage.setItem(todoStorageKey(item.token), JSON.stringify(next))
          } catch {}
          return next
        })
      }, [item.token])

      const todos = Array.isArray(generated.todos) ? generated.todos : []
      const topics = Array.isArray(generated.topics) ? generated.topics : []
      const doneCount = todos.filter((todo, index) => doneTodos[index]).length
      const model = modelDescription(detail.modelInfo) || (detail.model ? `模型 ${detail.model}` : '')
      const updatedAt = detail.updatedAt ? new Date(detail.updatedAt) : null

      return h(React.Fragment, null,
        generated.oneLiner
          ? h('div', { className: 'lm-quote' },
            h('div', { className: 'lm-quote-label' }, '一句话'),
            h('div', { className: 'lm-quote-text' }, generated.oneLiner))
          : null,
        h('div', { className: 'lm-md' }, renderMarkdown(generated.summaryMd)),
        todos.length
          ? h('div', { className: 'lm-section' },
            h('div', { className: 'lm-section-head' },
              h('span', { className: 'lm-section-title' }, '待办'),
              h('span', { className: 'lm-count' }, doneCount ? `${doneCount}/${todos.length}` : String(todos.length))),
            h('div', { className: 'lm-todos' }, todos.map((todo, index) => h('div', {
              key: index,
              className: 'lm-todo',
              'data-done': doneTodos[index] ? 'true' : 'false',
            },
            h('button', {
              type: 'button',
              className: 'lm-check',
              'aria-label': doneTodos[index] ? '标记为未完成' : '标记为完成',
              'aria-pressed': doneTodos[index] ? 'true' : 'false',
              onClick: () => toggleTodo(index),
            }, doneTodos[index] ? h(IconCheckSmall, { size: 10 }) : null),
            h('div', { className: 'lm-todo-main' },
              h('span', { className: 'lm-todo-text' }, todo.what || ''),
              todo.who ? h('span', { className: 'lm-tag' }, todo.who) : null,
              todo.due
                ? h('span', { className: 'lm-tag', 'data-kind': 'due' }, h(IconClock, { size: 10 }), todo.due)
                : null,
              safeHref(todo.sourceUrl) ? h('a', { href: safeHref(todo.sourceUrl), target: '_blank', rel: 'noreferrer' }, '原文') : null)))))
          : null,
        topics.length
          ? h('div', { className: 'lm-section' },
            h('div', { className: 'lm-section-head' }, h('span', { className: 'lm-section-title' }, '主题')),
            h('div', { className: 'lm-chips' }, topics.map((topic, index) => h('span', { key: index, className: 'lm-chip' }, topic))))
          : null,
        h(TranscriptBlock, {
          turns,
          raw: transcriptRaw,
          chars: item.transcriptChars || transcriptRaw.length,
          speakers: item.speakers || [],
          onCopy: props.onCopyTranscript,
          // 只有「已经整理过、但本机没留逐字稿」才给按需拉取入口：
          // 别的设备生成的（有 docUrl）和本地 /tmp 被清掉的（chars>0）。
          // 不看 item.url：拉取只用 token，链接缺失不影响；妙记已删时会在块内报错。
          canFetch: Boolean(item.docUrl) || Boolean(item.transcriptChars),
          onFetch: () => props.onLoadTranscript(item.token),
        }),
        h('div', { className: 'lm-foot' },
          model ? h('span', { className: 'lm-foot-item' }, model) : null,
          generated.fromDoc ? h('span', { className: 'lm-foot-item' }, '正文回读自飞书文档') : null,
          (item.transcriptChars && !transcriptRaw)
            ? h('span', { className: 'lm-foot-item' }, `逐字稿 ${formatChars(item.transcriptChars)} 未留存`)
            : null,
          item.originalTitle && item.originalTitle !== item.title
            ? h('span', { className: 'lm-foot-item' }, `原名「${item.originalTitle}」`)
            : null,
          // 妙记链接只在头部操作区出现一次，这里不再重复
          updatedAt ? h('span', { className: 'lm-foot-item' }, `更新于 ${relativeTime(updatedAt.getTime())}`) : null))
    }

    function NoteLibraryAction({ item, onArchive, archiveBusy, blocked }) {
      if (item.archived) return h('button', {
        type: 'button', className: 'lm-btn lm-btn-primary', disabled: archiveBusy,
        onClick: () => onArchive(item.token, false),
      }, '恢复到笔记库')
      return h('details', {
        className: 'lm-note-menu',
        onBlur: (event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
        },
        onKeyDown: (event) => {
          if (event.key !== 'Escape' || !event.currentTarget.open) return
          event.stopPropagation()
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary')?.focus()
        },
      },
      h('summary', { className: 'lm-btn lm-btn-quiet lm-icon-btn', title: '更多操作', 'aria-label': '更多操作' }, '···'),
      h('div', { className: 'lm-note-menu-actions' },
        h('button', {
          type: 'button', className: 'lm-btn lm-btn-quiet',
          disabled: archiveBusy || blocked,
          title: blocked ? '请先完成整理或飞书写入核对' : '飞书文档和原始记录会保留',
          onClick: (event) => {
            const details = event.currentTarget.closest('details')
            details.open = false
            details.querySelector('summary')?.focus()
            onArchive(item.token, true)
          },
        }, '移出笔记库')))
    }

    function VideoNoteDetail({ detail, onBack, onReload, loading, scrollRef, onArchive, archiveBusy }) {
      const { item, markdown, hydrateError } = detail
      const links = [
        [item.sourceUrl, '打开原视频', IconExternal],
        [item.url, '打开妙记', IconWave],
        [item.docUrl, '打开飞书笔记', IconDoc],
      ]
      return h('div', { className: 'lm-detail' },
        h('div', { className: 'lm-detail-head' },
          h('div', { className: 'lm-detail-head-inner' },
            h('div', { className: 'lm-detail-top' },
              h('button', {
                type: 'button', className: 'lm-btn lm-icon-btn lm-back',
                'aria-label': '返回列表', onClick: onBack,
              }, h(IconBack, { size: 16 })),
              h('h2', { className: 'lm-detail-title', title: item.title }, item.title),
              h('div', { className: 'lm-actions' },
                links.map(([url, label, Icon]) => {
                  const href = safeHref(url)
                  return href ? h('a', {
                    key: label, className: 'lm-btn lm-btn-quiet lm-btn-icon', href,
                    target: '_blank', rel: 'noreferrer', title: label, 'aria-label': label,
                  }, h(Icon, { size: 14 })) : null
                }),
                h(NoteLibraryAction, { key: item.token, item, onArchive, archiveBusy }))),
            h('div', { className: 'lm-detail-meta' },
              h('span', null, '抖音'),
              detail.modelInfo?.model ? h('span', null, modelDescription(detail.modelInfo)) : null,
              item.createTime ? h('span', null, relativeTime(item.createTime)) : null,
              h('span', { className: 'lm-pill', 'data-tone': item.archived ? 'muted' : 'ok' },
                h('span', { className: 'lm-pill-dot' }), item.archived ? '已移出' : '已整理')))),
        h('div', { className: 'lm-detail-scroll', ref: scrollRef },
          h('div', { className: 'lm-detail-inner' },
            markdown
              ? h('div', { className: 'lm-md' }, renderMarkdown(markdown))
              : h(EmptyState, {
                title: '暂时读不到视频笔记正文',
                desc: hydrateError || '飞书文档暂时没有返回正文。',
                icon: h(IconAlert, { size: 21 }),
                actions: h('button', {
                  type: 'button', className: 'lm-btn lm-btn-primary', onClick: onReload, disabled: loading,
                }, '重新拉取'),
              }))))
    }

    function Detail(props) {
      const detail = props.detail
      const state = props.state
      const item = detail?.item

      if (!item) {
        if (props.loading) return SkeletonDetail()
        return h('div', { className: 'lm-detail' },
          h(EmptyState, {
            title: props.filteredEmpty ? '这个分组没有笔记'
              : props.emptyList ? '笔记会在这里展开' : '从左侧选择一条笔记',
            desc: props.filteredEmpty ? '切换状态筛选后，可以继续查看笔记。'
              : '这里会显示抖音视频笔记或飞书会议纪要。',
            icon: h(IconWaveSolid, { size: 21 }),
          }))
      }

      if (item.source === 'douyin') return h(VideoNoteDetail, props)

      const generated = detail.generated
      const working = props.working === item.token
      const serverProcessing = item.status === 'fetching' || item.status === 'summarizing' || item.status === 'delivering'
      const processing = working || serverProcessing
      const busyElsewhere = Boolean(props.busyAny) && !processing
      const pill = item.archived ? { label: '已移出', tone: 'muted' }
        : statusPill(item, processing && !serverProcessing ? true : working)
      const meta = [
        h('span', { key: 'time', className: 'lm-meta-item' }, h(IconClock, { size: 12 }), relativeTime(item.createTime) || '时间未知'),
        item.durationMs ? h('span', { key: 'dur', className: 'lm-meta-item' }, durationText(item.durationMs)) : null,
        item.speakers?.length
          ? h('span', { key: 'spk', className: 'lm-meta-item' }, h(IconUsers, { size: 12 }), `${item.speakers.length} 位发言人`)
          : null,
      ].filter(Boolean)

      // 交付凭证收成一个 chip：状态在明面，三项细节进 tooltip；跳转入口仍在操作区
      const deliveryLabels = []
      if (item.docUrl) {
        deliveryLabels.push(item.adoptedAt ? '纪要在其他设备已生成' : '纪要文档已生成')
        if (item.titleWrittenBack) deliveryLabels.push('标题已写回')
        if (state?.index?.url && !item.archived) deliveryLabels.push('索引已更新')
      } else if (!isPending(item.status) && item.status !== 'failed') {
        deliveryLabels.push('未生成纪要文档')
      }
      const delivered = Boolean(item.docUrl)
      // 交付凭证摊成一行绿色对号：状态在明面，不再藏在 tooltip 里
      const deliveryRow = deliveryLabels.length
        ? h('div', {
          className: 'lm-delivery',
          'data-tone': delivered ? undefined : 'muted',
        }, deliveryLabels.map((label) => h('span', { key: label },
          delivered ? h(IconCheck, { size: 11 }) : h(IconDoc, { size: 11 }),
          label)))
        : null

      const progressStage = serverProcessing
        ? item.status
        : item.status === 'discovered' || item.status === 'ready'
          ? 'fetching'
          : item.status
      const content = generated
        ? h(DetailContent, {
          key: item.token,
          detail,
          onCopyTranscript: props.onCopyTranscript,
          onLoadTranscript: props.onLoadTranscript,
        })
        : null
      // 走到这里说明「文档存在但正文没读回来」（接口失败/无权限/文档被清空）
      const adoptedCard = !generated && item.docUrl
        ? h(EmptyState, {
          title: '没能读回纪要正文',
          desc: detail.hydrateError
            ? `已找到飞书文档，但读取失败：${detail.hydrateError}`
            : '已找到飞书文档，但这次没读到正文，可以重试一次。',
          icon: h(IconAlert, { size: 21 }),
          actions: h('div', { className: 'lm-actions' },
            h('button', {
              type: 'button',
              className: 'lm-btn lm-btn-primary',
              onClick: props.onReload,
              disabled: props.loading,
            }, props.loading ? h(IconSpinner, { size: 14, className: 'lm-spin' }) : h(IconRefresh, { size: 14 }), '重新拉取'),
            h('a', {
              className: 'lm-btn lm-btn-quiet',
              href: item.docUrl,
              target: '_blank',
              rel: 'noreferrer',
            }, h(IconDoc, { size: 14 }), '打开飞书文档'),
            h('button', {
              type: 'button',
              className: 'lm-btn lm-btn-quiet',
              onClick: props.onProcess,
              disabled: processing || busyElsewhere,
              title: '在本机重新生成，会覆盖同一篇飞书文档',
            }, h(IconSparkle, { size: 14 }), '本机重新生成')),
        })
        : null
      const body = item.archived ? content || h(EmptyState, {
        title: '已移出笔记库',
        desc: '原始记录和已生成的飞书文档仍可打开。',
      }) : processing
        ? h(ProgressCard, { stage: progressStage })
        : item.status === 'failed'
          ? h('div', content ? null : { className: 'lm-center' },
            h(FailureCard, {
              item,
              busy: processing,
              busyElsewhere,
              hasContent: Boolean(generated),
              onProcess: props.onProcess,
            }),
            content)
          : item.status === 'skipped'
            ? h(EmptyState, {
              title: '这段录音太短，已跳过',
              desc: '逐字稿不足 200 字，通常不值得单独整理。你仍然可以打开妙记听原文。',
              icon: h(IconClock, { size: 21 }),
              actions: item.url
                ? h('a', {
                  className: 'lm-btn lm-btn-primary',
                  href: item.url,
                  target: '_blank',
                  rel: 'noreferrer',
                }, h(IconExternal, { size: 14 }), '打开妙记')
                : null,
            })
            : content || adoptedCard || h(StartCard, {
              busy: processing || busyElsewhere,
              onProcess: props.onProcess,
            })

      const canProcess = !processing && !busyElsewhere && item.status !== 'skipped'
      const actionLabel = processing
        ? '处理中'
        : item.status === 'failed'
          ? '重试整理'
          : generated || item.docUrl
            ? '重新生成'
            : '生成纪要'
      const canSend = Boolean(item.docUrl || generated) && item.status !== 'skipped'
      const actions = h('div', { className: 'lm-actions' },
        item.url
          ? h('a', {
            className: 'lm-btn lm-btn-quiet lm-btn-icon',
            href: item.url,
            target: '_blank',
            rel: 'noreferrer',
            title: '打开妙记',
            'aria-label': '打开妙记',
          }, h(IconExternal, { size: 14 }), h('span', { className: 'lm-btn-label' }, '妙记'))
          : null,
        item.docUrl
          ? h('a', {
            className: 'lm-btn lm-btn-quiet lm-btn-icon',
            href: item.docUrl,
            target: '_blank',
            rel: 'noreferrer',
            title: '打开纪要文档',
            'aria-label': '打开纪要文档',
          }, h(IconDoc, { size: 14 }), h('span', { className: 'lm-btn-label' }, '纪要'))
          : null,
        item.transcriptDocUrl
          ? h('a', {
            className: 'lm-btn lm-btn-quiet lm-btn-icon',
            href: item.transcriptDocUrl,
            target: '_blank',
            rel: 'noreferrer',
            title: '打开文字记录',
          }, h(IconDoc, { size: 14 }), h('span', { className: 'lm-btn-label' }, '文字记录'))
          : null,
        item.archived || item.status === 'skipped' || item.pendingNoteWrite
          ? null
          : h('button', {
            type: 'button',
            className: canSend ? 'lm-btn lm-btn-quiet' : 'lm-btn lm-btn-primary',
            onClick: props.onProcess,
            disabled: !canProcess,
            title: processing
              ? '正在整理这条妙记，请稍候'
              : busyElsewhere
                ? '正在整理另一条妙记，请稍候'
                : item.status === 'failed'
                  ? '重新整理这条妙记'
                  : generated
                    ? '重新生成纪要'
                    : '生成纪要',
          },
          processing
            ? h(IconSpinner, { size: 14, className: 'lm-spin' })
            : item.status === 'failed'
              ? h(IconRefresh, { size: 14 })
              : h(IconSparkle, { size: 14 }),
          h('span', { className: 'lm-btn-label' }, actionLabel)),
        // 主动作固定贴在操作区最右侧
        canSend && !item.archived
          ? h('button', {
            type: 'button',
            className: 'lm-btn lm-btn-primary',
            onClick: () => props.onSendToChat(item.token),
            disabled: Boolean(props.sending) || processing,
            title: '在新会话里打开：两份 md 附件（总结 + 逐字稿）+ 预填提示词，不会自动发送',
          },
          props.sending === item.token
            ? h(IconSpinner, { size: 14, className: 'lm-spin' })
            : h(IconChat, { size: 14 }),
          h('span', { className: 'lm-btn-label' }, '发送到对话'))
          : null,
        h(NoteLibraryAction, {
          key: item.token, item, onArchive: props.onArchive, archiveBusy: props.archiveBusy,
          blocked: processing || Boolean(item.pendingNoteWrite),
        }))

      const metaRow = h('div', { className: 'lm-detail-meta' },
        meta.map((node, index) => h(React.Fragment, { key: index }, index ? h('span', { className: 'lm-sep' }) : null, node)),
        meta.length ? h('span', { className: 'lm-sep' }) : null,
        h('span', {
          className: 'lm-pill',
          'data-tone': pill.tone,
          'data-live': pill.live ? 'true' : undefined,
        }, h('span', { className: 'lm-pill-dot' }), pill.label))

      const head = h('div', { className: 'lm-detail-head' },
        h('div', { className: 'lm-detail-head-inner' },
        h('div', { className: 'lm-detail-top' },
          h('button', {
            type: 'button',
            className: 'lm-btn lm-icon-btn lm-back',
            title: '返回列表',
            'aria-label': '返回列表',
            onClick: props.onBack,
          }, h(IconBack, { size: 16 })),
          h('h2', { className: 'lm-detail-title', title: item.title }, item.title),
          actions),
        metaRow,
        deliveryRow))

      return h('div', { className: 'lm-detail' },
        head,
        h('div', { className: 'lm-detail-scroll', ref: props.scrollRef },
          h('div', { className: 'lm-detail-inner' }, body)))
    }

    // ---------------------------------------------------------------- panel

    const DOUYIN_STATUS = {
      candidate: '待选', ignored: '已忽略',
      queued: '待处理', text: '正在读取作品文本', downloading: '正在获取视频',
      uploading: '正在上传飞书', submitting: '正在提交妙记', transcribing: '等待获取逐字稿',
      summarizing: '正在生成纪要', publishing: '正在写入飞书笔记', ready: '已整理',
      needs_video: '需补充视频', failed: '处理失败', confirm: '待核对飞书写入结果',
    }

    function NoteModelSettings() {
      const dialog = useRef(null)
      const [configuration, setConfiguration] = useState(null)
      const [selection, setSelection] = useState({ provider: '', model: '', reasoningEffort: '' })
      const [models, setModels] = useState([])
      const [resolved, setResolved] = useState(null)
      const [busy, setBusy] = useState(false)
      const [loading, setLoading] = useState(false)
      const [feedback, setFeedback] = useState(null)
      const { provider, model, reasoningEffort } = selection
      const hasConfiguration = Boolean(configuration)
      const saved = configuration?.selection
      const changed = provider !== (saved?.provider || '') || model !== (saved?.model || '')
        || reasoningEffort !== (saved?.reasoningEffort || '')
      const selectedRoute = provider && !model ? null : resolved?.effective
      const preview = changed && selectedRoute
        ? { ...selectedRoute, reasoningEffort: reasoningEffort || selectedRoute.reasoningEffort }
        : configuration?.effective

      async function load() {
        setBusy(true)
        setFeedback(null)
        try {
          const result = await api('/model/settings')
          if (!result.ok) throw new Error(result.error || '读取纪要模型失败')
          setSelection(result.selection ?? { provider: '', model: '', reasoningEffort: '' })
          setConfiguration(result)
        } catch (error) {
          setFeedback({ error: true, text: error.message.includes('unknown route')
            ? 'DSH 仍在运行旧版插件。请退出并重新打开 DSH。'
            : error.message })
        } finally {
          setBusy(false)
        }
      }

      useEffect(() => {
        if (!hasConfiguration) return
        let ignore = false
        setModels([])
        setResolved(null)
        setLoading(true)
        const queries = [
          provider ? api('/model/settings?' + new URLSearchParams({ provider })) : Promise.resolve({ ok: true, models: [] }),
          model || !provider ? api('/model/settings?' + new URLSearchParams({ provider, model })) : Promise.resolve(null),
        ]
        Promise.all(queries).then(([available, info]) => {
          if (ignore) return
          if (!available.ok || (info && !info.ok)) throw new Error(info?.error || available.error || '读取可用模型失败')
          setModels(available.models)
          setResolved(info)
        }).catch((error) => {
          if (!ignore) setFeedback({ error: true, text: error.message })
        }).finally(() => {
          if (!ignore) setLoading(false)
        })
        return () => { ignore = true }
      }, [hasConfiguration, provider, model])

      async function save(event) {
        event.preventDefault()
        setBusy(true)
        setFeedback(null)
        try {
          const result = await api('/model/settings', { method: 'POST', body: JSON.stringify(selection) })
          if (!result.ok) throw new Error(result.error || '保存纪要模型失败')
          setConfiguration(result)
          setFeedback({ text: '已保存' })
        } catch (error) {
          setFeedback({ error: true, text: error.message })
        } finally {
          setBusy(false)
        }
      }

      const options = (values, selected) => [
        ...(selected && !values.some(({ id }) => id === selected) ? [{ id: selected, name: selected }] : []),
        ...values,
      ].map(({ id, name }) => h('option', { value: id, key: id }, name || id))
      return h(React.Fragment, null,
      h('button', { type: 'button', className: 'lm-btn lm-btn-quiet lm-model-settings', 'aria-haspopup': 'dialog', onClick: (event) => {
        const sync = event.currentTarget.closest('.lm-head')?.querySelector('.lm-sync-settings[open]')
        if (sync) sync.open = false
        dialog.current.showModal()
        if (!busy) load()
      } }, '纪要模型'),
      h('dialog', { ref: dialog, className: 'lm-model-settings-dialog', 'aria-label': '纪要模型' },
      h('h2', null, '纪要模型'),
      h('form', { className: 'lm-model-settings-panel', onSubmit: save },
        configuration ? h(React.Fragment, null,
          h('p', null, changed
            ? modelDescription(selectedRoute && preview) || (loading ? '正在读取模型…' : '请选择模型')
            : modelDescription(preview) || configuration.modelError || '尚无可用模型'),
          h('label', { className: 'lm-schedule-field' }, '提供方',
            h('select', { value: provider, disabled: busy, onChange: (event) => {
              setFeedback(null)
              setSelection({ provider: event.target.value, model: '', reasoningEffort: '' })
            } }, h('option', { value: '' }, '跟随 DSH 默认模型'), options(configuration.providers, provider))),
          provider ? h('label', { className: 'lm-schedule-field' }, '模型',
            h('select', { value: model, disabled: busy || loading, required: true, onChange: (event) => {
              setFeedback(null)
              setSelection({ provider, model: event.target.value, reasoningEffort: '' })
            } }, h('option', { value: '' }, '请选择模型'), options(models, model))) : null,
          h('label', { className: 'lm-schedule-field' }, '推理档位',
            h('select', { value: reasoningEffort, disabled: busy || loading || !resolved?.efforts?.length,
              onChange: (event) => {
                setFeedback(null)
                setSelection({ provider, model, reasoningEffort: event.target.value })
              },
            }, h('option', { value: '' }, resolved?.effective?.reasoningEffort
              ? `模型默认（${resolved.effective.reasoningEffort}）` : '模型默认'), options(resolved?.efforts ?? [], reasoningEffort))),
        ) : busy ? h('p', null, '正在读取模型…') : h('button', { type: 'button', className: 'lm-btn', onClick: load }, '重试'),
        feedback ? h('p', { role: feedback.error ? 'alert' : 'status' }, feedback.text) : null,
        h('div', { className: 'lm-model-settings-actions' },
          h('button', { type: 'button', className: 'lm-btn lm-btn-quiet', onClick: () => dialog.current.close() }, '关闭'),
          configuration ? h('button', {
            type: 'submit', className: 'lm-btn lm-btn-primary',
            disabled: busy || loading || !changed || (Boolean(provider) && !model),
          }, busy ? '保存中…' : '保存') : null))))
    }

    function SyncSettings({ seconds, onSaved }) {
      const [saving, setSaving] = useState(false)
      const [migrationBusy, setMigrationBusy] = useState(false)
      const [error, setError] = useState('')
      const [migrationNotice, setMigrationNotice] = useState(null)
      const [migration, setMigration] = useState(null)
      const [preview, setPreview] = useState(null)
      const [activeBackends, setActiveBackends] = useState(['document', 'bitable'])
      const menu = useRef(null)

      function isBitableActive(migration) {
        return migration?.activeBackends?.includes('bitable') && ['cutover', 'complete'].includes(migration.state)
      }

      async function loadMigration() {
        try {
          const result = await api('/index/migration')
          if (!result.ok) throw new Error(result.error || '读取索引状态失败')
          setMigration(result)
          setPreview(result.preview ?? null)
          setActiveBackends(['cutover', 'complete'].includes(result.state)
            ? result.activeBackends ?? ['document', 'bitable']
            : ['document', 'bitable'])
        } catch (loadError) {
          setError(loadError.message)
        }
      }

      async function previewMigration() {
        setMigrationBusy(true)
        setError('')
        try {
          const result = await api('/index/migration/preview', { method: 'POST', body: '{}' })
          if (!result.ok) throw new Error(result.error || '生成迁移预览失败')
          setPreview(result.preview)
        } catch (previewError) {
          setError(previewError.message)
        } finally {
          setMigrationBusy(false)
        }
      }

      async function startMigration() {
        if (migrationBusy || activeBackends.length === 0) return
        if (!migration?.activeBackends?.includes('bitable') && migration?.state !== 'complete' && !preview) return
        const previewText = preview
          ? `将处理 ${preview.total} 条逻辑记录（活动 ${preview.active}，已移出 ${preview.archived}）。`
          : ''
        const selected = activeBackends.includes('document') && activeBackends.includes('bitable')
          ? '飞书文档与多维表格将持续双读双写。'
          : activeBackends.includes('bitable')
            ? '将仅使用多维表格，文档会保留为历史快照。'
            : '将仅使用飞书文档，多维表格会保留但不再写入。'
        if (!window.confirm(`${previewText}${selected}继续吗？`)) return
        setMigrationBusy(true)
        setError('')
        try {
          const result = await api('/index/migration', {
            method: 'POST',
            body: JSON.stringify({ confirmed: true, activeBackends }),
          })
          if (!result.ok) throw new Error(result.error || '迁移未完成')
          setMigration((previous) => ({ ...previous, backend: activeBackends.includes('bitable') && !activeBackends.includes('document') ? 'bitable' : 'document',
            state: result.state, activeBackends: result.activeBackends ?? activeBackends, preview: result.preview ?? preview,
            bitableUrl: result.bitableUrl ?? previous?.bitableUrl }))
          setPreview(result.preview ?? preview)
          setActiveBackends(result.activeBackends ?? activeBackends)
          setMigrationNotice({
            text: result.state === 'complete' ? '索引来源已更新。' : '数据已迁入多维表格并通过校验，请确认完成迁移。',
            bitableUrl: result.bitableUrl ?? migration?.bitableUrl,
          })
        } catch (migrationError) {
          setError(migrationError.message)
          void loadMigration()
        } finally {
          setMigrationBusy(false)
        }
      }

      async function markMigrationComplete() {
        if (migrationBusy || !window.confirm('请先确认其他 DSH 实例已能读取该索引，并且移出和恢复行为正常。现在将迁移标记为完成。')) return
        setMigrationBusy(true)
        setError('')
        try {
          const result = await api('/index/migration/complete', {
            method: 'POST',
            body: JSON.stringify({ confirmed: true }),
          })
          if (!result.ok) throw new Error(result.error || '确认迁移完成失败')
          setMigration((previous) => ({ ...previous, state: result.state, bitableUrl: result.bitableUrl ?? previous?.bitableUrl }))
          setMigrationNotice({
            text: '多维表格迁移已完成。',
            bitableUrl: result.bitableUrl ?? migration?.bitableUrl,
          })
        } catch (completeError) {
          setError(completeError.message)
        } finally {
          setMigrationBusy(false)
        }
      }

      async function rollbackMigration() {
        if (migrationBusy || !window.confirm('将先把多维表格的最新完整状态导出并核验为新文档，再切回文档索引。继续吗？')) return
        setMigrationBusy(true)
        setError('')
        try {
          const result = await api('/index/migration/rollback', {
            method: 'POST',
            body: JSON.stringify({ confirmed: true }),
          })
          if (!result.ok) throw new Error(result.error || '回滚未完成')
          setMigration({ backend: 'document', state: result.state, preview })
        } catch (rollbackError) {
          setError(rollbackError.message)
          void loadMigration()
        } finally {
          setMigrationBusy(false)
        }
      }

      async function save(event) {
        event.preventDefault()
        const pollIntervalSec = Number(new FormData(event.currentTarget).get('seconds'))
        setSaving(true)
        setError('')
        try {
          const result = await api('/sync/settings', { method: 'POST', body: JSON.stringify({ pollIntervalSec }) })
          if (!result.ok) throw new Error(result.error || '保存同步设置失败')
          onSaved(result.pollIntervalSec)
          if (menu.current) menu.current.open = false
        } catch (saveError) {
          setError(saveError.message)
        } finally {
          setSaving(false)
        }
      }

      return h('details', {
        name: 'lm-header-settings',
        className: 'lm-sync-settings',
        ref: menu,
        onToggle: (event) => { if (event.currentTarget.open) void loadMigration() },
      },
        h('summary', { className: 'lm-btn lm-btn-quiet', title: '飞书同步设置' }, '同步设置'),
        h('form', { className: 'lm-sync-settings-panel lm-schedule-form', onSubmit: save },
          h('label', { className: 'lm-schedule-field' }, '飞书同步间隔',
            h('input', { key: seconds, name: 'seconds', type: 'number', min: 15, max: 86400, required: true, defaultValue: seconds, disabled: saving }),
            '秒'),
          h('button', { type: 'submit', className: 'lm-btn lm-btn-primary', disabled: saving }, '保存'),
          h('section', { className: 'lm-index-migration' },
            h('strong', null, '共享索引'),
            h('p', null, `当前活动索引：${migration?.backend === 'bitable' ? '多维表格' : '飞书文档'}${migration?.state ? ` · ${migration.state}` : ''}`),
            migrationNotice ? h('div', { className: 'lm-index-notice', role: 'status' },
              h('span', null, migrationNotice.text),
              migrationNotice.bitableUrl ? h('a', {
                href: migrationNotice.bitableUrl,
                target: '_blank',
                rel: 'noreferrer',
              }, '打开多维表格索引') : null) : null,
            h('fieldset', { className: 'lm-index-backends', disabled: migrationBusy },
              h('legend', null, '索引来源'),
              [['document', '飞书文档'], ['bitable', '多维表格']].map(([backend, label]) => h('label', { key: backend },
                h('input', {
                  type: 'checkbox',
                  checked: activeBackends.includes(backend),
                  onChange: (event) => setActiveBackends((current) => event.target.checked
                    ? [...new Set([...current, backend])].sort()
                    : current.filter((value) => value !== backend)),
                }),
                label))),
            !isBitableActive(migration) ? h(React.Fragment, null,
              h('button', {
                type: 'button',
                className: 'lm-btn lm-btn-quiet',
                disabled: migrationBusy,
                onClick: previewMigration,
              }, migrationBusy ? '读取中…' : '预览迁移'),
              preview ? h('div', { className: 'lm-migration-preview' },
                h('p', null, `${preview.total} 条逻辑记录 · 活动 ${preview.active} · 已移出 ${preview.archived}`),
                h('p', null, `重复键 ${preview.duplicateKeys} · 缺少可选链接 ${preview.missingOptionalLinks}`),
                h('button', {
                  type: 'button',
                  className: 'lm-btn lm-btn-primary',
                  disabled: migrationBusy,
                  onClick: startMigration,
                }, migrationBusy ? '迁移中…' : '确认迁移到多维表格')) : null) : null,
            isBitableActive(migration) ? h('button', {
              type: 'button',
              className: 'lm-btn lm-btn-primary',
              disabled: migrationBusy || activeBackends.length === 0,
              onClick: startMigration,
            }, migrationBusy ? '应用中…' : '应用索引来源') : null,
            migration?.backend === 'bitable' && migration.state === 'cutover'
              ? h('button', {
                type: 'button',
                className: 'lm-btn lm-btn-primary',
                disabled: migrationBusy,
                onClick: markMigrationComplete,
              }, migrationBusy ? '确认中…' : '确认迁移完成')
              : null,
            migration?.backend === 'bitable' && ['cutover', 'complete'].includes(migration.state)
              ? h('button', {
                type: 'button',
                className: 'lm-btn lm-btn-quiet',
                disabled: migrationBusy,
                onClick: rollbackMigration,
              }, migrationBusy ? '回滚中…' : '回滚到文档索引')
              : null),
          error ? h('span', { role: 'alert' }, error) : null))
    }

    function IndexEntry() {
      const [choices, setChoices] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')

      async function loadChoices() {
        setLoading(true)
        setError('')
        try {
          const result = await api('/index/migration')
          if (!result.ok) throw new Error(result.error || '读取索引入口失败')
          const activeBackends = result.activeBackends ?? ['document']
          const next = [
            activeBackends.includes('document') && result.documentUrl
              ? { id: 'document', label: '飞书文档索引', url: result.documentUrl }
              : null,
            activeBackends.includes('bitable') && result.bitableUrl
              ? { id: 'bitable', label: '多维表格索引', url: result.bitableUrl }
              : null,
          ].filter(Boolean)
          if (!next.length) throw new Error('当前活动索引没有可打开的链接')
          setChoices(next)
        } catch (choiceError) {
          setError(choiceError.message)
          setChoices([])
        } finally {
          setLoading(false)
        }
      }

      return h('div', { className: 'lm-index-picker' },
        h('button', {
          type: 'button',
          className: 'lm-btn lm-btn-link',
          onClick: () => choices !== null ? setChoices(null) : void loadChoices(),
          title: '选择要打开的活动索引',
          'aria-label': '选择要打开的活动索引',
          'aria-expanded': choices !== null,
        }, h(IconDoc, { size: 14 }), h('span', { className: 'lm-btn-label' }, '索引')),
        choices !== null ? h('div', { className: 'lm-index-picker-menu', role: 'menu', 'aria-label': '索引来源' },
          loading ? h('span', { role: 'status' }, '正在读取索引…') : null,
          error ? h('span', { role: 'alert' }, error) : null,
          choices.map((choice) => h('a', {
            key: choice.id,
            role: 'menuitem',
            href: choice.url,
            target: '_blank',
            rel: 'noreferrer',
            onClick: () => setChoices(null),
          }, h(IconExternal, { size: 14 }), choice.label))) : null)
    }

    function DouyinSchedule({ schedule, busy, onSave }) {
      const [mode, setMode] = useState(schedule.mode)
      const [time, setTime] = useState(schedule.time)
      const [minutes, setMinutes] = useState(String(schedule.intervalMinutes))
      const changed = mode !== schedule.mode || time !== schedule.time || Number(minutes) !== schedule.intervalMinutes
      return h('form', {
        className: 'lm-schedule-form',
        onSubmit: (event) => {
          event.preventDefault()
          onSave({
            mode,
            time: time || schedule.time,
            intervalMinutes: Number(minutes) || schedule.intervalMinutes,
          })
        },
      },
      h('label', { className: 'lm-schedule-field' }, '检查方式',
        h('select', { value: mode, disabled: busy, onChange: (event) => setMode(event.target.value) },
          h('option', { value: 'daily' }, '每日定时'),
          h('option', { value: 'interval' }, '按间隔轮询'))),
      mode === 'daily'
        ? h('label', { className: 'lm-schedule-field' }, '北京时间',
          h('input', { type: 'time', required: true, value: time, disabled: busy, onChange: (event) => setTime(event.target.value) }))
        : h('label', { className: 'lm-schedule-field' }, '检查间隔',
          h('input', { type: 'number', min: 1, max: 1440, required: true, value: minutes, disabled: busy, onChange: (event) => setMinutes(event.target.value) }),
          '分钟'),
      h('button', { type: 'submit', className: 'lm-btn', disabled: busy || !changed }, '保存检查设置'))
    }

    const DOUYIN_INSTALL_URL = 'https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md'
    const DOUYIN_LOGIN_COMMAND = 'douyin-open-cli auth login'
    const DOUYIN_ACCOUNT_ERRORS = {
      '请先用抖音 CLI 登录账号': 'required',
      '请在「抖音账号」中扫码登录': 'required',
      '找不到 douyin-open-cli，请先安装并扫码登录': 'missing',
      '当前抖音账号与工作台绑定的账号不同，请切回原账号': 'mismatch',
    }
    const DOUYIN_AUTH_LABELS = {
      authorized: '已授权',
      renewable: '授权已到期，读取收藏时会尝试续期',
      required: '需要扫码授权',
      mismatch: '请用工作台原来绑定的账号扫码',
      missing: '运行 DSH 的设备未安装抖音 CLI',
      error: '暂时无法读取授权状态',
      legacy: '在页面扫码前，需要重新加载插件',
    }
    const DOUYIN_LOGIN_LABELS = {
      starting: '正在获取二维码…',
      pending: '用手机抖音的「扫一扫」扫码，并在手机上确认授权。',
      authorized: '已授权，可以继续检查或加载收藏。',
      expired: '二维码已过期，请刷新后扫码。',
      denied: '本次授权未通过，可以重新扫码。',
      restart: '本次授权已失效，请重新扫码。',
      ...Object.fromEntries(['required', 'renewable', 'mismatch', 'missing'].map((key) => [key, DOUYIN_AUTH_LABELS[key]])),
    }

    function DouyinAccount({ status, onStatus, onRefresh }) {
      const dialog = useRef(null)
      const command = useRef(null)
      const [login, setLogin] = useState(null)
      const [qrError, setQrError] = useState(false)
      const [copied, setCopied] = useState(false)

      async function authRequest(action, body) {
        const result = await api('/douyin/auth-' + action, { method: 'POST', body: JSON.stringify(body ?? {}) })
        if (!result.ok && result.error === 'unknown route') return { status: 'legacy' }
        if (!result.ok) throw new Error(result.error || '暂时无法完成抖音授权')
        return result
      }

      async function begin() {
        setQrError(false)
        setLogin({ status: 'starting' })
        try {
          const result = await authRequest('begin')
          if (dialog.current?.open) {
            setLogin(result)
            if (DOUYIN_AUTH_LABELS[result.status]) onStatus(result.status)
          }
        } catch (error) {
          if (dialog.current?.open) setLogin({ status: 'failed', error: error.message })
        }
      }

      useEffect(() => {
        if (login?.status !== 'pending') return
        let active = true
        const timer = setTimeout(async () => {
          try {
            const result = await authRequest('complete', { session: login.session })
            if (!active || !dialog.current?.open) return
            setLogin(result)
            if (DOUYIN_AUTH_LABELS[result.status]) onStatus(result.status)
          } catch (error) {
            if (active && dialog.current?.open) setLogin({ status: 'failed', error: error.message })
          }
        }, Math.max(250, login.retryAfterMs))
        return () => { active = false; clearTimeout(timer) }
      }, [login, onStatus])

      const install = h('a', { href: DOUYIN_INSTALL_URL, target: '_blank', rel: 'noreferrer' }, '安装说明')
      const button = (label, onClick, primary = false) => h('button', {
        type: 'button', className: 'lm-btn' + (primary ? ' lm-btn-primary' : ''), onClick,
      }, label)
      const canLogin = ['required', 'renewable', 'mismatch', 'error', 'legacy'].includes(status)
      const useTerminal = ['legacy', 'failed'].includes(login?.status)
      async function copyCommand() {
        try {
          await navigator.clipboard.writeText(DOUYIN_LOGIN_COMMAND)
          setCopied(true)
        } catch {
          command.current?.focus()
          command.current?.select()
        }
      }
      return h(React.Fragment, null,
        h('div', { className: 'lm-douyin-actions lm-douyin-account', role: 'group', 'aria-label': '抖音账号' },
          h('strong', null, '抖音账号'),
          h('span', { className: 'lm-douyin-status', role: 'status' }, DOUYIN_AUTH_LABELS[status] || '正在读取授权状态…'),
          canLogin ? h('button', {
            type: 'button', className: 'lm-btn lm-btn-primary', 'aria-haspopup': 'dialog',
            onClick: () => {
              dialog.current.showModal()
              if (status === 'legacy') setLogin({ status: 'legacy' })
              else void begin()
            },
          }, status === 'legacy' ? '用终端扫码' : ['renewable', 'mismatch'].includes(status) ? '重新扫码' : '扫码登录') : null,
          status === 'missing' ? install : null,
          ['error', 'missing'].includes(status) ? button('刷新状态', onRefresh) : null),
        h('dialog', {
          ref: dialog, className: 'lm-model-settings-dialog', 'aria-label': '抖音扫码登录',
          onClose: () => { setLogin(null); setQrError(false); setCopied(false) },
        }, h('h2', null, '抖音扫码登录'),
        login ? h('div', { className: 'lm-model-settings-panel' },
          login.error || DOUYIN_LOGIN_LABELS[login.status]
            ? h('p', { role: login.error ? 'alert' : 'status' }, login.error || DOUYIN_LOGIN_LABELS[login.status]) : null,
          useTerminal ? h(React.Fragment, null,
            h('p', null, '在运行 DSH 的电脑上打开终端，运行下面的命令，再用手机抖音扫码。'),
            h('input', {
              ref: command, className: 'lm-douyin-login-command', 'aria-label': '终端登录命令',
              value: DOUYIN_LOGIN_COMMAND, readOnly: true, onFocus: (event) => event.target.select(),
            }),
            copied ? h('p', { role: 'status' }, '已复制命令') : null) : null,
          login.status === 'pending' && !qrError ? h('img', {
            key: login.session,
            className: 'lm-douyin-login-qr', alt: '抖音登录二维码',
            src: `${API}/douyin/auth-qr?session=${encodeURIComponent(login.session)}`,
            onError: () => setQrError(true),
          }) : null,
          login.status === 'pending' && qrError ? h('p', { role: 'alert' }, '二维码图片未能加载，可以重试。') : null,
          login.status === 'pending' ? h('p', { className: 'lm-douyin-status' }, '请使用收藏视频的那个抖音账号。') : null,
          login.status === 'missing' ? install : null,
          h('div', { className: 'lm-model-settings-actions' },
            button(login.status === 'authorized' ? '完成' : '关闭', () => dialog.current.close()),
            useTerminal ? button('复制命令', copyCommand, login.status === 'legacy') : null,
            qrError && login.status === 'pending' ? button('重新加载二维码', () => setQrError(false), true) : null,
            ['expired', 'restart'].includes(login.status) ? button('刷新二维码', begin, true) : null,
            ['failed', 'denied', 'mismatch', 'required', 'renewable'].includes(login.status)
              ? button('重新扫码', begin, true) : null)) : null))
    }

    function DouyinPanel({ rev, history, onHistoryChange }) {
      const [state, setState] = useState(null)
      const [busy, setBusy] = useState(false)
      const [status, setStatus] = useState('')
      const [query, setQuery] = useState('')
      const [candidates, setCandidates] = useState([])
      const [reconciling, setReconciling] = useState('')
      const [existing, setExisting] = useState('')
      const [pairingInfo, setPairingInfo] = useState('')
      const [extensionPath, setExtensionPath] = useState('')
      const [selectedIds, setSelectedIds] = useState([])
      const [showIgnored, setShowIgnored] = useState(false)
      const [historyCount, setHistoryCount] = useState(null)
      const [editingTitle, setEditingTitle] = useState(null)
      const [version, refresh] = useState(0)
      const [authStatus, setAuthStatus] = useState('')
      const refreshStatus = useCallback(() => refresh((value) => value + 1), [])
      const onAuthStatus = useCallback((next) => {
        setAuthStatus(next)
        if (next === 'authorized') setStatus('')
        refreshStatus()
      }, [refreshStatus])
      useEffect(() => {
        let active = true
        const load = async () => {
          try {
            const result = await api('/douyin/auth-status')
            if (active) setAuthStatus(result.ok ? result.status : result.error === 'unknown route' ? 'legacy' : 'error')
          } catch {
            if (active) setAuthStatus('error')
          }
        }
        void load()
        const timer = setInterval(load, 30_000)
        return () => { active = false; clearInterval(timer) }
      }, [version, state?.authError])
      useEffect(() => {
        let active = true
        const load = () => api('/douyin/state').then((result) => {
          if (!active) return
          if (result.ok) setState(result)
          else setStatus(result.error)
        }).catch((error) => { if (active) setStatus(error.message) })
        void load()
        const refreshTimer = setInterval(load, 15_000)
        return () => { active = false; clearInterval(refreshTimer) }
      }, [rev, version])

      async function request(action, body, file) {
        if (busy) return
        setBusy(true)
        setStatus(action === 'check-transcript' ? '正在检查逐字稿…' : '')
        try {
          const result = await api(`/douyin/${action}`, file ? {
            method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file,
          } : {
            method: 'POST', body: JSON.stringify(body ?? {}),
          })
          if (!result.ok) throw new Error(result.error || '抖音收藏操作失败')
          if (action === 'check') setStatus(result.baseline ? '已记录检查起点。之前收藏的视频可在「旧收藏」查看。' : `新增 ${result.added} 条待选视频。`)
          if (action === 'recent') setStatus(result.more ? `已加入 ${result.added} 条旧收藏。` : `已加入 ${result.added} 条旧收藏，已到列表末尾。`)
          if (action === 'ignore') setSelectedIds((ids) => ids.filter((id) => !body.ids.includes(id)))
          if (action === 'title-settings') {
            setState((previous) => ({ ...previous, autoGenerateTitle: result.autoGenerateTitle }))
            setStatus('已保存标题设置')
          }
          if (action === 'suggest-title') {
            setEditingTitle((previous) => previous?.id === body.id ? { ...previous, value: result.title } : previous)
          }
          if (['rename', 'retry-minute-title', 'check-transcript'].includes(action)) {
            setState((previous) => ({ ...previous, items: previous.items.map((item) => item.id === body.id ? result.item : item) }))
            if (action === 'rename') setEditingTitle(null)
            if (action === 'check-transcript') {
              setStatus(result.transcriptReady ? '已取得逐字稿，继续整理。' : '还未取到逐字稿，会自动再查。')
            } else if (result.item.minuteTitleError) {
              setStatus('收藏标题已保存，妙记标题同步失败。')
            } else {
              setStatus(result.item.minuteTitlePending || !result.item.minuteUrl ? '已保存标题' : '已同步妙记标题')
            }
          }
          if (action === 'channels') {
            setState((previous) => ({ ...previous, channels: result.channels }))
            setStatus('提醒渠道已保存')
          }
          if (action === 'enable' || action === 'schedule') {
            setState((previous) => ({ ...previous, ...result }))
            setStatus(action === 'schedule' ? '已保存检查设置' : result.enabled ? '已开启自动检查' : '已关闭自动检查')
          }
          if (action === 'edge-pair' || action === 'edge-setup') {
            setPairingInfo(result.pairing)
            setExtensionPath(result.extensionPath || '')
            if (action === 'edge-pair') setStatus('把配对信息粘贴到 Edge 的「抖音助手」')
          }
          if (action === 'edge-unpair') {
            setPairingInfo('')
            setStatus('已断开 Edge 助手')
          }
          if (action === 'reconcile') {
            setReconciling('')
            setExisting('')
            setStatus('已记录核对结果')
          }
          if (action === 'process') {
            setCandidates(result.candidates || [])
            if (result.item) setStatus(result.item.noteUrl ? '已有笔记，可在下方打开。' : DOUYIN_STATUS[result.item.status])
          }
        } catch (error) {
          setStatus(error.message)
        } finally {
          setBusy(false)
          refresh((value) => value + 1)
        }
      }

      const process = (value) => request('process', { query: value })
      const button = (label, onClick, disabled = busy) => h('button', { type: 'button', className: 'lm-btn', disabled, onClick }, label)
      const items = (state?.items ?? []).filter((item) => (item.source === 'history') === history)
      const eligible = items.filter((item) => item.status === 'candidate').map((item) => item.id)
      const checkedIds = new Set(selectedIds)
      const selected = new Set(eligible.filter((id) => checkedIds.has(id)))
      const allSelected = eligible.length > 0 && selected.size === eligible.length
      const count = historyCount ?? state?.historyCount ?? 30

      async function submitSelection(ids) {
        if (busy) return
        setBusy(true)
        setStatus('')
        let added = 0
        try {
          for (let offset = 0; offset < ids.length; offset += 200) {
            const batch = ids.slice(offset, offset + 200)
            const result = await api('/douyin/select', {
              method: 'POST',
              body: JSON.stringify({ ids: batch }),
            })
            if (!result.ok) throw new Error(result.error || '抖音收藏操作失败')
            added += result.added
            setSelectedIds((previous) => previous.filter((id) => !batch.includes(id)))
          }
          setStatus(`已提交 ${added} 条视频。`)
        } catch (error) {
          setStatus(added ? `已提交 ${added} 条视频。其余未提交，${error.message}` : error.message)
        } finally {
          setBusy(false)
          refresh((value) => value + 1)
        }
      }

      const toggleChannel = (channel, enabled) => request('channels', { ...state.channels, [channel]: enabled })
      const accountError = DOUYIN_ACCOUNT_ERRORS[status] || DOUYIN_ACCOUNT_ERRORS[state?.error]
      const accountStatus = ['', 'error'].includes(authStatus) && accountError ? accountError : authStatus
      const panelMessage = (!DOUYIN_ACCOUNT_ERRORS[status] && status)
        || (!history && !state?.authError && !DOUYIN_ACCOUNT_ERRORS[state?.error] && state?.error)
      const edge = state?.edge
      const managedStatus = edge?.gate === 'login' ? '需要登录抖音'
        : edge?.gate === 'verification' ? '需要完成抖音验证'
          : !edge?.ready ? '专用 Edge 等待配对'
            : edge?.busy ? '正在采集视频'
              : edge?.running ? '专用 Edge 正在运行'
                : '按需启动 · 待命'
      const edgeStatus = edge?.error || (edge?.managed ? edge.browserError || managedStatus
        : edge?.connected ? 'Edge 助手已连接' : edge?.paired ? '等待 Edge 助手连接' : '尚未设置 Edge 助手')
      const settings = h('details', { className: 'lm-douyin-settings' },
          h('summary', { className: 'lm-btn lm-btn-quiet' }, '收藏设置', h(IconChevron, { size: 13 }),
            edge?.gate || edge?.error || edge?.browserError
              ? h('span', { className: 'lm-pill', 'data-tone': 'warn' }, edgeStatus) : null),
          h('div', { className: 'lm-douyin-settings-content' },
            h('div', { className: 'lm-douyin-actions', role: 'group', 'aria-label': '检查设置' },
              h('label', null, h('input', {
                type: 'checkbox', checked: Boolean(state?.enabled), disabled: busy || !state,
                onChange: (event) => request('enable', { enabled: event.target.checked }),
              }), '自动检查'),
              state ? h(DouyinSchedule, {
                key: `${state.mode}/${state.time}/${state.intervalMinutes}`, schedule: state, busy,
                onSave: (schedule) => request('schedule', schedule),
              }) : null),
            h('label', null, h('input', {
              type: 'checkbox', checked: Boolean(state?.autoGenerateTitle), disabled: busy || !state,
              onChange: (event) => request('title-settings', { autoGenerateTitle: event.target.checked }),
            }), '整理时为无标题作品自动生成标题'),
            state ? h('div', { className: 'lm-douyin-actions', role: 'group', 'aria-label': '提醒渠道' },
              h('span', null, '提醒渠道'),
              [['dsh', 'DSH'], ['feishu', '飞书私聊']].map(([channel, label]) => h('label', { key: channel },
                h('input', { type: 'checkbox', checked: Boolean(state.channels?.[channel]), disabled: busy,
                  onChange: (event) => toggleChannel(channel, event.target.checked),
                }), label))) : null,
            h('div', { className: 'lm-douyin-actions', role: 'group', 'aria-label': 'Edge 助手' },
              h('span', null, 'Edge 助手'),
              h('span', { className: 'lm-douyin-status' }, edgeStatus),
              edge?.supported ? button(edge.managed ? '重新配对专用 Edge' : '设置专用 Edge', () => request('edge-setup'), busy || edge.busy)
                : button(edge?.paired ? '重新配对 Edge' : '配对 Edge', () => request('edge-pair'), busy || !state),
              edge?.managed && edge.ready && !edge.running && (edge.gate || edge.browserError)
                ? button('打开专用 Edge', () => request('edge-open')) : null,
              edge?.managed && edge.running && !edge.busy && (!edge.ready || edge.gate)
                ? button('关闭专用 Edge', () => request('edge-close')) : null,
              edge?.paired ? button('断开 Edge', () => request('edge-unpair'), busy || edge.busy) : null),
            pairingInfo ? h('div', { className: 'lm-douyin-form' },
              extensionPath ? h('div', null,
                h('p', { className: 'lm-douyin-message' }, '在专用 Edge 的扩展页面开启「开发人员模式」，点「加载解压缩的扩展」，选中下方文件夹。在专用 Edge 登录抖音后，把配对信息粘贴到「抖音助手」。'),
                h('input', {
                  value: extensionPath, readOnly: true, 'aria-label': 'Edge 扩展文件夹',
                  onFocus: (event) => event.target.select(),
                })) : null,
              h('input', {
                value: pairingInfo, type: 'password', autoComplete: 'off', readOnly: true, 'aria-label': 'Edge 配对信息',
                onFocus: (event) => event.target.select(),
              }),
              button('复制配对信息', async () => {
                try {
                  await navigator.clipboard.writeText(pairingInfo)
                  setStatus('已复制配对信息')
                } catch {
                  setStatus('请选中配对信息并手动复制')
                }
              }),
              button('收起', () => setPairingInfo(''))) : null))

      return h('section', { className: 'lm-douyin-panel', 'aria-label': history ? '旧收藏' : '抖音收藏' },
        h('div', { className: 'lm-douyin-tools' },
          h('div', { className: 'lm-workbench-nav', role: 'group', 'aria-label': '收藏视图' },
            h('button', { type: 'button', className: 'lm-btn', 'aria-pressed': !history, disabled: busy,
              onClick: () => onHistoryChange(false) }, '收藏队列'),
            h('button', { type: 'button', className: 'lm-btn', 'aria-pressed': history, disabled: busy,
              onClick: () => onHistoryChange(true) }, '旧收藏')),
          history ? null : button('立即检查', () => request('check'))),
        h(DouyinAccount, { status: accountStatus, onStatus: onAuthStatus, onRefresh: refreshStatus }),
        history ? h('form', {
          className: 'lm-douyin-actions',
          onSubmit: (event) => {
            event.preventDefault()
            if (state?.moreHistory && !busy) request('recent', { count: Number(count) })
          },
        }, h('label', { className: 'lm-schedule-field' }, '每次加载',
          h('input', {
            type: 'number', min: 1, max: 30, step: 1, required: true,
            value: count, disabled: busy || !state, 'aria-label': '每次加载数量',
            onChange: (event) => setHistoryCount(event.target.value),
          }), '条'),
        h('button', { type: 'submit', className: 'lm-btn lm-btn-primary', disabled: busy || !state?.moreHistory },
          state?.moreHistory === false ? '已加载到末尾' : state?.historyStarted ? '继续加载' : '加载旧收藏'),
        state?.historyStarted ? button('从头补查', () => request('recent', { count: Number(count), restart: true })) : null,
        h('span', { className: 'lm-douyin-status' }, `已加载 ${items.length} 条`))
          : h(React.Fragment, null,
        h('form', {
          className: 'lm-douyin-form',
          onSubmit: (event) => { event.preventDefault(); if (query.trim()) process(query.trim()) },
        }, h('input', {
          value: query, placeholder: '粘贴抖音链接或输入收藏标题', 'aria-label': '抖音链接或收藏标题',
          maxLength: 1000, onChange: (event) => setQuery(event.target.value),
        }), h('button', { type: 'submit', className: 'lm-btn lm-btn-outline', disabled: busy || !query.trim() }, '整理视频')),
        settings,
        state?.notificationError ? h('p', { className: 'lm-douyin-message', role: 'status' }, state.notificationError) : null,
        candidates.length ? h('div', { className: 'lm-douyin-actions', 'aria-label': '选择作品' }, candidates.map((item) =>
          h('button', { key: item.id, type: 'button', className: 'lm-btn', disabled: busy, onClick: () => process(item.url) }, item.title))) : null),
        panelMessage ? h('p', { className: 'lm-douyin-message', role: 'status' }, panelMessage) : null,
        state ? h('div', { className: 'lm-douyin-actions lm-douyin-select', role: 'group', 'aria-label': '批量整理' },
          h('label', null, h('input', {
            type: 'checkbox', checked: allSelected, disabled: busy || !eligible.length,
            ref: (node) => { if (node) node.indeterminate = selected.size > 0 && !allSelected },
            onChange: (event) => setSelectedIds(event.target.checked ? eligible : []),
          }), history ? '全选已加载' : '全选待选'),
          h('button', { type: 'button', className: 'lm-btn lm-btn-primary',
            disabled: busy || !selected.size, onClick: () => submitSelection([...selected]) },
          selected.size ? `整理所选（${selected.size}）` : '整理所选'),
          items.some((item) => item.status === 'ignored')
            ? button(showIgnored ? '隐藏已忽略' : '显示已忽略', () => setShowIgnored(!showIgnored)) : null) : null,
        state && !items.length ? h('p', { className: 'lm-douyin-status' }, history ? '暂无已加载的旧收藏' : '暂无待选收藏或视频任务') : null,
        items.filter((item) => item.status !== 'ignored' || showIgnored).map((item) => h('div', { className: 'lm-douyin-row', key: item.id },
          item.status === 'candidate' ? h('input', {
            type: 'checkbox', checked: selected.has(item.id), disabled: busy, 'aria-label': `选择 ${item.title}`,
            onChange: (event) => {
              const checked = event.target.checked
              setSelectedIds((ids) => checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))
            },
          }) : null,
          h('div', { className: 'lm-douyin-row-text' },
            h('a', { href: item.url, target: '_blank', rel: 'noreferrer' }, item.title),
            item.untitled ? h('span', { className: 'lm-douyin-status' }, item.id) : null,
            h('div', null, h('span', { className: 'lm-pill',
              'data-tone': item.status === 'ready' ? 'ok' : item.status === 'candidate' ? 'warn' : item.status === 'failed' ? 'err' : 'muted' },
            DOUYIN_STATUS[item.status]), item.error ? h('span', { className: 'lm-douyin-status' }, ` · ${item.error}`) : null),
            item.minuteTitleError ? h('div', { className: 'lm-douyin-status' }, `妙记标题同步失败：${item.minuteTitleError}`) : null),
          editingTitle?.id === item.id ? h('form', {
            className: 'lm-douyin-form',
            onSubmit: (event) => {
              event.preventDefault()
              if (editingTitle.value.trim()) request('rename', { id: item.id, title: editingTitle.value })
            },
          }, h('input', {
            autoFocus: true, value: editingTitle.value, maxLength: 240, disabled: busy, 'aria-label': '作品标题',
            onChange: (event) => setEditingTitle({ id: item.id, value: event.target.value }),
          }), h('button', { type: 'submit', className: 'lm-btn', disabled: busy || !editingTitle.value.trim() }, '保存标题'),
          button('智能生成标题', () => request('suggest-title', { id: item.id })),
          button('取消', () => setEditingTitle(null)))
            : button('修改标题', () => setEditingTitle({ id: item.id, value: item.untitled ? '' : item.title })),
          item.status === 'candidate' ? button('整理', () => submitSelection([item.id])) : null,
          item.status === 'candidate' ? button('忽略', () => request('ignore', { ids: [item.id] })) : null,
          item.status === 'ignored' ? button('恢复待选', () => request('restore', { ids: [item.id] })) : null,
          item.canCheckTranscript ? button('检查转写', () => request('check-transcript', { id: item.id })) : null,
          item.minuteTitlePending ? button(item.minuteTitleError ? '重试同步标题' : '同步妙记标题',
            () => request('retry-minute-title', { id: item.id })) : null,
          item.minuteUrl ? h('a', { className: 'lm-btn', href: item.minuteUrl, target: '_blank', rel: 'noreferrer' }, '打开妙记') : null,
          item.noteUrl ? h('a', { className: 'lm-btn lm-btn-outline', href: item.noteUrl, target: '_blank', rel: 'noreferrer' }, '打开飞书笔记') : null,
          ['failed', 'needs_video'].includes(item.status) && !item.canCheckTranscript ? button('重试', () => process(item.url)) : null,
          item.status === 'confirm' && reconciling !== item.id ? button('核对结果', () => { setReconciling(item.id); setExisting('') }) : null,
          item.status === 'confirm' && reconciling === item.id ? h('form', {
            className: 'lm-douyin-form',
            onSubmit: (event) => {
              event.preventDefault()
              if (existing.trim()) request('reconcile', { id: item.id, existing: existing.trim() })
            },
          }, h('input', {
            value: existing, onChange: (event) => setExisting(event.target.value), maxLength: 1000,
            'aria-label': '已有飞书结果', placeholder: ({
              uploading: '已有云盘文件链接或标识',
              submitting: '已有飞书妙记链接',
              publishing_transcript: '已有飞书文字记录链接',
            })[item.pendingWrite] ?? '已有飞书笔记链接',
          }), h('button', { type: 'submit', className: 'lm-btn', disabled: busy || !existing.trim() }, '使用已有结果'),
          button('确认飞书未创建，重试', () => request('reconcile', { id: item.id, retry: true })),
          button('取消', () => setReconciling(''))) : null,
          item.status === 'needs_video' ? h('label', { className: 'lm-btn' }, '补充 MP4 视频',
            h('input', {
              type: 'file', accept: '.mp4,video/mp4', disabled: busy, 'aria-label': '补充 MP4 视频',
              onChange: (event) => {
                const file = event.target.files?.[0]
                if (file) request(`video?id=${encodeURIComponent(item.id)}`, undefined, file)
                event.target.value = ''
              },
            })) : null)))
    }

    function useDouyinBadge() {
      const [count, setCount] = useState(0)
      useEffect(() => {
        let active = true
        let request = 0
        const refresh = async () => {
          const current = ++request
          try {
            const result = await api('/douyin/badge')
            if (active && current === request && result.ok) setCount(result.count)
          } catch {}
        }
        void refresh()
        const source = typeof EventSource === 'undefined' ? null : new EventSource(`${API}/events`)
        source?.addEventListener('rev', (event) => {
          try {
            const { reason } = JSON.parse(event.data)
            if (reason === 'douyin' || reason === 'hello') void refresh()
          } catch {}
        })
        const timer = setInterval(refresh, 60_000)
        return () => { active = false; clearInterval(timer); source?.close() }
      }, [])
      return count
    }

    function WorkbenchMark({ size = 24, compact = false } = {}) {
      return h(Svg, { size, viewBox: compact ? '28 2 66 66' : '19 3 96 78' },
        h('g', { transform: 'translate(32 2) scale(2)' },
          h('path', { ...stroke, strokeWidth: 2, d: 'M15 3.2h4.9c.3 3.5 2.9 6.3 7.2 6.5v4.5c-3 0-5.3-1-7.2-2.4v8.8c0 5.8-4.1 9-9.8 9-5.3 0-8.4-3.1-8.4-7 0-4.4 3.6-7.5 8.7-7.5 1.8 0 3.4.3 4.6.9z' }),
          h('path', { ...stroke, strokeWidth: 1.7, d: 'M5.5 22.3c.5 0 1.1.2 1.8-.1 1.2-.6 1.4-2.8 2.5-2.8 1.3 0 1.6 5.3 3 5.3s1.8-3.4 3.5-3.3' })),
        h('g', { transform: compact ? 'translate(20 31) scale(.64 .47)' : undefined },
          h('path', { ...stroke, stroke: '#b6a48b', strokeWidth: 2.5,
            d: 'M22 75c10 0 14-5 24-5 8 0 12 3 19 3 9 0 14-4 23-4 6 0 10 2 15 3' }),
          h('g', { fill: '#a28c6d' },
            h('circle', { cx: 25, cy: 58, r: 2 }),
            h('circle', { cx: 100, cy: 53, r: 2.5 }),
            h('circle', { cx: 109, cy: 63, r: 1.5 }))))
    }

    function WorkbenchIcon() {
      const count = useDouyinBadge()
      return h('span', { style: { display: 'inline-flex', flex: 'none', position: 'relative' },
        title: count ? `${count} 条抖音收藏待选` : undefined },
      h(WorkbenchMark, { size: 16, compact: true }), count ? h('span', { style: { position: 'absolute', right: -2, top: -1, width: 7, height: 7,
        borderRadius: '50%', background: 'var(--lm-accent, #496ddd)' } }) : null)
    }

    function Panel() {
      ensureStyles()
      const douyinCount = useDouyinBadge()
      const [state, setState] = useState(null)
      const [showDouyin, setShowDouyin] = useState(false)
      const [showDouyinHistory, setShowDouyinHistory] = useState(false)
      const [listData, setListData] = useState({ items: [], archivedItems: [], total: 0, counts: null })
      const [selected, setSelected] = useState('')
      const [detail, setDetail] = useState(null)
      const [loadingDetail, setLoadingDetail] = useState(false)
      const [syncing, setSyncing] = useState(false)
      const [sending, setSending] = useState('')
      const [working, setWorking] = useState('')
      const [error, setError] = useState('')
      const [toast, setToast] = useState(null)
      const [undoFocused, setUndoFocused] = useState(false)
      const [archiveBusy, setArchiveBusy] = useState(false)
      const [tick, setTick] = useState(0)
      const [filter, setFilter] = useState('all')
      const [mobileDetail, setMobileDetail] = useState(false)
      // 一句话检索：输入 → 回车 → 下拉候选（不改动左侧列表的顺序）
      const [query, setQuery] = useState('')
      const [askOpen, setAskOpen] = useState(false)
      const [asking, setAsking] = useState(false)
      const [askHits, setAskHits] = useState([])
      const [askError, setAskError] = useState('')
      const [askedText, setAskedText] = useState('')
      const [askFocus, setAskFocus] = useState(false)
      const selectedRef = useRef('')
      const workingRef = useRef('')
      const sendingRef = useRef('')
      const syncingRef = useRef(false)
      const archiveBusyRef = useRef(false)
      const listRef = useRef(null)
      const detailScrollRef = useRef(null)
      const searchRef = useRef(null)
      const askRef = useRef(null)
      const askingRef = useRef(false)
      const rootRef = useRef(null)
      // 长连接是否活着：活着就不需要高频兜底轮询，断了退回 20 秒（老版本 Host 没
      // /events 时，行为与改动前完全一致）。
      const sseOpenRef = useRef(false)

      useEffect(() => {
        selectedRef.current = selected
      }, [selected])

      const pushToast = useCallback((tone, text) => {
        setUndoFocused(false)
        setToast({ tone, text, at: Date.now() })
      }, [])

      const applyList = useCallback((result) => {
        setListData((previous) => {
          if (result.rev != null && previous.rev > result.rev) return previous
          return {
            rev: result.rev,
            items: Array.isArray(result.items) ? result.items : [],
            archivedItems: Array.isArray(result.archivedItems) ? result.archivedItems : [],
            total: result.total || 0,
            counts: result.counts || null,
          }
        })
      }, [])

      // list + plugin state
      //
      // 数据变化由 Host 通过 /events（SSE）推一个版本号过来，只有 rev 变了才去读
      // /list + /state：推送保时效，长连接还活着时不做定时轮询（服务端每 25 秒
      // 一个心跳，连接死了浏览器立刻能发现）。连接不可用时退回 20 秒轮询，
      // 行为与改动前一致。
      //
      // load 放 ref 里，SSE 那条 effect 才不会因为 tick 变化反复重连。
      const loadRef = useRef(() => {})
      useEffect(() => {
        let alive = true

        function load() {
          // The list is the critical path; auth status runs against lark-cli and
          // can be slow, so it must not hold the list back.
          const listTask = api('/list')
            .then((listRes) => {
              if (!alive) return
              if (listRes?.ok) {
                applyList(listRes)
                setError('')
                setSelected((previous) => previous || (listRes.items?.[0]?.token ?? ''))
              } else {
                setError(listRes?.error || '读取列表失败')
              }
            })
            .catch((loadError) => {
              if (alive) setError(loadError.message)
            })
          const stateTask = api('/state')
            .then((stateRes) => {
              if (alive && stateRes?.ok !== false) setState(stateRes)
            })
            .catch(() => {})
          return Promise.allSettled([listTask, stateTask])
        }

        loadRef.current = load
        load()
        const timer = setInterval(() => {
          if (!sseOpenRef.current) loadRef.current()
        }, 20000)
        return () => {
          alive = false
          clearInterval(timer)
          if (loadRef.current === load) loadRef.current = () => {}
        }
      }, [tick, applyList])

      // 变化推送：只在挂载时建一条长连接，tick 变化（点同步、切筛选）不重连。
      useEffect(() => {
        let alive = true
        let source = null
        let retryTimer = null
        let lastRev = null
        let failures = 0

        function connect() {
          if (!alive || source) return
          if (typeof EventSource === 'undefined') return
          try {
            source = new EventSource(`${API}/events`)
          } catch {
            source = null
            return
          }
          source.addEventListener('open', () => {
            failures = 0
            sseOpenRef.current = true
            // 重连后不信任本地记的 rev：连接一建立服务端就会推首帧 rev，
            // 那帧会触发一次读，正好补上断线期间漏掉的更新。
            lastRev = null
          })
          source.addEventListener('rev', (event) => {
            let rev = null
            try {
              rev = JSON.parse(event.data)?.rev ?? null
            } catch {
              rev = null
            }
            if (rev === lastRev) return
            lastRev = rev
            loadRef.current()
          })
          source.addEventListener('error', () => {
            failures += 1
            sseOpenRef.current = false
            // 反复失败（老版本 Host 没这个路由 / 服务重启）就先放弃长连接，
            // 交给 20 秒兜底轮询，过一会儿再试，别每 3 秒重连一次打满日志。
            if (failures >= 3 && source) {
              source.close()
              source = null
              if (alive && !retryTimer) {
                retryTimer = setTimeout(() => {
                  retryTimer = null
                  connect()
                }, 60000)
              }
            }
          })
        }

        connect()
        return () => {
          alive = false
          if (retryTimer) clearTimeout(retryTimer)
          if (source) {
            source.close()
            source = null
          }
          sseOpenRef.current = false
        }
      }, [])

      // detail
      useEffect(() => {
        if (!selected) {
          setDetail(null)
          return undefined
        }
        let alive = true
        setLoadingDetail(true)
        setDetail((previous) => (previous?.item?.token === selected ? previous : null))
        api(`/item?token=${encodeURIComponent(selected)}`)
          .then((result) => {
            if (!alive) return
            if (result.ok) {
              setDetail(result)
              setError('')
            } else {
              setError(result.error || '读取详情失败')
            }
          })
          .catch((fetchError) => {
            if (alive) setError(fetchError.message)
          })
          .finally(() => {
            if (alive) setLoadingDetail(false)
          })
        return () => {
          alive = false
        }
      }, [selected, tick])

      // keep progress fresh while a record is being processed
      useEffect(() => {
        if (!working) return undefined
        const token = working
        let alive = true
        const timer = setInterval(async () => {
          try {
            const [detailRes, listRes] = await Promise.all([
              api(`/item?token=${encodeURIComponent(token)}`),
              api('/list'),
            ])
            if (!alive) return
            if (detailRes?.ok && selectedRef.current === token) setDetail(detailRes)
            if (listRes?.ok) applyList(listRes)
          } catch {}
        }, 2500)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [working, applyList])

      // toast auto dismiss
      useEffect(() => {
        if (!toast || (toast.undo && (undoFocused || archiveBusy))) return undefined
        const timer = setTimeout(() => setToast(null), toast.undo ? 10000 : 3800)
        return () => clearTimeout(timer)
      }, [toast, undoFocused, archiveBusy])

      // a new record starts reading from the top
      useEffect(() => {
        if (detailScrollRef.current) detailScrollRef.current.scrollTop = 0
      }, [selected])

      // a new filter starts from the top of the list
      useEffect(() => {
        if (listRef.current) listRef.current.scrollTop = 0
      }, [filter])

      // ⌘K 聚焦检索框 —— 只在面板是可见表面时生效
      useEffect(() => {
        function onKeyDown(event) {
          const root = rootRef.current
          if (!root || root.offsetParent === null) return
          if (!(event.metaKey || event.ctrlKey)) return
          if (event.key !== 'k' && event.key !== 'K') return
          event.preventDefault()
          searchRef.current?.focus()
          searchRef.current?.select?.()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [])

      // 点下拉以外的地方收起（用 mousedown，才能在点中候选项之前判断内外）
      useEffect(() => {
        if (!askOpen) return
        function onPointerDown(event) {
          if (askRef.current?.contains(event.target)) return
          setAskOpen(false)
        }
        document.addEventListener('mousedown', onPointerDown)
        return () => document.removeEventListener('mousedown', onPointerDown)
      }, [askOpen])

      const items = listData.items
      const archivedItems = listData.archivedItems
      const archivedTokens = useMemo(() => new Set(archivedItems.map((item) => item.token)), [archivedItems])
      const total = listData.total || items.length
      const counts = useMemo(() => {
        if (listData.counts && items.length >= total) {
          return {
            all: listData.counts.all ?? total,
            pending: listData.counts.pending ?? 0,
            ready: listData.counts.ready ?? 0,
            failed: listData.counts.failed ?? 0,
          }
        }
        const local = { all: items.length, pending: 0, ready: 0, failed: 0 }
        for (const item of items) {
          if (item.status === 'failed') local.failed += 1
          else if (item.status === 'ready') local.ready += 1
          else local.pending += 1
        }
        return local
      }, [listData, items, total])

      const matched = useMemo(() => {
        if (filter === 'archived') return archivedItems
        return items.filter((item) => {
          if (filter === 'pending' && !(isPending(item.status) || item.status === 'skipped')) return false
          if (filter === 'ready' && item.status !== 'ready') return false
          if (filter === 'failed' && item.status !== 'failed') return false
          return true
        })
      }, [items, archivedItems, filter])

      // 「全部」就是窗口内发现的全部记录（Host 已经按时间窗口过滤过），
      // 不再按条数分页；四个 Tab 只是在同一批记录上收敛。
      const visible = matched
      const grouped = useMemo(() => {
        const groups = []
        for (const item of visible) {
          const label = dayBucket(item.createTime)
          const last = groups[groups.length - 1]
          if (last && last.label === label) last.items.push(item)
          else groups.push({ label, items: [item] })
        }
        return groups
      }, [visible])

      // when narrowing the list, keep a visible selection
      useEffect(() => {
        if (visible.some((item) => item.token === selected)) return
        if (filter !== 'all' || !selected || archivedTokens.has(selected)) {
          setSelected(visible[0]?.token ?? '')
          setMobileDetail(false)
        }
      }, [filter, selected, visible, archivedTokens])

      const selectItem = useCallback((token) => {
        setSelected(token)
        setMobileDetail(true)
      }, [])

      /**
       * 一句话检索：回车才发（不是边打边搜）。一次调用 3–8 秒，输入即时触发
       * 只会排一串废请求。Host 侧对同一句话有 60 秒缓存，改一个字重回车也不亏。
       */
      const runAsk = useCallback(async (text) => {
        const question = String(text ?? '').trim()
        if (!question || askingRef.current) return
        askingRef.current = true
        setAsking(true)
        setAskError('')
        setAskHits([])
        setAskedText(question)
        setAskOpen(true)
        try {
          const result = await api('/search', { method: 'POST', body: JSON.stringify({ q: question }) })
          if (result?.ok === false) setAskError(result.error || '检索失败')
          else setAskHits(Array.isArray(result?.hits) ? result.hits : [])
        } catch (searchError) {
          setAskError(searchError?.message || '检索失败')
        } finally {
          askingRef.current = false
          setAsking(false)
        }
      }, [])

      // 选中候选：只切到那条记录，左侧列表仍按时间分组，顺序不动
      const pickHit = useCallback((hit) => {
        setAskOpen(false)
        setFilter('all')
        setSelected(hit.token)
        setMobileDetail(true)
      }, [])

      const onRowKeyDown = useCallback((event, item) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
        event.preventDefault()
        const index = visible.findIndex((row) => row.token === item.token)
        if (index < 0) return
        let nextIndex = index
        if (event.key === 'ArrowDown') nextIndex = Math.min(visible.length - 1, index + 1)
        if (event.key === 'ArrowUp') nextIndex = Math.max(0, index - 1)
        if (event.key === 'Home') nextIndex = 0
        if (event.key === 'End') nextIndex = visible.length - 1
        const next = visible[nextIndex]
        if (!next || next.token === item.token) return
        setSelected(next.token)
        requestAnimationFrame(() => {
          const node = document.getElementById(`lm-row-${next.token}`)
          node?.focus()
          node?.scrollIntoView({ block: 'nearest' })
        })
      }, [visible])

      const syncNow = useCallback(async () => {
        if (syncingRef.current) return
        syncingRef.current = true
        setSyncing(true)
        setError('')
        try {
          const result = await api('/sync', { method: 'POST', body: '{}' })
          if (!result.ok) {
            setError(result.error || '同步失败')
            pushToast('err', result.error || '同步失败')
          } else {
            pushToast('ok', result.added ? `同步完成，新增 ${result.added} 篇妙记` : '已是最新，无新增妙记')
          }
          setTick((value) => value + 1)
        } catch (syncError) {
          setError(syncError.message)
          pushToast('err', syncError.message)
        } finally {
          syncingRef.current = false
          setSyncing(false)
        }
      }, [pushToast])

      const changeArchive = useCallback(async (token, archived) => {
        if (archiveBusyRef.current) return
        archiveBusyRef.current = true
        setArchiveBusy(true)
        try {
          const result = await api('/library/archive', { method: 'POST', body: JSON.stringify({ token, archived }) })
          if (!result?.ok) throw new Error(result?.error === 'unknown route'
            ? '请重新加载「收藏出土」插件后再试。'
            : result?.error || '笔记库同步失败，请重试。')
          setDetail(null)
          setAskOpen(false)
          setAskHits([])
          setTick((value) => value + 1)
          setUndoFocused(false)
          setToast({
            tone: 'ok',
            text: archived ? '已移出笔记库，飞书文档已保留' : '已恢复到笔记库',
            undo: archived ? () => changeArchive(token, false) : undefined,
          })
        } catch (archiveError) {
          pushToast('err', archiveError.message)
        } finally {
          archiveBusyRef.current = false
          setArchiveBusy(false)
        }
      }, [pushToast])

      const runProcess = useCallback(async ({ existing, retryWrite } = {}) => {
        const token = selectedRef.current
        if (!token || workingRef.current) return
        workingRef.current = token
        setWorking(token)
        setError('')
        setListData((previous) => ({
          ...previous,
          items: previous.items.map((row) => (row.token === token ? { ...row, status: 'fetching' } : row)),
        }))
        setDetail((previous) => (
          previous && previous.item?.token === token
            ? { ...previous, item: { ...previous.item, status: 'fetching' } }
            : previous
        ))
        try {
          const result = await api('/process', { method: 'POST', body: JSON.stringify({ token, existing, retryWrite }) })
          if (!result.ok) {
            setError(result.error || '处理失败')
            pushToast('err', result.error || '处理失败')
          } else if (result.skipped) {
            pushToast('warn', '逐字稿太短，已跳过这条妙记')
          } else {
            pushToast('ok', result.record?.transcriptDocUrl ? '内容纪要和文字记录已写入飞书' : '纪要已就绪')
          }
          setTick((value) => value + 1)
        } catch (processError) {
          setError(processError.message)
          pushToast('err', processError.message)
        } finally {
          workingRef.current = ''
          setWorking('')
        }
      }, [pushToast])

      const sendToChat = useCallback(async (token) => {
        if (sendingRef.current) return
        sendingRef.current = token
        setSending(token)
        try {
          const exported = await api('/export', { method: 'POST', body: JSON.stringify({ token }) })
          if (!exported?.ok) {
            const message = String(exported?.error || '导出会议文件失败')
            // 典型的「客户端已更新、Host 还是旧进程」：旧版没有这个路由
            if (message.includes('unknown route')) throw new Error('DSH 还在运行旧版插件（Host 半没有热更新），重启 DSH 后再试')
            throw new Error(message)
          }
          trace('exported', `${exported.summaryName} / ${exported.transcriptName} / ${exported.transcriptChars} chars`)
          const [summaryBlob, transcriptBlob] = await Promise.all([
            fetchExportFile(token, 'summary'),
            fetchExportFile(token, 'transcript'),
          ])
          trace('downloaded', `${summaryBlob.size} + ${transcriptBlob.size} bytes`)
          const files = [
            new File([summaryBlob], exported.summaryName, { type: 'text/markdown' }),
            new File([transcriptBlob], exported.transcriptName, { type: 'text/markdown' }),
          ]
          await openMeetingChat(files, exported.prompt)
          trace('done', 'ok')
          pushToast('ok', '已在新会话里放好两份附件，补上你的问题就能发')
        } catch (error) {
          trace('error', error?.message || String(error))
          pushToast('err', error?.message || '发送到对话失败')
        } finally {
          sendingRef.current = ''
          setSending('')
        }
      }, [pushToast])

      const copyTranscript = useCallback(async (text) => {
        // 详情里的正文，或调用方刚拉回来的正文（拉取后详情还没刷新时用得上）
        const raw = (typeof text === 'string' && text) || detail?.transcript || ''
        if (!raw) {
          pushToast('warn', '本地没有留存逐字稿')
          return
        }
        try {
          await navigator.clipboard.writeText(raw)
          pushToast('ok', '逐字稿已复制')
        } catch {
          pushToast('err', '复制失败，请手动选择文本复制')
        }
      }, [detail, pushToast])

      // 按需拉逐字稿：只在详情里点开「逐字稿」时触发，不会进同步循环。
      // 拉完 setTick 让详情重新读一次，之后的渲染路径和本机整理的记录完全一致。
      const loadTranscript = useCallback(async (token) => {
        const result = await api('/transcript', {
          method: 'POST',
          body: JSON.stringify({ token }),
        })
        if (!result?.ok) throw new Error(result?.error || '读取逐字稿失败')
        setTick((value) => value + 1)
        return result.transcript || ''
      }, [])

      const auth = state?.auth
      // 登录正常时不展示身份（名字/绿点属噪音）；失效才提示一句，原因放 tooltip
      const authBroken = auth ? auth.ok === false : false
      const authTitle = !auth
        ? '正在读取 lark-cli 登录状态'
        : auth.ok
          ? [auth.name, remainingText(auth.expiresAt)].filter(Boolean).join(' · ')
          : (auth.message || '请在终端运行 lark-cli auth login 重新登录')
      const syncText = syncLabel(state?.lastSync)
      // 同步中不并列旧时间，避免「同步中 · 45 秒前」这种自相矛盾的组合
      const syncBadge = !state || syncing ? '' : (state.lastError ? '上次失败' : 'tick')

      // 加宽规则：聚焦、下拉展开、或已经写了超过 12 个字（长问题失焦也不塌）
      const askWide = askFocus || askOpen || query.trim().length > 12

      function renderDrops() {
        if (asking) {
          return h('div', { className: 'lm-drops' },
            h('div', { className: 'lm-drop-head' },
              h('span', null, '正在理解你的问题…'),
              h('span', null, `${askedText.length} 字`)),
            h('div', { className: 'lm-skel-wrap' },
              h('div', { className: 'lm-skel', style: { width: '72%' } }),
              h('div', { className: 'lm-skel', style: { width: '54%' } }),
              h('div', { className: 'lm-skel', style: { width: '63%' } })))
        }
        if (askError) {
          return h('div', { className: 'lm-drops' },
            h('div', { className: 'lm-drop-empty' },
              h('b', null, '这次没问出去。'),
              h('span', { className: 'lm-drop-hint' }, askError)))
        }
        const currentHits = askHits.filter((hit) => !archivedTokens.has(hit.token))
        if (currentHits.length) {
          return h('div', { className: 'lm-drops' },
            h('div', { className: 'lm-drop-head' },
              h('span', null, `${currentHits.length} 条最相关`),
              h('span', null, '点击查看')),
            currentHits.map((hit, index) => h('div', {
              key: hit.token,
              className: 'lm-hit',
              role: 'button',
              tabIndex: 0,
              onClick: () => pickHit(hit),
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  pickHit(hit)
                }
              },
            },
            h('span', { className: 'lm-hit-rank' }, String(index + 1)),
            h('div', { className: 'lm-hit-main' },
              h('div', { className: 'lm-hit-title' }, hit.title),
              hit.why ? h('div', { className: 'lm-hit-why' }, hit.why) : null,
              h('div', { className: 'lm-hit-meta' },
                [hit.source === 'douyin' ? '抖音' : '', hit.when, hit.minutes ? `${hit.minutes} 分钟` : ''].filter(Boolean).join(' · '))))))
        }
        return h('div', { className: 'lm-drops' },
          h('div', { className: 'lm-drop-empty' },
            h('b', null, '没找到相关的妙记。'),
            h('span', { className: 'lm-drop-hint' }, '换个说法试试：带上「哪天」或者「谁在里面」。'),
            h('span', { className: 'lm-drop-hint' }, '也可以打开某条记录，用「发送到对话」细问。')))
      }

      const showEmpty = !items.length && !error
      const selectedItem = visible.find((item) => item.token === selected)
        ?? (filter === 'all' && !archivedTokens.has(selected) && detail?.item?.token === selected && !detail.item.archived
          ? detail.item : null)
      const visibleDetail = selectedItem && detail?.item?.token === selected
        ? { ...detail, item: { ...detail.item, archived: selectedItem.archived } } : null
      const narrowDetail = mobileDetail && Boolean(selectedItem)

      const workbenchHeader = h('header', { className: 'lm-head' },
        h('div', { className: 'lm-brand' },
          h('span', { className: 'lm-brand-mark' }, h(WorkbenchMark, { size: 34 })),
          h('div', { className: 'lm-brand-text' },
            h('span', { className: 'lm-brand-title' }, WORKBENCH_NAME))),
        h('nav', { className: 'lm-workbench-nav', 'aria-label': WORKBENCH_NAME },
          h('button', { type: 'button', className: 'lm-btn', 'aria-pressed': !showDouyin,
            onClick: () => setShowDouyin(false) }, '笔记库'),
          h('button', { type: 'button', className: 'lm-btn', 'aria-pressed': showDouyin,
            onClick: () => setShowDouyin(true) },
          douyinCount ? `抖音收藏 · ${douyinCount} 待选` : '抖音收藏')),
        h(NoteModelSettings),
        showDouyin ? null : h(React.Fragment, null,
        h('div', { className: 'lm-head-spacer' }),
        h('div', {
          ref: askRef,
          className: cx('lm-search', askWide && 'is-wide'),
        },
        h('span', {
          className: 'lm-search-icon',
          // 原来这里是 <label>，点图标能聚焦；换成 div 后补一次，别丢掉这个手感
          onMouseDown: (event) => {
            event.preventDefault()
            searchRef.current?.focus()
          },
        }, h(IconSearch, { size: 14 })),
        h('input', {
          ref: searchRef,
          type: 'search',
          value: query,
          maxLength: 300,
          autoComplete: 'off',
          spellCheck: false,
          placeholder: askWide ? '输入主题或笔记标题' : '搜索妙记和视频笔记',
          'aria-label': '搜索妙记和视频笔记',
          title: '用一句话描述你想找的会议或视频笔记',
          onFocus: () => setAskFocus(true),
          onBlur: () => setAskFocus(false),
          onChange: (event) => {
            const next = event.target.value
            setQuery(next)
            if (!next.trim()) {
              setAskOpen(false)
              setAskHits([])
              setAskError('')
            }
          },
          onKeyDown: (event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              runAsk(query)
              return
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              setQuery('')
              setAskOpen(false)
              setAskHits([])
              setAskError('')
              return
            }
          },
        }),
        query.length > 120
          ? h('span', { className: 'lm-search-count' }, `${query.length}/300`)
          : null,
        askOpen
          ? renderDrops()
          : h('span', { className: 'lm-kbd' }, '⌘K')),
        h(IndexEntry),
        h('button', {
          type: 'button',
          className: cx('lm-btn', 'lm-btn-quiet', 'lm-sync', state?.lastError ? 'lm-sync-failed' : null),
          onClick: syncNow,
          disabled: syncing,
          // 状态和动作放在同一个控件上：失败时这里就是「重试同步」
          title: syncing
            ? '正在同步…'
            : state?.lastError
              ? `上次同步失败：${state.lastError}\n点击重试`
              : state?.lastWarning
                ? `${state.lastWarning}\n点击再同步一次`
                : `立即同步（${syncText}）`,
          'aria-label': state?.lastError ? '重试同步' : '立即同步',
        },
        syncing
          ? h(IconSpinner, { size: 14, className: 'lm-spin' })
          : state?.lastError
            ? h(IconAlert, { size: 14 })
            : h(IconRefresh, { size: 14 }),
        h('span', { className: 'lm-btn-label' }, syncing ? '同步中' : state?.lastError ? '重试同步' : '同步'),
        syncBadge === 'tick'
          ? h(SyncBadge, {
            lastSync: state.lastSync,
            tone: state?.lastWarning ? 'warn' : 'muted',
          })
          : syncBadge
            ? h('span', {
              className: 'lm-tool-meta lm-sync-state',
              'data-tone': 'err',
            }, `· ${syncBadge}`)
            : null),
        state?.pollIntervalSec ? h(SyncSettings, {
          seconds: state.pollIntervalSec,
          onSaved: (pollIntervalSec) => {
            setState((previous) => ({ ...previous, pollIntervalSec }))
            pushToast('ok', `飞书每 ${pollIntervalSec} 秒同步一次`)
          },
        }) : null,
        authBroken
          ? h('span', { className: 'lm-auth-warn', title: authTitle },
            h(IconAlert, { size: 12 }), '登录失效')
          : null))

      if (showDouyin) return h('div', { className: 'lm-root', ref: rootRef },
        workbenchHeader,
        h('div', { className: 'lm-body' },
          h(DouyinPanel, { key: showDouyinHistory ? 'history' : 'current',
            rev: state?.rev, history: showDouyinHistory, onHistoryChange: setShowDouyinHistory,
          })))

      return h('div', {
        ref: rootRef,
        className: 'lm-root',
        'data-mobile-detail': narrowDetail ? 'true' : 'false',
      },
      workbenchHeader,
      error
        ? h('div', { className: 'lm-banner', 'data-tone': auth?.ok === false ? 'warn' : undefined },
          h('span', { className: 'lm-banner-icon' }, h(IconAlert, { size: 15 })),
          h('div', { className: 'lm-banner-body' },
            h('div', { className: 'lm-banner-title' }, auth?.ok === false ? '飞书登录已失效' : '操作没有完成'),
            h('div', { className: 'lm-banner-text' }, error),
            auth?.ok === false
              ? h('div', { className: 'lm-banner-text' }, '在终端运行 lark-cli auth login 完成登录，然后点“重试”。')
              : null),
          h('div', { className: 'lm-banner-actions' },
            h('button', {
              type: 'button',
              className: 'lm-btn',
              onClick: () => setTick((value) => value + 1),
            }, '重试'),
            h('button', {
              type: 'button',
              className: 'lm-btn lm-icon-btn',
              title: '忽略',
              'aria-label': '忽略这条错误',
              onClick: () => setError(''),
            }, h(IconX, { size: 13 }))))
        : null,
      h('div', { className: 'lm-body' },
        h('aside', { className: 'lm-list-pane' },
          h('div', { className: 'lm-list-head' },
            h('div', { className: 'lm-tabs', role: 'tablist', 'aria-label': '按状态筛选' },
              FILTERS.map((entry, index) => h('button', {
                key: entry.id,
                type: 'button',
                role: 'tab',
                className: 'lm-tab',
                'aria-selected': filter === entry.id ? 'true' : 'false',
                tabIndex: filter === entry.id ? 0 : -1,
                onClick: () => setFilter(entry.id),
                onKeyDown: (event) => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                  event.preventDefault()
                  const step = event.key === 'ArrowRight' ? 1 : -1
                  const next = FILTERS[(index + step + FILTERS.length) % FILTERS.length]
                  setFilter(next.id)
                  requestAnimationFrame(() => {
                    const tabs = rootRef.current?.querySelectorAll('.lm-tab') ?? []
                    const target = tabs[FILTERS.findIndex((item) => item.id === next.id)]
                    target?.focus()
                  })
                },
              }, entry.label, h('span', { className: 'lm-tab-count' }, String(entry.id === 'archived' ? archivedItems.length : counts[entry.id] ?? 0)))))),
          h('div', { className: 'lm-list-scroll', ref: listRef },
            !state && !items.length
              ? h(SkeletonList)
              : visible.length
                ? grouped.map((group) => h(React.Fragment, { key: group.label },
                  h('div', { className: 'lm-ghead' }, group.label),
                  group.items.map((item) => h(ListRow, {
                    key: item.token,
                    item,
                    selected: item.token === selected,
                    onSelect: selectItem,
                    onKeyDown: onRowKeyDown,
                  }))))
                : error && !items.length
                  ? h(EmptyState, {
                    title: '暂时读不到妙记',
                    desc: auth?.ok === false
                      ? '飞书登录已失效。在终端运行 lark-cli auth login 后，点上方「重试」。'
                      : '列表读取失败，通常是 lark-cli 短暂异常。点上方「重试」再试一次。',
                    icon: h(IconAlert, { size: 21 }),
                    actions: h('button', {
                      type: 'button',
                      className: 'lm-btn lm-btn-primary',
                      onClick: () => setTick((value) => value + 1),
                    }, h(IconRefresh, { size: 14 }), '重试'),
                  })
                  : filter === 'archived'
                    ? h(EmptyState, { title: '还没有移出的笔记' })
                    : showEmpty
                    ? h(EmptyState, {
                      title: '还没有笔记',
                      desc: '从「抖音收藏」整理视频，或同步飞书妙记。',
                      icon: h(IconInbox, { size: 21 }),
                      actions: h('button', {
                        type: 'button',
                        className: 'lm-btn lm-btn-primary',
                        onClick: syncNow,
                        disabled: syncing,
                      }, h(IconRefresh, { size: 14, className: syncing ? 'lm-spin' : undefined }), '立即同步'),
                      steps: [
                        h('span', { key: 'a' }, '手机录音'),
                        h(IconChevron, { key: 's1', size: 12 }),
                        h('span', { key: 'b' }, '自动整理'),
                        h(IconChevron, { key: 's2', size: 12 }),
                        h('span', { key: 'c' }, '飞书文档'),
                      ],
                    })
                    : h(EmptyState, {
                      title: '这个分组还是空的',
                      desc: '切换到「全部」查看其他笔记。',
                      actions: h('button', {
                        type: 'button',
                        className: 'lm-btn lm-btn-primary',
                        onClick: () => setFilter('all'),
                      }, '查看全部'),
                    })),
          // 只在筛选时给个计数；索引入口统一放在顶部（同一个文档，别放两处）
          filter !== 'all'
            ? h('div', { className: 'lm-list-foot' },
              h('span', null, `筛选 ${matched.length} 篇`))
            : null),
        h(Detail, {
          detail: visibleDetail,
          state,
          emptyList: !items.length,
          filteredEmpty: filter !== 'all' && !visible.length,
          loading: !state || Boolean(selectedItem && loadingDetail),
          working,
          busyAny: Boolean(working),
          onProcess: runProcess,
          onSendToChat: sendToChat,
          sending,
          onReload: () => setTick((value) => value + 1),
          onBack: () => setMobileDetail(false),
          onCopyTranscript: copyTranscript,
          onLoadTranscript: loadTranscript,
          onArchive: changeArchive,
          archiveBusy,
          scrollRef: detailScrollRef,
        })),
      toast ? h(Toast, { toast, busy: archiveBusy, onUndoFocus: setUndoFocused }) : null)
    }

    // ------------------------------------------------------- send to chat
    // 把「总结 + 逐字稿」两份 md 附件放进一个**新会话**，并预填提示词（不自动发送）。
    // 会话/附件/输入框都是 DSH 客户端服务：不同版本的方法名可能有差异，全部做了兜底探测。

    // 出问题时有据可查：每一步上报到 Host 的 client-trace.log
    function trace(step, detail) {
      try {
        fetch(`${API}/trace`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ step, detail: typeof detail === 'string' ? detail : JSON.stringify(detail ?? '') }),
        }).catch(() => {})
      } catch {}
    }

    function currentWorkspaceId() {
      try {
        const uiWorkspace = pluginCtx?.get('uiWorkspace')
        const sessions = pluginCtx?.get('sessions')
        const workspaces = pluginCtx?.get('workspaces')
        const currentId = uiWorkspace?.selection?.getSnapshot?.()?.sessionId
          ?? uiWorkspace?.current?.getSnapshot?.()?.sessionId
        const summary = currentId ? sessions?.list?.getSnapshot?.()?.byId?.[currentId] : undefined
        const items = workspaces?.list?.getSnapshot?.()?.items ?? []
        const match = (summary?.cwd ? items.find((item) => item.path === summary.cwd) : undefined) ?? items[0]
        return match?.workspaceId ?? ''
      } catch {
        return ''
      }
    }

    function readMainSessionId() {
      try {
        const ref = pluginCtx?.get('uiWorkspace')?.mainReference
        if (ref?.sessionId) return ref.sessionId
      } catch {}
      try {
        const binding = pluginCtx?.get('uiSession')?.current?.getSnapshot?.()
        if (binding?.sessionId) return binding.sessionId
      } catch {}
      return ''
    }

    /**
     * 等「新会话成为当前会话」。注意 DSH 可能复用当前这个空白会话（id 不变），
     * 所以除了看 id 变化，也接受「当前会话的草稿里已经出现我们的提示词」。
     */
    function waitForTargetSession(previousId, marker, timeoutMs = 12000) {
      return new Promise((resolve) => {
        const started = Date.now()
        const attempt = () => {
          const current = readMainSessionId()
          if (current && current !== previousId) return resolve(current)
          if (current) {
            try {
              const binding = pluginCtx?.get('sessions')?.binding?.(current)
              const shell = binding ? pluginCtx?.get('conversation')?.input?.shellFor?.(binding) : undefined
              if (shell?.projection?.clipboardText?.includes(marker)) return resolve(current)
            } catch {}
          }
          if (Date.now() - started >= timeoutMs) return resolve('')
          setTimeout(attempt, 150)
        }
        attempt()
      })
    }

    /**
     * 新会话 + 两份附件 + 预填提示词。
     * 走 DSH 自己的 startSession 通道（它会新建/复用 blank、切过去、并把 prompt 写进
     * 真实挂载的输入框），不再自己 new 一个游离的 shell——那样切过去会被空草稿覆盖。
     */
    async function openMeetingChat(files, prompt) {
      const uiWorkspace = pluginCtx?.get('uiWorkspace')
      const conversation = pluginCtx?.get('conversation')
      const sessions = pluginCtx?.get('sessions')
      if (!uiWorkspace || !conversation) throw new Error('当前 DSH 版本没有会话服务，无法新建会话')
      if (typeof uiWorkspace.startSession !== 'function') throw new Error('当前 DSH 版本不支持新建会话')

      const workspaceId = currentWorkspaceId() || undefined
      const previousId = readMainSessionId()
      trace('start', `${workspaceId || '(current)'} prev=${previousId || '(none)'}`)

      uiWorkspace.startSession(workspaceId, { prompt, whenDraftExists: 'replace' })
      const sessionId = await waitForTargetSession(previousId, '我需要你')
      trace('session', sessionId || 'timeout')
      if (!sessionId) throw new Error('新会话没有打开（导航超时），请再试一次')

      // 导航刚完成时 binding 可能还没挂上，等一小会儿
      let binding
      for (let i = 0; i < 40 && !binding; i += 1) {
        binding = sessions?.binding?.(sessionId)
        if (!binding) await new Promise((resolve) => setTimeout(resolve, 150))
      }
      const shell = binding ? conversation.input?.shellFor?.(binding) : undefined
      trace('shell', shell ? 'ready' : 'missing')

      if (files.length) {
        const drafts = conversation.createDrafts(sessionId, files, true)
        trace('drafts', drafts.map((draft) => `${draft.file?.name}:${draft.id}`).join(','))
        if (!shell || typeof shell.addAttachments !== 'function') {
          conversation.releaseDraftAttachments?.(drafts)
          throw new Error('新会话的输入框没有就绪，附件没能挂上')
        }
        const added = shell.addAttachments(drafts.map((draft) => draft.id))
        trace('addAttachments', added)
        if (!added) {
          conversation.releaseDraftAttachments?.(drafts)
          throw new Error('附件没有挂上输入框（会话正在发送或锁定）')
        }
      }

      // prompt 已由 startSession 写进草稿；这里只做兜底校验
      await new Promise((resolve) => setTimeout(resolve, 400))
      try {
        const text = shell?.projection?.clipboardText ?? ''
        if (!text.includes('我需要你')) {
          shell?.setDraft?.(prompt)
          trace('setDraft-retry', `${prompt.length} chars`)
        }
      } catch (error) {
        trace('verify-failed', error?.message ?? String(error))
      }
      return sessionId
    }

    async function fetchExportFile(token, kind) {
      const response = await fetch(`${API}/export-file?token=${encodeURIComponent(token)}&kind=${kind}`)
      if (!response.ok) throw new Error(`${kind === 'summary' ? '总结' : '逐字稿'}下载失败（${response.status}）`)
      return response.blob()
    }

    // 单个注册点失败不能拖垮整个客户端入口：DSH 认为必需入口未激活时会整体中断
    // web boot，连界面都打不开。注册失败时退回 slots.inject 生命周期方式，再失败就只记日志。
    function contribute(ctx, declaration, component, what) {
      const register = () => ctx.slots.register(declaration, component)
      try {
        return register()
      } catch (error) {
        console.error(`[unearthed-favorites] 注册${what}失败：`, error)
      }
      try {
        if (typeof ctx.slots.inject === 'function') return ctx.slots.inject(declaration.name, register)
      } catch (error) {
        console.error(`[unearthed-favorites] 以 inject 方式注册${what}也失败：`, error)
      }
      return undefined
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        pluginCtx = ctx
        try {
          ensureStyles()
        } catch (error) {
          console.error('[unearthed-favorites] 注入样式失败：', error)
        }
        try {
          fetch(`${API}/client-alive`, { method: 'POST' }).catch(() => {})
        } catch {}
        contribute(ctx, { name: 'sidebar.panellist', id: 'unearthed-favorites', order: 20, label: () => WORKBENCH_NAME }, WorkbenchIcon, '侧边栏入口')
        contribute(ctx, { name: 'main', key: 'unearthed-favorites' }, Panel, '主面板')
      },
    }
  },
})
