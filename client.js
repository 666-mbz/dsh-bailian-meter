window.__ModuleLoader__.load({
  id: 'dsh-bailian-meter',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'bailian-meter'
    const PANEL_ID = 'bailian-cost'
    const CAL_KEY = 'dsh-bailian-meter:calibration'
    const STATS_URL = new URL('/api/bailian-meter/stats', window.location.origin).href
    const REFRESH_MS = 5_000

    const ZH = {
      panel: '百炼花费',
    }
    const EN = {
      panel: 'Bailian Cost',
    }

    function pad(n) {
      return String(n).padStart(2, '0')
    }

    function fmtMoney(value) {
      const n = Number(value)
      if (!Number.isFinite(n)) return '¥—'
      if (Math.abs(n) < 0.0001) return '¥0.00'
      return `¥${n.toFixed(2)}`
    }

    function fmtMoneyCompact(value) {
      const n = Number(value)
      if (!Number.isFinite(n) || n === 0) return '¥0'
      if (Math.abs(n) < 0.01) return `¥${n.toFixed(3)}`
      return `¥${n.toFixed(2)}`
    }

    function fmtTokens(value) {
      const n = Number(value) || 0
      if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
      if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
      if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
      return String(Math.round(n))
    }

    function fmtPct(value) {
      const n = Number(value) || 0
      return `${(n * 100).toFixed(1)}%`
    }

    function formatWhen(ts) {
      const n = Number(ts) || 0
      if (!n) return '—'
      const d = new Date(n)
      const now = new Date()
      if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`
      return `${d.getMonth() + 1}/${d.getDate()}`
    }

    function formatDateTime(ts) {
      const d = new Date(Number(ts) || Date.now())
      return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    }

    function readCalibration() {
      try {
        const raw = window.localStorage.getItem(CAL_KEY)
        if (!raw) return null
        const value = JSON.parse(raw)
        if (value && Number.isFinite(value.balance) && Number.isFinite(value.total)) return value
      } catch {
        // localStorage 不可用时退回未校准状态。
      }
      return null
    }

    function PanelIcon({ size = 20 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': true,
        },
        h('circle', { cx: 12, cy: 12, r: 8.4, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', {
          d: 'M9.1 8.4 12 12.2l2.9-3.8M12 12.2v4M9.6 13.6h4.8',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function RefreshIcon({ className = '' }) {
      return h(
        'svg',
        { viewBox: '0 0 24 24', fill: 'none', className, 'aria-hidden': true },
        h('path', {
          d: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function Stat({ label, value, hint }) {
      return h(
        'div',
        { className: 'blm-stat' },
        h('div', { className: 'blm-stat-label' }, label),
        h('div', { className: 'blm-stat-value' }, value),
        h('div', { className: 'blm-stat-hint' }, hint),
      )
    }

    function Card({ title, meta, children }) {
      return h(
        'section',
        { className: 'blm-card' },
        h(
          'div',
          { className: 'blm-card-head' },
          h('h2', { className: 'blm-card-title' }, title),
          meta ? h('span', { className: 'blm-card-meta' }, meta) : null,
        ),
        children,
      )
    }

    function FootItem({ label, value, hint }) {
      return h(
        'div',
        { className: 'blm-foot-item', title: hint || undefined },
        h('span', null, label),
        h('strong', null, value),
      )
    }

    function Empty({ children }) {
      return h('div', { className: 'blm-empty' }, children)
    }

    // 打开费用面板后，Conversation 主视图会卸载，retainedBy.mainView 归零。
    // 这时回退到最近更新的会话，保证“本对话”仍然指向刚才那一轮对话。
    function selectCurrentSession(state) {
      const byId = (state && state.byId) || {}
      let retainedId
      let latest
      for (const session of Object.values(byId)) {
        if (!session) continue
        if (retainedId === undefined && ((session.retainedBy && session.retainedBy.mainView) || 0) > 0) {
          retainedId = session.id
        }
        if (!latest || (session.updatedAt || 0) > (latest.updatedAt || 0)) {
          latest = session
        }
      }
      if (retainedId !== undefined) return retainedId
      return latest ? latest.id : undefined
    }

    const CSS = `
.blm-page {
  --blm-radius: 16px;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  font-size: 13.5px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.blm-page *, .blm-page *::before, .blm-page *::after { box-sizing: border-box; }
.blm-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 20px 26px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.blm-heading { display: flex; align-items: center; gap: 11px; min-width: 0; }
.blm-mark {
  width: 36px; height: 36px; flex: 0 0 auto;
  display: grid; place-items: center;
  border-radius: 11px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-brand-primary);
}
.blm-head-text { min-width: 0; }
.blm-kicker {
  font-size: 10px; font-weight: 600; letter-spacing: .11em;
  color: var(--dsw-alias-label-secondary); text-transform: uppercase;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.blm-title {
  margin: 2px 0 0; font-size: 20px; line-height: 1.2;
  font-weight: 650; letter-spacing: -.03em;
}
.blm-head-sub {
  margin-top: 4px; font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.blm-head-actions { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.blm-period {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 9px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px; white-space: nowrap;
}
.blm-period-dot {
  width: 5px; height: 5px; border-radius: 50%;
  background: var(--dsw-alias-state-warn-primary);
}
.blm-period.is-off { color: var(--dsw-alias-state-success-primary); }
.blm-period.is-off .blm-period-dot { background: var(--dsw-alias-state-success-primary); }
.blm-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 31px; padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px;
  cursor: pointer;
  transition: background .15s ease, border-color .15s ease, transform .1s ease;
}
.blm-btn:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.blm-btn:active { transform: scale(.97); }
.blm-btn:disabled { opacity: .55; cursor: default; }
.blm-btn svg { width: 14px; height: 14px; }
.blm-spin { animation: blm-spin .9s linear infinite; }
@keyframes blm-spin { to { transform: rotate(360deg); } }
.blm-scroll {
  flex: 1 1 auto; min-height: 0;
  overflow-y: auto; overscroll-behavior: contain;
  padding: 20px 26px 36px;
}
.blm-inner {
  width: 100%; max-width: 900px; margin: 0 auto;
  display: flex; flex-direction: column; gap: 14px;
}
.blm-alert {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 11px 13px;
  border: 1px solid var(--dsw-alias-state-error-primary);
  border-radius: 11px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}
.blm-alert-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.blm-alert-text strong { color: var(--dsw-alias-state-error-primary); font-size: 11.5px; }
.blm-alert-text span { color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.blm-hero {
  position: relative; overflow: hidden;
  padding: 20px 22px 18px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 18px;
  background: linear-gradient(135deg, var(--dsw-alias-bg-layer-1), var(--dsw-alias-bg-layer-2));
}
.blm-hero::after {
  content: ""; position: absolute; pointer-events: none;
  width: 190px; height: 190px; right: -70px; top: -100px;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
  opacity: .08;
  filter: blur(10px);
}
.blm-hero-top { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.blm-eyebrow { font-size: 12px; font-weight: 550; color: var(--dsw-alias-label-secondary); letter-spacing: .01em; }
.blm-tag {
  padding: 3px 8px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-secondary);
  font-size: 10px; white-space: nowrap;
}
.blm-hero-value {
  position: relative;
  margin-top: 7px;
  font-size: 38px; line-height: 1.08; font-weight: 680;
  letter-spacing: -.045em;
  font-variant-numeric: tabular-nums;
}
.blm-hero-sub {
  position: relative;
  margin-top: 6px;
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px;
  font-size: 11.5px; color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.blm-over { color: var(--dsw-alias-state-error-primary); }
.blm-progress {
  position: relative;
  height: 7px; margin-top: 14px;
  overflow: hidden; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
}
.blm-progress-fill {
  height: 100%; border-radius: inherit;
  background: linear-gradient(90deg, var(--dsw-alias-brand-primary), var(--dsw-alias-state-success-primary));
  transition: width .35s ease;
}
.blm-hero-foot {
  position: relative;
  display: grid; grid-template-columns: repeat(3, 1fr);
  margin-top: 16px; padding-top: 14px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.blm-foot-item {
  display: flex; flex-direction: column; gap: 3px;
  padding: 0 14px;
  border-left: 1px solid var(--dsw-alias-border-l1);
  min-width: 0;
}
.blm-foot-item:first-child { padding-left: 0; border-left: 0; }
.blm-foot-item span { font-size: 10px; color: var(--dsw-alias-label-secondary); }
.blm-foot-item strong {
  font-size: 14px; font-weight: 620;
  font-variant-numeric: tabular-nums; letter-spacing: -.01em;
  white-space: nowrap;
}
.blm-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.blm-stat {
  min-width: 0; padding: 12px 13px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 13px;
  background: var(--dsw-alias-bg-layer-1);
}
.blm-stat-label {
  font-size: 10.5px; color: var(--dsw-alias-label-secondary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.blm-stat-value {
  margin-top: 5px;
  font-size: 17px; font-weight: 650; letter-spacing: -.025em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.blm-stat-hint {
  margin-top: 3px;
  font-size: 9.5px; color: var(--dsw-alias-label-secondary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.blm-card {
  padding: 16px 18px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--blm-radius);
  background: var(--dsw-alias-bg-layer-1);
}
.blm-card-head {
  display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
  margin-bottom: 12px;
}
.blm-card-title { margin: 0; font-size: 13px; font-weight: 620; letter-spacing: -.01em; }
.blm-card-meta { font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.blm-bars {
  display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px;
  height: 112px; padding-top: 4px;
  align-items: end;
}
.blm-bar-col {
  display: flex; flex-direction: column; align-items: center; justify-content: flex-end;
  height: 100%; min-width: 0; gap: 4px;
}
.blm-bar-amount {
  font-size: 8.5px; color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums; white-space: nowrap;
  line-height: 1.1;
}
.blm-bar-track {
  width: 100%; max-width: 30px; flex: 1;
  min-height: 44px;
  display: flex; align-items: flex-end;
  border-radius: 6px; overflow: hidden;
  background: var(--dsw-alias-bg-layer-2);
}
.blm-bar-fill {
  width: 100%; min-height: 3px;
  border-radius: 6px;
  background: var(--dsw-alias-brand-primary);
  opacity: .55;
  transition: height .35s ease;
}
.blm-bar-fill.is-today { opacity: 1; }
.blm-bar-label { font-size: 9.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.blm-list { display: flex; flex-direction: column; }
.blm-row {
  display: flex; align-items: center; gap: 9px;
  padding: 9px 0;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.blm-row:first-child { border-top: 0; padding-top: 0; }
.blm-row:last-child { padding-bottom: 0; }
.blm-dot {
  width: 6px; height: 6px; flex: 0 0 auto;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
}
.blm-row-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.blm-row-title {
  display: flex; align-items: center; gap: 6px;
  font-size: 12.5px; font-weight: 560;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.blm-row-sub {
  font-size: 10px; color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.blm-row-value {
  flex: 0 0 auto;
  font-size: 12.5px; font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.blm-badge {
  flex: 0 0 auto;
  padding: 1px 5px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 9px; font-weight: 500;
}
.blm-badge.is-current {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-overlay);
}
.blm-session {
  display: flex; align-items: center; gap: 9px;
  width: calc(100% + 16px);
  margin: 0 -8px; padding: 10px 8px;
  border: 0; border-top: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: transparent;
  color: inherit; font: inherit; text-align: left;
  cursor: pointer;
  transition: background .15s ease;
}
.blm-session:first-child { border-top: 0; padding-top: 4px; }
.blm-session:hover { background: var(--dsw-alias-bg-layer-2); }
.blm-session:hover .blm-row-title { color: var(--dsw-alias-brand-primary); }
.blm-session-icon {
  width: 28px; height: 28px; flex: 0 0 auto;
  display: grid; place-items: center;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-brand-primary);
  font-size: 11px; font-weight: 650;
}
.blm-cal-note { margin: 0 0 10px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); line-height: 1.55; }
.blm-cal-form { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.blm-input {
  display: flex; align-items: center; gap: 6px;
  height: 34px; padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.blm-input:focus-within { border-color: var(--dsw-alias-brand-primary); }
.blm-input input {
  width: 118px;
  border: 0; outline: 0; padding: 0;
  background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.blm-input input::placeholder { color: var(--dsw-alias-label-secondary); }
.blm-primary {
  height: 34px; padding: 0 13px;
  border: 1px solid var(--dsw-alias-brand-primary);
  border-radius: 9px;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
  font: inherit; font-size: 12px; font-weight: 600;
  cursor: pointer;
  transition: opacity .15s ease, transform .1s ease;
}
.blm-primary:hover { opacity: .9; }
.blm-primary:active { transform: scale(.97); }
.blm-primary:disabled { opacity: .45; cursor: default; }
.blm-cal-error { margin-top: 8px; font-size: 11px; color: var(--dsw-alias-state-error-primary); }
.blm-cal-state { margin-top: 9px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.blm-link {
  border: 0; padding: 0; background: none;
  color: var(--dsw-alias-brand-primary);
  font: inherit; font-size: 11.5px;
  cursor: pointer; text-decoration: none;
}
.blm-link:hover { text-decoration: underline; }
.blm-console { display: inline-block; margin-top: 10px; }
.blm-empty { padding: 8px 0 4px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.blm-loading {
  display: flex; align-items: center; justify-content: center; gap: 9px;
  min-height: 300px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.blm-spinner {
  width: 15px; height: 15px;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: blm-spin .8s linear infinite;
}
.blm-foot {
  display: flex; flex-wrap: wrap; gap: 4px 14px;
  padding: 2px 2px 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 9.5px;
}
.blm-foot span { white-space: nowrap; }
@media (max-width: 760px) {
  .blm-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 560px) {
  .blm-head { padding: 15px 14px 13px; }
  .blm-title { font-size: 18px; }
  .blm-head-sub { display: none; }
  .blm-head-actions { gap: 6px; }
  .blm-mark { width: 33px; height: 33px; }
  .blm-scroll { padding: 14px 14px 30px; }
  .blm-hero { padding: 17px 16px 15px; border-radius: 15px; }
  .blm-hero-value { font-size: 33px; }
  .blm-hero-foot { margin-top: 14px; padding-top: 12px; }
  .blm-foot-item { padding: 0 9px; }
  .blm-foot-item strong { font-size: 12.5px; }
  .blm-card { padding: 14px; border-radius: 14px; }
  .blm-bars { gap: 5px; height: 104px; }
  .blm-bar-amount { font-size: 8px; }
  .blm-bar-label { font-size: 9px; }
  .blm-btn { height: 30px; padding: 0 8px; }
}
@media (max-width: 390px) {
  .blm-btn-label { display: none; }
  .blm-period { padding: 4px 7px; }
  .blm-grid { gap: 8px; }
  .blm-stat { padding: 10px 11px; }
  .blm-stat-value { font-size: 15.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .blm-page *, .blm-page *::before, .blm-page *::after {
    transition: none !important;
    animation: none !important;
  }
}
`

    return {
      // uiWorkspace 不是所有 Harness 版本都有；不硬注入，跳转时再可选获取。
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(
          () =>
            ctx.locale.register(NS, {
              zh: ZH,
              en: EN,
            }),
          'bailian-meter: locale',
        )

        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-plugin', 'dsh-bailian-meter')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => style.remove()
        }, 'bailian-meter: styles')

        const t = ctx.locale.bind(NS)

        function openSession(id) {
          try {
            const workspace = ctx.get('uiWorkspace') || ctx.uiWorkspace
            if (workspace && typeof workspace.openSession === 'function') {
              workspace.openSession(id)
              return
            }
          } catch {
            // 面板仍可正常显示，只是不能跳转。
          }
          try {
            ctx.layout.selectPanel('conversation')
          } catch {
            // 没有会话面板时保持当前页面。
          }
        }

        function Page(props) {
          const [data, setData] = React.useState(null)
          const [error, setError] = React.useState('')
          const [busy, setBusy] = React.useState(false)
          const [cal, setCal] = React.useState(readCalibration)
          const [calInput, setCalInput] = React.useState('')
          const [calError, setCalError] = React.useState('')
          const mounted = React.useRef(true)

          const load = React.useCallback(async (manual) => {
            if (manual) setBusy(true)
            try {
              const url = manual ? `${STATS_URL}?refresh=1` : STATS_URL
              const response = await fetch(url, { cache: 'no-store' })
              if (!response.ok) {
                let detail = ''
                try {
                  const body = await response.json()
                  detail = body && body.error ? String(body.error) : ''
                } catch {
                  // 非 JSON 错误响应，退回状态码说明。
                }
                if (!detail && response.status === 401) detail = '会话鉴权失败，请刷新 DSH 页面后重试'
                if (!detail && response.status === 404) detail = '统计接口未注册，请确认插件已在当前 profile 启用并重启'
                throw new Error(detail || `HTTP ${response.status}`)
              }
              const next = await response.json()
              if (!mounted.current) return
              setData(next)
              setError('')
            } catch (err) {
              if (!mounted.current) return
              setError(String((err && err.message) || err))
            } finally {
              if (manual && mounted.current) setBusy(false)
            }
          }, [])

          React.useEffect(() => {
            mounted.current = true
            void load(false)
            const timer = window.setInterval(() => {
              if (document.visibilityState !== 'hidden') void load(false)
            }, REFRESH_MS)
            const onVisible = () => {
              if (document.visibilityState === 'visible') void load(false)
            }
            document.addEventListener('visibilitychange', onVisible)
            return () => {
              mounted.current = false
              window.clearInterval(timer)
              document.removeEventListener('visibilitychange', onVisible)
            }
          }, [load])

          // 老版桌面端可能没有 useSessions；此时退回「最近计费会话」，至少不显示 0。
          const useSessions = typeof props.useSessions === 'function' ? props.useSessions : () => undefined
          const currentId = useSessions(selectCurrentSession)
          const sessionList = data && Array.isArray(data.sessions) ? data.sessions : []
          const current = sessionList.find((session) => session.id === currentId) || null
          const recent = !currentId && sessionList.length ? sessionList[0] : null

          const totals = (data && data.totals) || {
            cost: 0, tokens: 0, input: 0, cache: 0, output: 0,
            calls: 0, turns: 0, sessions: 0, meteredSessions: 0,
            cacheSaved: 0, cacheRate: 0,
          }
          const budget = Number(data && data.budget) || 300
          const totalCost = Number(totals.cost) || 0
          const calibrated = !!cal
          let remainingRaw = calibrated
            ? cal.balance - (totalCost - cal.total)
            : budget - totalCost
          if (calibrated) remainingRaw = Math.min(remainingRaw, cal.balance)
          const remaining = Math.max(0, remainingRaw)
          const used = Math.max(0, budget - remaining)
          const over = Math.max(0, -remainingRaw)
          const remainPct = Math.max(0, Math.min(100, (remaining / budget) * 100))
          const todayCost = Number(data && data.today && data.today.cost) || 0
          const days = (data && Array.isArray(data.days)) ? data.days : []
          const last7Cost = days.reduce((sum, day) => sum + (Number(day.cost) || 0), 0)
          const models = (data && Array.isArray(data.models)) ? data.models : []
          const sessions = sessionList
          const focus = current || recent
          const sessionCost = Number(focus && focus.cost) || 0
          const currentTitle = current
            ? current.title
            : recent
              ? `${recent.title}（最近）`
              : '当前对话'
          const offpeak = !!(data && data.pricing && data.pricing.offpeak)
          const periodLabel = data && data.pricing ? data.pricing.label : '按闲时/忙时计价'

          const maxDay = Math.max(0.000001, ...days.map((day) => Number(day.cost) || 0))

          function applyCalibration(event) {
            event.preventDefault()
            const cleaned = calInput.replace(/[^0-9.]/g, '')
            const value = Number(cleaned)
            if (!cleaned || !Number.isFinite(value) || value < 0) {
              setCalError('请输入 0 或正数金额')
              return
            }
            const next = { balance: value, total: totalCost, at: Date.now() }
            try {
              window.localStorage.setItem(CAL_KEY, JSON.stringify(next))
            } catch {
              // 存不了也先在当前页面生效。
            }
            setCal(next)
            setCalInput('')
            setCalError('')
          }

          function clearCalibration() {
            try {
              window.localStorage.removeItem(CAL_KEY)
            } catch {
              // ignore
            }
            setCal(null)
            setCalInput('')
            setCalError('')
          }

          const header = h(
            'header',
            { className: 'blm-head' },
            h(
              'div',
              { className: 'blm-heading' },
              h('div', { className: 'blm-mark' }, h(PanelIcon, { size: 18 })),
              h(
                'div',
                { className: 'blm-head-text' },
                h('div', { className: 'blm-kicker' }, '阿里云百炼 · 学生券'),
                h('h1', { className: 'blm-title' }, '百炼花费'),
                h(
                  'div',
                  { className: 'blm-head-sub' },
                  data ? `更新于 ${data.updated} · 每 5 秒自动同步` : '正在读取会话账本…',
                ),
              ),
            ),
            h(
              'div',
              { className: 'blm-head-actions' },
              h(
                'span',
                { className: `blm-period${offpeak ? ' is-off' : ''}` },
                h('span', { className: 'blm-period-dot' }),
                periodLabel,
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'blm-btn',
                  onClick: () => load(true),
                  disabled: busy,
                  'aria-label': '立即刷新',
                  title: '立即刷新',
                },
                h(RefreshIcon, { className: busy ? 'blm-spin' : '' }),
                h('span', { className: 'blm-btn-label' }, '刷新'),
              ),
            ),
          )

          if (!data) {
            return h(
              'section',
              { className: 'blm-page' },
              header,
              h(
                'div',
                { className: 'blm-scroll' },
                h(
                  'div',
                  { className: 'blm-inner' },
                  error
                    ? h(
                        'div',
                        { className: 'blm-alert' },
                        h(
                          'div',
                          { className: 'blm-alert-text' },
                          h('strong', null, '读取失败'),
                          h('span', null, error),
                        ),
                        h(
                          'button',
                          { type: 'button', className: 'blm-btn', onClick: () => load(true) },
                          '重试',
                        ),
                      )
                    : null,
                  h(
                    'div',
                    { className: 'blm-loading' },
                    h('span', { className: 'blm-spinner' }),
                    h('span', null, '正在读取会话账本…'),
                  ),
                ),
              ),
            )
          }

          return h(
            'section',
            { className: 'blm-page' },
            header,
            h(
              'div',
              { className: 'blm-scroll' },
              h(
                'div',
                { className: 'blm-inner' },
                error
                  ? h(
                      'div',
                      { className: 'blm-alert' },
                      h(
                        'div',
                        { className: 'blm-alert-text' },
                        h('strong', null, '刷新失败，显示上次数据'),
                        h('span', null, error),
                      ),
                      h(
                        'button',
                        { type: 'button', className: 'blm-btn', onClick: () => load(true) },
                        '重试',
                      ),
                    )
                  : null,

                h(
                  'section',
                  { className: 'blm-hero' },
                  h(
                    'div',
                    { className: 'blm-hero-top' },
                    h('span', { className: 'blm-eyebrow' }, calibrated ? '预计剩余额度 · 已校准' : '预计剩余额度'),
                    h(
                      'span',
                      { className: 'blm-tag' },
                      calibrated ? `${fmtMoney(cal.balance)} 基准` : `${fmtMoney(budget)} 学生券`,
                    ),
                  ),
                  h('div', { className: 'blm-hero-value' }, fmtMoney(remaining)),
                  h(
                    'div',
                    { className: 'blm-hero-sub' },
                    h('span', null, calibrated ? `余额折算已用 ${fmtMoney(used)}` : `已用 ${fmtMoney(used)}`),
                    h('span', null, '·'),
                    h('span', null, `券面值 ${fmtMoney(budget)}`),
                    over > 0 ? h('span', { className: 'blm-over' }, ` · 超出 ${fmtMoney(over)}`) : null,
                  ),
                  h(
                    'div',
                    { className: 'blm-progress' },
                    h('div', {
                      className: 'blm-progress-fill',
                      style: { width: `${remainPct.toFixed(2)}%` },
                    }),
                  ),
                  h(
                    'div',
                    { className: 'blm-hero-foot' },
                    h(FootItem, { label: '本对话', value: fmtMoney(sessionCost), hint: currentTitle }),
                    h(FootItem, { label: '今日', value: fmtMoney(todayCost) }),
                    h(FootItem, { label: '近 7 天', value: fmtMoney(last7Cost) }),
                  ),
                ),

                totals.calls === 0
                  ? h(
                      'div',
                      { className: 'blm-card' },
                      h(Empty, null, '还没有百炼渠道的用量。用 qwen-token-plan 模型聊一轮后，这里会自动出现。'),
                    )
                  : null,

                h(
                  'div',
                  { className: 'blm-grid' },
                  h(Stat, {
                    label: '累计花费',
                    value: fmtMoney(totals.cost),
                    hint: `${totals.calls} 次调用 · ${totals.meteredSessions || 0} 个计费对话`,
                  }),
                  h(Stat, {
                    label: '累计 tokens',
                    value: fmtTokens(totals.tokens),
                    hint: `输入 ${fmtTokens(totals.input)} · 输出 ${fmtTokens(totals.output)}`,
                  }),
                  h(Stat, {
                    label: '缓存命中率',
                    value: fmtPct(totals.cacheRate),
                    hint: `缓存读 ${fmtTokens(totals.cache)}`,
                  }),
                  h(Stat, {
                    label: '缓存节省',
                    value: fmtMoney(totals.cacheSaved),
                    hint: '相比全部未命中',
                  }),
                ),

                h(
                  Card,
                  { title: '近 7 天花费', meta: fmtMoney(last7Cost) },
                  h(
                    'div',
                    { className: 'blm-bars' },
                    days.map((day) => {
                      const cost = Number(day.cost) || 0
                      const height = cost > 0 ? Math.max(3, (cost / maxDay) * 100) : 2
                      return h(
                        'div',
                        { className: 'blm-bar-col', key: day.key },
                        h('span', { className: 'blm-bar-amount' }, cost > 0 ? fmtMoneyCompact(cost) : ''),
                        h(
                          'div',
                          { className: 'blm-bar-track', title: `${day.label} ${fmtMoney(cost)}` },
                          h('div', {
                            className: `blm-bar-fill${day.isToday ? ' is-today' : ''}`,
                            style: { height: `${height}%` },
                          }),
                        ),
                        h('span', { className: 'blm-bar-label' }, day.label),
                      )
                    }),
                  ),
                ),

                h(
                  Card,
                  { title: '按模型', meta: `${models.length} 个` },
                  models.length
                    ? h(
                        'div',
                        { className: 'blm-list' },
                        models.map((model, index) =>
                          h(
                            'div',
                            { className: 'blm-row', key: `${model.provider}:${model.model}` },
                            h('span', {
                              className: 'blm-dot',
                              style: { opacity: Math.max(0.35, 1 - index * 0.13) },
                            }),
                            h(
                              'div',
                              { className: 'blm-row-main' },
                              h(
                                'div',
                                { className: 'blm-row-title' },
                                model.model || '未知模型',
                                model.exact === false ? h('span', { className: 'blm-badge' }, '估算') : null,
                              ),
                              h(
                                'div',
                                { className: 'blm-row-sub' },
                                `${model.provider || '百炼'} · ${fmtTokens(model.tokens)} · ${fmtPct(model.share)}`,
                              ),
                            ),
                            h('span', { className: 'blm-row-value' }, fmtMoney(model.cost)),
                          ),
                        ),
                      )
                    : h(Empty, null, '还没有百炼模型的用量'),
                ),

                h(
                  Card,
                  { title: '最近计费对话', meta: `${totals.meteredSessions || 0} 个` },
                  sessions.length
                    ? sessions.map((session) =>
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'blm-session',
                            key: session.id,
                            onClick: () => openSession(session.id),
                            title: session.title || '未命名对话',
                          },
                          h(
                            'span',
                            { className: 'blm-session-icon' },
                            (session.title || '对').slice(0, 1),
                          ),
                          h(
                            'span',
                            { className: 'blm-row-main' },
                            h(
                              'span',
                              { className: 'blm-row-title' },
                              session.id === currentId
                                ? h('span', { className: 'blm-badge is-current' }, '当前')
                                : null,
                              session.title || '未命名对话',
                            ),
                            h(
                              'span',
                              { className: 'blm-row-sub' },
                              `${formatWhen(session.lastTs)} · ${session.calls} 次 · ${fmtTokens(session.tokens)}`,
                            ),
                          ),
                          h('span', { className: 'blm-row-value' }, fmtMoney(session.cost)),
                        ),
                      )
                    : h(Empty, null, '还没有计费对话'),
                ),

                h(
                  'section',
                  { className: 'blm-card blm-cal' },
                  h(
                    'div',
                    { className: 'blm-card-head' },
                    h('h2', { className: 'blm-card-title' }, '校准真实余额'),
                    calibrated
                      ? h(
                          'button',
                          { type: 'button', className: 'blm-link', onClick: clearCalibration },
                          '清除校准',
                        )
                      : null,
                  ),
                  h(
                    'p',
                    { className: 'blm-cal-note' },
                    '百炼没有公开的个人余额接口。填入控制台显示的实际余额，之后按新增用量继续扣减。',
                  ),
                  h(
                    'form',
                    { className: 'blm-cal-form', onSubmit: applyCalibration },
                    h(
                      'label',
                      { className: 'blm-input' },
                      h('span', null, '¥'),
                      h('input', {
                        value: calInput,
                        onChange: (event) => setCalInput(event.target.value),
                        inputMode: 'decimal',
                        placeholder: '例如 287.50',
                        'aria-label': '真实余额',
                      }),
                    ),
                    h(
                      'button',
                      { type: 'submit', className: 'blm-primary', disabled: !calInput.trim() },
                      '应用校准',
                    ),
                  ),
                  calError ? h('div', { className: 'blm-cal-error' }, calError) : null,
                  h(
                    'div',
                    { className: 'blm-cal-state' },
                    calibrated
                      ? `已校准 ${fmtMoney(cal.balance)} · ${formatDateTime(cal.at)} · 当时累计 ${fmtMoney(cal.total)}`
                      : `未校准，按 ${fmtMoney(budget)} 券面值估算`,
                  ),
                  h(
                    'a',
                    {
                      className: 'blm-link blm-console',
                      href: 'https://bailian.console.aliyun.com/',
                      target: '_blank',
                      rel: 'noreferrer',
                    },
                    '打开百炼控制台 →',
                  ),
                ),

                h(
                  'footer',
                  { className: 'blm-foot' },
                  h('span', null, '仅统计 qwen-token-plan / bailian / dashscope 渠道'),
                  h('span', null, '按百炼刊例价估算 · 闲时 22:00–08:00'),
                  h('span', null, `最后同步 ${data.updated}`),
                ),
              ),
            ),
          )
        }

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
            },
            Page,
          ),
        )

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 10,
              label: () => t('panel'),
              locale: NS,
            },
            PanelIcon,
          ),
        )
      },
    }
  },
})