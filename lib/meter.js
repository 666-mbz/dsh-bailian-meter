// 百炼花费账本：从 DSH 本地会话日志里汇总 qwen-token-plan 渠道的 token 用量，
// 按百炼刊例价估算花费。全部离线完成，不读取任何密钥，也不访问网络。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as zlib from 'node:zlib'

const HOUR = 3600_000
const DAY = 24 * HOUR
const BJ = 8 * HOUR
const DEFAULT_BUDGET = 300
const SCAN_MIN_MS = 1_200
const MAX_SESSIONS = 60
const MAX_MODELS = 12

// 元 / 百万 token；数组下标 0 = 闲时（22:00–08:00），1 = 忙时。
// 来源：百炼模型页「模型价格」的 DeepSeek 档位。
const PRICES = [
  { match: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', hit: [0.02, 0.04], miss: [1, 2], out: [4, 8] },
  { match: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash', hit: [0.02, 0.04], miss: [1, 2], out: [4, 8] },
  { match: 'deepseek-flash', name: 'DeepSeek Flash', hit: [0.02, 0.04], miss: [1, 2], out: [4, 8] },
  { match: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', hit: [0.45, 0.9], miss: [4.5, 9], out: [13.5, 27] },
]
const FALLBACK = {
  name: '默认（V4.1 Flash 价）',
  hit: [0.02, 0.04],
  miss: [1, 2],
  out: [4, 8],
  exact: false,
}

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function priceFor(model) {
  const m = String(model || '').toLowerCase()
  for (const p of PRICES) {
    if (m.includes(p.match)) return { ...p, exact: true }
  }
  return { ...FALLBACK }
}

export function isOffPeak(ts) {
  const h = new Date(ts + BJ).getUTCHours()
  return h >= 22 || h < 8
}

function dayKey(ts) {
  return new Date(ts + BJ).toISOString().slice(0, 10)
}

function dayLabel(ts) {
  const d = new Date(ts + BJ)
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`
}

function clock(ts) {
  const d = new Date(ts + BJ)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
}

function isMetered(provider) {
  const p = String(provider || '').toLowerCase()
  return p.startsWith('qwen-token-plan') || p.includes('bailian') || p.includes('dashscope')
}

function cleanTitle(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n')
}

function isJunkText(text) {
  const s = text.trim()
  return (
    s.startsWith('<system-reminder>') ||
    s.startsWith('<available_skills>') ||
    s.startsWith('Current runtime context.') ||
    s.startsWith('Time sampled') ||
    s.startsWith('The following instructions are ACTIVE')
  )
}

function makeRecord(sid, data, time, seq) {
  const u = data && data.usage
  if (!u || typeof u !== 'object') return null
  const src = (data.message && data.message.source) || {}
  if (!isMetered(src.provider)) return null

  const reported = u.reported || {}
  const inp = num(u.inputTokens != null ? u.inputTokens : reported.inputTokens)
  const cache = num(u.cacheReadTokens != null ? u.cacheReadTokens : reported.cacheReadTokens)
  const out = num(u.outputTokens != null ? u.outputTokens : reported.outputTokens)
  const cw = num(u.cacheWriteTokens != null ? u.cacheWriteTokens : reported.cacheWriteTokens)
  if (!inp && !cache && !out && !cw) return null

  let ts = num(time)
  if (ts > 0 && ts < 1e12) ts *= 1000
  if (!ts) ts = Date.now()

  const model = String(src.model || '')
  const price = priceFor(model)
  const slot = isOffPeak(ts) ? 0 : 1
  const cost =
    (cache / 1e6) * price.hit[slot] +
    ((inp + cw) / 1e6) * price.miss[slot] +
    (out / 1e6) * price.out[slot]
  const saved = Math.max(0, (cache / 1e6) * (price.miss[slot] - price.hit[slot]))

  return {
    key: `${sid}|${num(seq) || `${num(data.turn)}-${num(data.step)}-${ts}`}`,
    sid,
    turn: num(data.turn),
    step: num(data.step),
    seq: num(seq),
    ts,
    model,
    provider: String(src.provider || ''),
    inp: inp + cw,
    cache,
    out,
    cw,
    tokens: inp + cache + out + cw,
    cost,
    saved,
    exact: price.exact,
    priceName: price.name,
  }
}

function walkLogs(dir, out = []) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const ent of entries) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walkLogs(p, out)
    else if (ent.isFile() && /^session\.v\d+\.jsonl\.zstd$/.test(ent.name)) out.push(p)
  }
  return out
}

function sessionIdOf(file) {
  return path.basename(path.dirname(file))
}

function parseSelection(data) {
  const d = data || {}
  const provider =
    (typeof d.provider === 'string' && d.provider) ||
    (d.model && typeof d.model.provider === 'string' && d.model.provider) ||
    ''
  const model =
    (typeof d.model === 'string' && d.model) ||
    (d.model && typeof d.model.model === 'string' && d.model.model) ||
    ''
  return { provider, model }
}

function parseLog(file) {
  const sid = sessionIdOf(file)
  const meta = {
    id: sid,
    title: '',
    fallbackTitle: '',
    cwd: '',
    createdAt: 0,
    lastTs: 0,
    provider: '',
    model: '',
  }
  const records = []

  let buf
  try {
    buf = fs.readFileSync(file)
  } catch {
    return { records, meta }
  }
  if (typeof zlib.zstdDecompressSync !== 'function') {
    throw new Error('当前 Node.js 不支持 zstd 解压；请升级到 Node 22.15+（推荐 24）')
  }
  let text
  try {
    text = zlib.zstdDecompressSync(buf).toString('utf8')
  } catch {
    return { records, meta }
  }

  for (const line of text.split('\n')) {
    if (!line) continue
    let e
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (!e || typeof e !== 'object') continue

    if (e.type === 'session') {
      if (e.id != null && String(e.id)) meta.id = String(e.id)
      if (e.cwd) meta.cwd = String(e.cwd)
      if (e.createdAt) meta.createdAt = num(e.createdAt)
      continue
    }

    const ts = num(e.time)
    if (ts > meta.lastTs) meta.lastTs = ts
    const data = e.data || {}

    if (e.type === 'session/title') {
      const title = cleanTitle(data.title || data.name)
      if (title) meta.title = title
    } else if (e.type === 'user/message') {
      if (!meta.fallbackTitle && data.source && data.source.kind === 'user') {
        const text = textOf(data.content)
        if (text && !isJunkText(text)) meta.fallbackTitle = cleanTitle(text).slice(0, 60)
      }
    } else if (e.type === 'model/selection') {
      const sel = parseSelection(data)
      if (isMetered(sel.provider)) {
        if (sel.provider) meta.provider = sel.provider
        if (sel.model) meta.model = sel.model
      }
    } else if (e.type === 'assistant/message') {
      const src = (data.message && data.message.source) || {}
      if (isMetered(src.provider)) {
        if (src.provider) meta.provider = String(src.provider)
        if (src.model) meta.model = String(src.model)
      }
      const rec = makeRecord(meta.id, data, ts, e.seq)
      if (rec) {
        records.push(rec)
        if (rec.ts > meta.lastTs) meta.lastTs = rec.ts
      }
    }
  }

  return { records, meta }
}

function mergeMeta(a, b) {
  if (!a) return b ? { ...b } : null
  if (!b) return a
  return {
    id: a.id || b.id,
    title: b.title || a.title,
    fallbackTitle: b.fallbackTitle || a.fallbackTitle,
    cwd: a.cwd || b.cwd,
    createdAt: a.createdAt || b.createdAt,
    lastTs: Math.max(a.lastTs || 0, b.lastTs || 0),
    provider: b.provider || a.provider,
    model: b.model || a.model,
  }
}

export function createMeter(options = {}) {
  const home = options.home || process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const sessionsDir = path.join(home, 'sessions')

  const cache = new Map() // file -> { sig, records, meta }
  const live = new Map() // record key -> record
  const liveMeta = new Map() // session id -> latest live metadata

  let base = []
  let logKeys = new Set()
  let metaById = new Map()
  let lastScan = 0
  let version = 0

  function ensureLiveMeta(sid) {
    let meta = liveMeta.get(sid)
    if (!meta) {
      meta = { id: sid, title: '', fallbackTitle: '', cwd: '', createdAt: 0, lastTs: 0, provider: '', model: '' }
      liveMeta.set(sid, meta)
    }
    return meta
  }

  function scan(force = false) {
    const now = Date.now()
    if (!force && now - lastScan < SCAN_MIN_MS) return
    lastScan = now

    const files = walkLogs(sessionsDir)
    const alive = new Set(files)
    const records = []
    const keys = new Set()
    const metas = new Map()
    let changed = false

    for (const file of files) {
      let st
      try {
        st = fs.statSync(file)
      } catch {
        continue
      }
      const sig = `${st.size}:${Math.floor(st.mtimeMs)}`
      let entry = cache.get(file)
      if (!entry || entry.sig !== sig) {
        entry = { sig, ...parseLog(file) }
        cache.set(file, entry)
        changed = true
      }
      for (const rec of entry.records) {
        // v4/v5 迁移期可能同时存在两个日志文件，按记录 key 去重。
        if (keys.has(rec.key)) continue
        records.push(rec)
        keys.add(rec.key)
      }
      if (entry.meta && entry.meta.id) {
        metas.set(entry.meta.id, mergeMeta(metas.get(entry.meta.id), entry.meta))
      }
    }

    for (const file of Array.from(cache.keys())) {
      if (!alive.has(file)) {
        cache.delete(file)
        changed = true
      }
    }

    for (const [sid, meta] of liveMeta) {
      metas.set(sid, mergeMeta(metas.get(sid), meta))
    }

    // 已经落盘的记录从实时缓存里删掉，避免重复计费。
    for (const key of keys) {
      if (live.delete(key)) changed = true
    }

    base = records
    logKeys = keys
    metaById = metas
    if (changed) version++
  }

  function stats(opts = {}) {
    scan(opts.force === true)

    const records = live.size ? base.concat(Array.from(live.values())) : base
    const now = Date.now()
    const today = dayKey(now)
    const month = today.slice(0, 7)

    let totalCost = 0
    let totalTokens = 0
    let inTokens = 0
    let cacheTokens = 0
    let outTokens = 0
    let cacheSaved = 0
    let todayCost = 0
    let todayTokens = 0
    let todayCalls = 0
    let monthCost = 0
    let monthTokens = 0
    let monthCalls = 0

    const turns = new Set()
    const byModel = new Map()
    const bySession = new Map()
    const byDay = new Map()

    for (const rec of records) {
      totalCost += rec.cost
      totalTokens += rec.tokens
      inTokens += rec.inp
      cacheTokens += rec.cache
      outTokens += rec.out
      cacheSaved += rec.saved || 0
      turns.add(`${rec.sid}|${rec.turn}`)

      const dk = dayKey(rec.ts)
      let day = byDay.get(dk)
      if (!day) {
        day = { cost: 0, tokens: 0, calls: 0 }
        byDay.set(dk, day)
      }
      day.cost += rec.cost
      day.tokens += rec.tokens
      day.calls += 1

      if (dk === today) {
        todayCost += rec.cost
        todayTokens += rec.tokens
        todayCalls += 1
      }
      if (dk.slice(0, 7) === month) {
        monthCost += rec.cost
        monthTokens += rec.tokens
        monthCalls += 1
      }

      const mk = `${rec.provider}\u0000${rec.model}`
      let model = byModel.get(mk)
      if (!model) {
        model = {
          provider: rec.provider,
          model: rec.model,
          cost: 0,
          tokens: 0,
          calls: 0,
          exact: true,
          priceName: rec.priceName,
        }
        byModel.set(mk, model)
      }
      model.cost += rec.cost
      model.tokens += rec.tokens
      model.calls += 1
      model.exact = model.exact && rec.exact
      model.priceName = rec.priceName

      let session = bySession.get(rec.sid)
      if (!session) {
        session = {
          id: rec.sid,
          cost: 0,
          tokens: 0,
          calls: 0,
          turns: new Set(),
          firstTs: rec.ts,
          lastTs: 0,
          provider: rec.provider,
          model: rec.model,
        }
        bySession.set(rec.sid, session)
      }
      session.cost += rec.cost
      session.tokens += rec.tokens
      session.calls += 1
      session.turns.add(rec.turn)
      if (rec.ts < session.firstTs || !session.firstTs) session.firstTs = rec.ts
      if (rec.ts >= session.lastTs) {
        session.lastTs = rec.ts
        session.provider = rec.provider
        session.model = rec.model
      }
    }

    const sessions = Array.from(bySession.values()).map((s) => {
      const meta = metaById.get(s.id) || {}
      return {
        id: s.id,
        title: meta.title || meta.fallbackTitle || '未命名对话',
        cwd: meta.cwd || '',
        createdAt: meta.createdAt || s.firstTs || 0,
        lastTs: Math.max(s.lastTs || 0, meta.lastTs || 0),
        provider: s.provider,
        model: s.model,
        cost: s.cost,
        tokens: s.tokens,
        calls: s.calls,
        turns: s.turns.size,
      }
    })
    sessions.sort((a, b) => b.lastTs - a.lastTs)

    const models = Array.from(byModel.values())
      .map((m) => ({
        ...m,
        model: m.model || '未知模型',
        share: totalCost > 0 ? m.cost / totalCost : 0,
      }))
      .sort((a, b) => b.cost - a.cost)
      .slice(0, MAX_MODELS)

    const days = []
    for (let i = 6; i >= 0; i--) {
      const ts = now - i * DAY
      const key = dayKey(ts)
      const day = byDay.get(key) || { cost: 0, tokens: 0, calls: 0 }
      days.push({
        key,
        label: dayLabel(ts),
        cost: day.cost,
        tokens: day.tokens,
        calls: day.calls,
        isToday: key === today,
      })
    }

    const offpeak = isOffPeak(now)
    const inputSide = inTokens + cacheTokens
    return {
      generatedAt: now,
      updated: clock(now),
      budget: DEFAULT_BUDGET,
      pricing: {
        offpeak,
        label: offpeak ? '闲时 5 折' : '忙时',
        note: '闲时 22:00–08:00',
      },
      totals: {
        cost: totalCost,
        tokens: totalTokens,
        input: inTokens,
        cache: cacheTokens,
        output: outTokens,
        calls: records.length,
        turns: turns.size,
        sessions: metaById.size,
        meteredSessions: bySession.size,
        cacheSaved,
        cacheRate: inputSide > 0 ? cacheTokens / inputSide : 0,
        monthCost,
        monthTokens,
        monthCalls,
      },
      today: {
        key: today,
        cost: todayCost,
        tokens: todayTokens,
        calls: todayCalls,
      },
      month: {
        key: month,
        cost: monthCost,
        tokens: monthTokens,
        calls: monthCalls,
      },
      days,
      models,
      sessions: sessions.slice(0, MAX_SESSIONS),
      source: 'local-session-logs',
      version,
    }
  }

  function observe(session, event) {
    const sid = session && session.id != null ? String(session.id) : ''
    if (!sid || !event) return false

    const meta = ensureLiveMeta(sid)
    if (session.title) meta.title = cleanTitle(session.title)
    if (session.cwd) meta.cwd = String(session.cwd)
    if (!meta.createdAt && session.createdAt) meta.createdAt = num(session.createdAt)

    const ts = num(event.time) || Date.now()
    if (ts > meta.lastTs) meta.lastTs = ts
    const data = event.data || {}

    if (event.type === 'session/title') {
      const title = cleanTitle(data.title || data.name)
      if (title) meta.title = title
      return false
    }

    if (event.type === 'user/message') {
      if (!meta.fallbackTitle && data.source && data.source.kind === 'user') {
        const text = textOf(data.content)
        if (text && !isJunkText(text)) meta.fallbackTitle = cleanTitle(text).slice(0, 60)
      }
      return false
    }

    if (event.type === 'model/selection') {
      const sel = parseSelection(data)
      if (isMetered(sel.provider)) {
        if (sel.provider) meta.provider = sel.provider
        if (sel.model) meta.model = sel.model
      }
      return false
    }

    if (event.type !== 'assistant/message') return false

    const src = (data.message && data.message.source) || {}
    if (isMetered(src.provider)) {
      if (src.provider) meta.provider = String(src.provider)
      if (src.model) meta.model = String(src.model)
    }

    const rec = makeRecord(sid, data, ts, event.seq)
    if (!rec) return false
    if (logKeys.has(rec.key) || live.has(rec.key)) return false
    live.set(rec.key, rec)
    version++
    return true
  }

  function refresh() {
    scan(true)
  }

  return { stats, observe, refresh }
}