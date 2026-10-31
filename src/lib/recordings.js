// Shared recording engine: MediaRecorder -> IndexedDB -> BroadcastChannel sync.
// Same protocol is mirrored in public/downloads/envy-{camera,viewer}.html
// so the site demo, desktop builds, APKs and EXEs all interoperate per-context.

export const REC_CH = 'envy_rec_channel'
export const SEGMENT_MS = 60000 // auto-split long takes into 60s files
export const REC_MIME_FALLBACKS = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
]

export function pickMime() {
  try {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported) {
      for (const m of REC_MIME_FALLBACKS) if (MediaRecorder.isTypeSupported(m)) return m
    }
  } catch {}
  return ''
}

export function openRecDB() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open('envy-cam', 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('recordings')) db.createObjectStore('recordings', { keyPath: 'id' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    } catch (e) { reject(e) }
  })
}

function tx(db, mode = 'readonly') {
  return db.transaction('recordings', mode).objectStore('recordings')
}

export async function saveRecording(rec) {
  const db = await openRecDB()
  await new Promise((res, rej) => {
    const q = tx(db, 'readwrite').put(rec)
    q.onsuccess = res; q.onerror = () => rej(q.error)
  })
  rec.size = rec.blob ? rec.blob.size : 0
}

export async function listRecordings() {
  const db = await openRecDB()
  return new Promise((res, rej) => {
    const q = tx(db).getAll()
    q.onsuccess = () => res((q.result || []).sort((a, b) => b.ts - a.ts))
    q.onerror = () => rej(q.error)
  })
}

export async function getRecording(id) {
  const db = await openRecDB()
  return new Promise((res, rej) => {
    const q = tx(db).get(id)
    q.onsuccess = () => res(q.result)
    q.onerror = () => rej(q.error)
  })
}

export async function deleteRecording(id) {
  const db = await openRecDB()
  await new Promise((res, rej) => {
    const q = tx(db, 'readwrite').delete(id)
    q.onsuccess = res; q.onerror = () => rej(q.error)
  })
}

export const metaOf = (r) => ({ id: r.id, deviceId: r.deviceId, name: r.name, ts: r.ts, durationMs: r.durationMs, size: r.size, mime: r.mime })

function post(msg) {
  try {
    const bc = new BroadcastChannel(REC_CH)
    bc.postMessage(msg)
    setTimeout(() => bc.close(), 300)
  } catch {}
}

// ---- camera side ----
export function announceRecording(meta) {
  post({ kind: 'rec-meta', ...meta })
  try {
    const key = 'envy_rec_list_' + meta.deviceId
    const arr = JSON.parse(localStorage.getItem(key) || '[]').filter((m) => m.id !== meta.id)
    arr.unshift(meta)
    localStorage.setItem(key, JSON.stringify(arr.slice(0, 200)))
  } catch {}
}

// ---- viewer side ----
export function requestRecList(deviceId, viewer) {
  post({ kind: 'rec-list-request', deviceId, viewer, ts: Date.now() })
  try { localStorage.setItem('envy_rec_list_request', JSON.stringify({ deviceId, viewer, ts: Date.now() })) } catch {}
}
export function requestRecBlob(deviceId, recId, viewer) {
  post({ kind: 'rec-request', deviceId, recId, viewer, ts: Date.now() })
  try { localStorage.setItem('envy_rec_request', JSON.stringify({ deviceId, recId, viewer, ts: Date.now() })) } catch {}
}

export function onRecMessage(cb) {
  let bc = null
  try {
    bc = new BroadcastChannel(REC_CH)
    bc.onmessage = (e) => cb(e.data)
  } catch {}
  return () => { try { bc && bc.close() } catch {} }
}

export function fmtBytes(n) {
  if (!n && n !== 0) return '—'
  if (n < 1024) return n + ' B'
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1048576).toFixed(1) + ' MB'
}

export function fmtDur(ms) {
  const s = Math.round((ms || 0) / 1000)
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}

export function fmtTime(ts) {
  try { return new Date(ts).toLocaleString() } catch { return '' }
}

// Synthetic camera feed (animated canvas) used when no physical camera is
// available — guarantees recording works in every environment (site demo,
// blocked permissions, PCs without webcams).
export function makeSyntheticStream(label = 'ENVY CAM') {
  const c = document.createElement('canvas')
  c.width = 640; c.height = 480
  const g = c.getContext('2d')
  const t0 = Date.now()
  const draw = () => {
    const t = (Date.now() - t0) / 1000
    const grad = g.createLinearGradient(0, 0, 640, 480)
    grad.addColorStop(0, '#101826'); grad.addColorStop(1, '#05080d')
    g.fillStyle = grad; g.fillRect(0, 0, 640, 480)
    g.strokeStyle = 'rgba(255,255,255,.08)'
    for (let x = 0; x <= 640; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 480); g.stroke() }
    for (let y = 0; y <= 480; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(640, y); g.stroke() }
    const px = 320 + Math.sin(t * 0.7) * 220
    const py = 240 + Math.cos(t * 0.5) * 140
    const rg = g.createRadialGradient(px, py, 8, px, py, 90)
    rg.addColorStop(0, 'rgba(200,243,29,.85)'); rg.addColorStop(1, 'rgba(200,243,29,0)')
    g.fillStyle = rg; g.beginPath(); g.arc(px, py, 90, 0, 7); g.fill()
    g.fillStyle = '#0a0d02'; g.font = 'bold 26px monospace'; g.fillText('◉ ' + label, 24, 44)
    g.fillStyle = '#eef2f7'; g.font = '22px monospace'
    g.fillText(new Date().toLocaleString(), 24, 452)
    g.fillStyle = '#ff3b5c'; g.beginPath(); g.arc(610, 34, 10, 0, 7); g.fill()
  }
  draw()
  const iv = setInterval(() => { try { draw() } catch {} }, 200)
  const stream = c.captureStream(15)
  stream._envyCleanup = () => clearInterval(iv)
  return stream
}
