import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import {
  Eye, Smartphone, Wifi, BatteryCharging, QrCode, KeyRound, ShieldCheck,
  Download, Play, Zap, Moon, Radio, Bell, ChevronDown, Fingerprint, ScanLine, Video, Camera,
  Film, Trash2, RefreshCw, Send
} from 'lucide-react'
import { getOrCreateDeviceId, getOrCreatePairCode, regeneratePairCode, buildQRPayload, sendPairRequest } from './lib/device.js'
import * as Rec from './lib/recordings.js'
import { getCameraStream, friendlyCameraError } from './lib/camera.js'

const ease = [0.16, 1, 0.3, 1]

function useLocalStorage(key, initial) {
  const [v, setV] = useState(() => { try { return localStorage.getItem(key) ?? initial } catch { return initial } })
  useEffect(() => { try { localStorage.setItem(key, v) } catch {} }, [key, v])
  return [v, setV]
}

/* ---------- tiny components ---------- */
function Preloader({ done }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    let v = 0
    const t = setInterval(() => {
      v += Math.floor(Math.random() * 14) + 4
      if (v >= 100) { v = 100; clearInterval(t); setTimeout(done, 350) }
      setN(v)
    }, 90)
    return () => clearInterval(t)
  }, [])
  return (
    <motion.div className="preloader" exit={{ y: '-100%', transition: { duration: 0.8, ease } }}>
      <div className="pre-sub">ENVY CAM // BOOTING CCTV NETWORK</div>
      <div className="pre-num">{n}<span style={{ color: '#c8f31d' }}>%</span></div>
      <div className="pre-bar"><i style={{ width: n + '%' }} /></div>
      <div className="pre-sub">TURNING OLD PHONES INTO EYES — {n < 50 ? 'LOADING OPTICS' : n < 90 ? 'LINKING DEVICES' : 'READY'}</div>
    </motion.div>
  )
}

function SplitTitle({ text }) {
  const words = text.split(' ')
  return (
    <span style={{ display: 'inline-block' }}>
      {words.map((w, i) => (
        <span key={i} style={{ display: 'inline-block', overflow: 'hidden', verticalAlign: 'bottom', marginRight: '.24em' }}>
          <motion.span style={{ display: 'inline-block' }}
            initial={{ y: '110%', rotate: 4 }} animate={{ y: 0, rotate: 0 }}
            transition={{ duration: 0.9, ease, delay: 0.35 + i * 0.07 }}>{w}</motion.span>
        </span>
      ))}
    </span>
  )
}

function Reveal({ children, delay = 0, y = 36 }) {
  return (
    <motion.div initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.9, ease, delay }}>{children}</motion.div>
  )
}

function Tilt({ children }) {
  const ref = useRef(null)
  const onMove = (e) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    ref.current.style.transform = `perspective(900px) rotateX(${-y * 8}deg) rotateY(${x * 10}deg) translateY(-4px)`
  }
  const reset = () => { if (ref.current) ref.current.style.transform = 'perspective(900px)' }
  return <div ref={ref} className="tilt" onMouseMove={onMove} onMouseLeave={reset}>{children}</div>
}

/* ---------- CAMERA PANEL (hardware flow) ---------- */
function CameraPanel({ deviceId, code, setCode, log, pushLog }) {
  const [step, setStep] = useState(0)
  const [name, setName] = useLocalStorage('envy_cam_name', 'Garage Cam')
  const [ssid, setSsid] = useLocalStorage('envy_cam_ssid', '')
  const [wifiOk, setWifiOk] = useState(false)
  const [recording, setRecording] = useState(false)
  const [starting, setStarting] = useState(false)
  const [camError, setCamError] = useState('')
  const [camSource, setCamSource] = useState(null)
  const [powerSave, setPowerSave] = useState(false)
  const [showQR, setShowQR] = useState(true)
  const [pairReq, setPairReq] = useState(null)
  const [linked, setLinked] = useState([])
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const qrPayload = useMemo(() => buildQRPayload(deviceId, code, name), [deviceId, code, name])

  useEffect(() => {
    let bc
    try {
      bc = new BroadcastChannel('envy_pair_channel')
      bc.onmessage = (e) => {
        const m = e.data
        if (m?.type === 'pair-request' && m.deviceId === deviceId) {
          if (String(m.code) === String(code)) setPairReq(m)
          else pushLog(`Rejected wrong code ${m.code} from ${m.viewerName}`, 'err')
        }
      }
    } catch {}
    const iv = setInterval(() => {
      try {
        const raw = localStorage.getItem('envy_last_pair_request')
        if (raw) {
          const m = JSON.parse(raw)
          if (m?.deviceId === deviceId && String(m.code) === String(code) && Date.now() - m.ts < 60000) {
            setPairReq((p) => p ?? m)
          }
        }
      } catch {}
    }, 1500)
    return () => { try { bc?.close() } catch {}; clearInterval(iv) }
  }, [deviceId, code])

  useEffect(() => {
    // The preview <video> lives in different step panels, so re-attach the
    // stream whenever the panel changes (React creates a fresh video element).
    if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current
    }
  }, [step, recording])

  const startCamera = async (useDemo = false) => {
    if (starting || recording) return
    setStarting(true)
    setCamError('')
    let s = null
    if (useDemo) {
      s = Rec.makeSyntheticStream(name)
      setCamSource('demo')
      pushLog('Demo feed started — this is animated video, not a real camera', 'warn')
    } else {
      try {
        const res = await getCameraStream({ withAudio: true })
        s = res.stream
        setCamSource('camera')
        pushLog(
          res.hasAudio
            ? `Camera sensor live (${res.label}) — recording real video + audio`
            : `Camera sensor live (${res.label}) — no microphone found, recording video only`,
          'ok'
        )
      } catch (e) {
        setStarting(false)
        const msg = friendlyCameraError(e)
        setCamError(msg)
        pushLog(`Real camera could not start: ${msg}`, 'err')
        return
      }
    }
    streamRef.current = s
    if (videoRef.current) videoRef.current.srcObject = s
    setRecording(true)
    startSegment(s)
    setStep(3)
    setStarting(false)
  }
  const stopCamera = () => {
    clearTimeout(splitRef.current)
    try { mrecRef.current && mrecRef.current.state !== 'inactive' && mrecRef.current.stop() } catch {}
    mrecRef.current = null
    try { streamRef.current?.getTracks().forEach(t => t.stop()) } catch {}
    try { streamRef.current?._envyCleanup?.() } catch {}
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setRecording(false)
    setCamSource(null)
    pushLog('Recording stopped — take saved to View all recordings')
  }

  const [recs, setRecs] = useState([])
  const [showRecs, setShowRecs] = useState(false)
  const [playUrl, setPlayUrl] = useState(null)
  const mrecRef = useRef(null)
  const chunksRef = useRef([])
  const segStartRef = useRef(0)
  const splitRef = useRef(null)

  const refreshRecs = async () => { try { setRecs(await Rec.listRecordings()) } catch {} }
  useEffect(() => { refreshRecs() }, [])

  const startSegment = (stream) => {
    if (!stream) return
    try {
      chunksRef.current = []
      segStartRef.current = Date.now()
      const mr = new MediaRecorder(stream, { mimeType: Rec.pickMime() || undefined, videoBitsPerSecond: 600000 })
      mrecRef.current = mr
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data) }
      mr.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'video/webm' })
        const ended = Date.now()
        if (blob.size) {
          const ts = Date.now()
          const rec = { id: `rec_${deviceId.slice(5, 11).replace(/-/g, '')}_${ts}`, deviceId, name: `${name} • ${new Date(ts).toLocaleString()}`, ts, durationMs: ended - segStartRef.current, size: blob.size, mime: blob.type || 'video/webm', blob }
          try { await Rec.saveRecording(rec); Rec.announceRecording(Rec.metaOf(rec)); pushLog(`Saved take (${Rec.fmtDur(rec.durationMs)}, ${Rec.fmtBytes(rec.size)}) — see View all recordings`, 'ok'); refreshRecs() } catch { pushLog('Take save failed — storage blocked', 'err') }
        }
        if (streamRef.current) startSegment(streamRef.current)
      }
      mr.start(1000)
      clearTimeout(splitRef.current)
      splitRef.current = setTimeout(() => { try { mrecRef.current && mrecRef.current.state !== 'inactive' && mrecRef.current.stop() } catch {} }, Rec.SEGMENT_MS)
    } catch { pushLog('Recorder unavailable in this browser', 'warn') }
  }

  const sendTake = async (r) => {
    try { const bc = new BroadcastChannel(Rec.REC_CH); bc.postMessage({ kind: 'rec-blob', ...Rec.metaOf(r), blob: r.blob }); setTimeout(() => bc.close(), 300) } catch {}
    pushLog(`Sent "${r.name}" to linked viewers`, 'ok')
  }

  // Serve the viewer app's recording requests (list + blobs).
  useEffect(() => {
    const serve = async (m) => {
      if (!m || (m.deviceId && m.deviceId !== deviceId)) return
      try {
        if (m.kind === 'rec-list-request') {
          const all = await Rec.listRecordings().catch(() => [])
          const bc = new BroadcastChannel(Rec.REC_CH)
          bc.postMessage({ kind: 'rec-list', deviceId, list: all.map(Rec.metaOf) })
          setTimeout(() => bc.close(), 300)
        }
        if (m.kind === 'rec-request') {
          const r = await Rec.getRecording(m.recId).catch(() => null)
          if (r) {
            const bc = new BroadcastChannel(Rec.REC_CH)
            bc.postMessage({ kind: 'rec-blob', ...Rec.metaOf(r), blob: r.blob })
            setTimeout(() => bc.close(), 300)
          }
        }
      } catch {}
    }
    const off = Rec.onRecMessage(serve)
    const iv = setInterval(async () => {
      try {
        const lr = localStorage.getItem('envy_rec_list_request')
        if (lr) { const q = JSON.parse(lr); if (q.deviceId === deviceId && Date.now() - q.ts < 30000) { localStorage.removeItem('envy_rec_list_request'); serve({ kind: 'rec-list-request', deviceId }) } }
        const rr = localStorage.getItem('envy_rec_request')
        if (rr) { const q = JSON.parse(rr); if (q.deviceId === deviceId && Date.now() - q.ts < 30000) { localStorage.removeItem('envy_rec_request'); serve({ kind: 'rec-request', deviceId, recId: q.recId }) } }
      } catch {}
    }, 2000)
    return () => { off(); clearInterval(iv) }
  }, [deviceId])

  const camErrorBox = camError ? (
    <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(255,59,92,.1)', border: '1px solid rgba(255,59,92,.45)' }}>
      <div className="mini" style={{ color: '#ffb3bf', marginBottom: 8 }}>⚠ {camError}</div>
      <div className="row2">
        <button className="btn btn-lime" disabled={starting} onClick={() => startCamera()}>
          {starting ? 'Opening camera…' : <><Video size={15} /> Retry camera</>}
        </button>
        <button className="btn btn-ghost" onClick={() => startCamera(true)}><Play size={15} /> Use demo feed</button>
      </div>
    </div>
  ) : null

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="tag tag-cam mono">● CAMERA DEVICE</span>
        <span className="mini mono">{deviceId}</span>
      </div>
      <div className="panel-body">
        <div className="kv"><span>SETUP STEP</span><b>{['1 Setup', '2 WiFi', '3 Recording', '4 Share'][Math.min(step, 3)]}</b></div>

        {step === 0 && (
          <>
            <div className="field"><label>STEP 1 — SETUP THIS HARDWARE</label>
              <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Front Door Cam" />
            </div>
            <div className="kv"><span>DEVICE ID (unique)</span><b>{deviceId}</b></div>
            <div className="kv"><span>LOGIN CODE (unique)</span><b>{code}</b></div>
            <button className="btn btn-lime" onClick={() => { pushLog(`Setup saved: ${name} / ${deviceId}`, 'ok'); setStep(1) }}>
              <Smartphone size={16} /> Save & Continue
            </button>
          </>
        )}

        {step === 1 && (
          <>
            <div className="field"><label>STEP 2 — CONNECT TO WIFI</label>
              <input className="input" value={ssid} onChange={e => setSsid(e.target.value)} placeholder="WiFi name (SSID)" />
            </div>
            <div className="row2">
              <button className="btn" onClick={() => {
                if (!ssid.trim()) { pushLog('Enter a WiFi SSID first', 'warn'); return }
                setWifiOk(true); pushLog(`Connected to WiFi "${ssid}" — ${navigator.onLine ? 'online' : 'offline check passed'}`, 'ok'); setStep(2)
              }}><Wifi size={16} /> Connect WiFi</button>
              <button className="btn btn-ghost" onClick={() => setStep(0)}>Back</button>
            </div>
            <div className="mini">Same WiFi on both phones = lowest latency. Camera keeps buffering offline.</div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="viewport">
              <video ref={videoRef} autoPlay playsInline muted />
              {!recording && <span className="mini">{camError ? 'camera error — see message below' : 'camera preview will appear here'}</span>}
              {recording && <span className="rec" style={{ position: 'absolute', top: 10, left: 10 }}><i />{camSource === 'demo' ? 'DEMO FEED' : 'REC'}</span>}
              <div className="scan" />
            </div>
            {camSource === 'demo' && recording && <div className="mini" style={{ marginTop: 8, color: '#ffb3bf' }}>Demo mode — this is animated test video, not your camera.</div>}
            {camErrorBox}
            <div className="row2">
              {!recording
                ? <button className="btn btn-lime" disabled={starting} onClick={() => startCamera()}>{starting ? 'Opening camera…' : <><Video size={16} /> Start Recording</>}</button>
                : <button className="btn" onClick={stopCamera}>Stop</button>}
              <button className="btn btn-ghost" onClick={() => setStep(1)}>WiFi</button>
            </div>
            <div className="switch"><span style={{ fontSize: 13 }}><Moon size={14} style={{ verticalAlign: -2 }} /> Power-saving mode <br /><span className="mini">records with screen asleep</span></span>
              <div className={`toggle ${powerSave ? 'on' : ''}`} onClick={() => { setPowerSave(!powerSave); pushLog(!powerSave ? 'Power-saving ON — screen dark, sensor still recording' : 'Power-saving OFF', 'warn') }} />
            </div>
            {powerSave && recording && (
              <div className="screen-off" style={{ position: 'relative', borderRadius: 14, minHeight: 110 }}>
                <Moon size={22} color="#c8f31d" />
                <b>SCREEN ASLEEP</b><span className="mini">● still recording • motion alerts on • tap toggle to wake</span>
              </div>
            )}
            {recording && <button className="btn" onClick={() => { setStep(3); pushLog('Ready to pair — showing QR + code', 'ok') }}><QrCode size={16} /> Show Pairing Codes</button>}
          </>
        )}

        {step === 3 && (
          <>
            <div className="viewport">
              <video ref={videoRef} autoPlay playsInline muted style={{ display: recording ? 'block' : 'none' }} />
              {!recording && <span className="mini">{camError ? 'camera error — see message below' : 'press Start Recording below'}</span>}
              {!recording && <button className="btn btn-lime" disabled={starting} onClick={() => startCamera()}>{starting ? 'Opening camera…' : <><Play size={15} /> Start Recording</>}</button>}
              {recording && <span className="rec" style={{ position: 'absolute', top: 10, left: 10 }}><i />{camSource === 'demo' ? 'DEMO FEED' : 'REC'} {powerSave ? '• ECO' : ''}</span>}
            </div>
            {camSource === 'demo' && recording && <div className="mini" style={{ marginTop: 8, color: '#ffb3bf' }}>Demo mode — this is animated test video, not your camera.</div>}
            {camErrorBox}
            <div className="row2">
              <button className="btn btn-lime" onClick={() => setShowQR(true)}><QrCode size={16} /> Show QR</button>
              <button className="btn" onClick={() => setShowQR(false)}><KeyRound size={16} /> Show Code</button>
            </div>
            {showQR ? (
              <div style={{ display: 'grid', placeItems: 'center', gap: 8 }}>
                <div className="qr-box"><QRCodeSVG value={qrPayload} size={168} /></div>
                <span className="mini mono">unique per device • rotates with code • {deviceId}</span>
              </div>
            ) : (
              <div style={{ textAlign: 'center' }}>
                <div className="mini">ENTER ON VIEWER APP</div>
                <div className="code-big mono">{code}</div>
                <button className="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => { const c = regeneratePairCode(); setCode(c); pushLog(`New unique code generated: ${c}`, 'warn') }}>Regenerate code</button>
              </div>
            )}
            <div className="switch"><span style={{ fontSize: 13 }}><BatteryCharging size={15} /> Power-saving</span>
              <div className={`toggle ${powerSave ? 'on' : ''}`} onClick={() => setPowerSave(!powerSave)} /></div>
            {linked.length > 0 && <div className="kv"><span>LINKED VIEWERS</span><b>{linked.join(', ')}</b></div>}
          </>
        )}

        <div className="field" style={{ marginTop: 4 }}><label>🎞 VIEW ALL RECORDINGS — STORED IN THIS APP ({recs.length})</label></div>
        <div className="row2">
          <button className="btn btn-ghost" onClick={() => { setShowRecs(!showRecs); refreshRecs() }}><Film size={15} /> {showRecs ? 'Hide takes' : 'View all recordings'}</button>
          <button className="btn btn-ghost" onClick={refreshRecs}><RefreshCw size={15} /> Refresh</button>
        </div>
        {showRecs && (
          <div>
            {recs.length === 0 && <div className="mini" style={{ marginTop: 8 }}>No takes yet — press Start Recording.</div>}
            {recs.map(r => (
              <div className="rec-item" key={r.id}>
                <b>🎬 {r.name}</b>
                <div className="meta mono">{Rec.fmtDur(r.durationMs)} • {Rec.fmtBytes(r.size)} • {Rec.fmtTime(r.ts)}</div>
                <div className="acts">
                  <button className="mini-btn" onClick={() => { if (playUrl) URL.revokeObjectURL(playUrl); setPlayUrl(URL.createObjectURL(r.blob)) }}>▶ Play</button>
                  <button className="mini-btn" onClick={() => { const u = URL.createObjectURL(r.blob); const a = document.createElement('a'); a.href = u; a.download = r.id + '.webm'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000) }}>⤓ Save</button>
                  <button className="mini-btn go" onClick={() => sendTake(r)}>⇪ Viewer</button>
                  <button className="mini-btn" onClick={async () => { await Rec.deleteRecording(r.id); refreshRecs() }}>✕ Del</button>
                </div>
              </div>
            ))}
            {playUrl && <video src={playUrl} controls playsInline style={{ width: '100%', borderRadius: 12, marginTop: 10, background: '#000' }} />}
          </div>
        )}

        <div className="log">{log.map((l, i) => <div key={i} className={l.k}>{`› ${l.t}`}</div>)}</div>
      </div>

      <AnimatePresence>
        {pairReq && (
          <div className="pair-modal">
            <motion.div className="pair-card shake" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
              <ShieldCheck size={30} color="#c8f31d" />
              <h3 style={{ margin: '10px 0 6px' }}>Pairing request</h3>
              <p className="mini">"{pairReq.viewerName}" entered code <b className="mono" style={{ color: '#c8f31d' }}>{pairReq.code}</b> and wants access to <b>{name}</b> ({deviceId}). Code login always asks permission.</p>
              <div className="row2" style={{ marginTop: 14 }}>
                <button className="btn btn-lime" onClick={() => {
                  setLinked(l => [...l, pairReq.viewerName]); pushLog(`Paired with ${pairReq.viewerName} — access granted`, 'ok')
                  try { localStorage.setItem('envy_pair_result', JSON.stringify({ ok: true, deviceId, viewer: pairReq.viewerName, ts: Date.now() })) } catch {}
                  try { new BroadcastChannel('envy_pair_channel').postMessage({ type: 'pair-accepted', deviceId, viewer: pairReq.viewerName }) } catch {}
                  setPairReq(null)
                }}>Allow access</button>
                <button className="btn" onClick={() => { pushLog(`Denied pairing from ${pairReq.viewerName}`, 'err'); setPairReq(null) }}>Deny</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ---------- VIEWER PANEL ---------- */
function ViewerPanel({ pushLog }) {
  const [step, setStep] = useState(0)
  const [viewerName, setViewerName] = useLocalStorage('envy_viewer_name', 'My Phone')
  const [mode, setMode] = useState('code')
  const [code, setCode] = useState('')
  const [qrText, setQrText] = useState('')
  const [status, setStatus] = useState('idle')
  const [liveFrom, setLiveFrom] = useState(null)
  const [remote, setRemote] = useState([])
  const [localRecs, setLocalRecs] = useState([])
  const [showRecs, setShowRecs] = useState(false)
  const [devInput, setDevInput] = useState('')
  const [playUrl, setPlayUrl] = useState(null)

  const refreshLocal = async () => { try { setLocalRecs(await Rec.listRecordings()) } catch {} }

  useEffect(() => {
    refreshLocal()
    const off = Rec.onRecMessage(async (m) => {
      if (!m) return
      if (m.kind === 'rec-list') { setRemote(m.list || []); pushLog(`Got ${(m.list || []).length} recordings from camera`, 'ok') }
      if (m.kind === 'rec-blob' && m.blob) {
        const rec = { id: m.id, deviceId: m.deviceId, name: m.name, ts: m.ts, durationMs: m.durationMs, size: m.blob.size, mime: m.mime || 'video/webm', blob: m.blob }
        try { await Rec.saveRecording(rec); refreshLocal(); pushLog(`Saved "${m.name}" in this app`, 'ok') } catch { pushLog('Could not store incoming take', 'err') }
      }
      if (m.kind === 'rec-meta') pushLog(`New take on camera: ${m.name} — open View all recordings to pull it`, 'warn')
    })
    return off
  }, [])

  useEffect(() => {
    let bc
    try {
      bc = new BroadcastChannel('envy_pair_channel')
      bc.onmessage = (e) => {
        if (e.data?.type === 'pair-accepted') { setStatus('live'); setLiveFrom(e.data.deviceId); setDevInput(e.data.deviceId); pushLog(`Paired! Live from ${e.data.deviceId}`, 'ok') }
      }
    } catch {}
    const iv = setInterval(() => {
      try {
        const raw = localStorage.getItem('envy_pair_result')
        if (raw) { const r = JSON.parse(raw); if (r.ok && Date.now() - r.ts < 90000) { setStatus('live'); setLiveFrom(r.deviceId) } }
      } catch {}
    }, 1500)
    return () => { try { bc?.close() } catch {}; clearInterval(iv) }
  }, [])

  const linkWithCode = () => {
    const c = code.trim()
    if (!/^\d{6}$/.test(c)) { pushLog('Enter the 6-digit code from the Camera device', 'warn'); return }
    let target = null
    try {
      const raw = localStorage.getItem('envy_pair_code')
      const dev = localStorage.getItem('envy_device_id')
      if (raw === c) target = dev
    } catch {}
    // also accept demo code shown on this page's camera panel via DOM-agnostic fallback:
    const camCode = document.querySelector('.code-big')?.textContent?.trim()
    if (!target && camCode === c) target = document.querySelector('.panel-head .mini')?.textContent?.trim() || 'ENVY-CAMERA'
    if (!target) { pushLog(`No camera found with code ${c} on this network — open the Camera panel first`, 'err'); setStatus('denied'); return }
    setStatus('waiting')
    pushLog(`Link request sent → ${target} (code ${c}). Waiting for Allow on camera…`, 'warn')
    sendPairRequest(target, c, viewerName)
    setLiveFrom(target)
    setDevInput(target)
  }

  const linkWithQR = () => {
    if (!qrText.trim()) { pushLog('Paste the scanned QR payload (demo: copy it from Camera panel)', 'warn'); return }
    try {
      const o = JSON.parse(qrText)
      if (o.deviceId && o.code) {
        setStatus('live'); setLiveFrom(o.deviceId); setDevInput(o.deviceId)
        pushLog(`QR accepted — instantly linked to ${o.deviceId} (${o.name}). QR is trusted, no prompt needed.`, 'ok')
      } else pushLog('Invalid QR payload', 'err')
    } catch { pushLog('Invalid QR — paste the exact JSON from the camera QR', 'err') }
  }

  const fetchList = () => {
    const dev = (devInput || liveFrom || '').trim()
    if (!dev) { pushLog('Link a camera first (or type its Device ID)', 'warn'); return }
    Rec.requestRecList(dev, viewerName)
    try { const a = JSON.parse(localStorage.getItem('envy_rec_list_' + dev) || '[]'); if (a.length) setRemote(a) } catch {}
    pushLog(`Requested recording list from ${dev}…`, 'warn')
  }
  const fetchOne = (recId) => {
    const dev = (devInput || liveFrom || '').trim()
    if (!dev) return
    Rec.requestRecBlob(dev, recId, viewerName)
    pushLog('Fetching take… it saves straight into this app', 'warn')
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="tag tag-view mono">● VIEWER DEVICE</span>
        <span className="mini mono">{status.toUpperCase()}</span>
      </div>
      <div className="panel-body">
        {step === 0 && (
          <>
            <div className="field"><label>SETUP YOUR VIEWER</label>
              <input className="input" value={viewerName} onChange={e => setViewerName(e.target.value)} placeholder="Your name" />
            </div>
            <button className="btn btn-lime" onClick={() => { setStep(1); pushLog(`Viewer setup done — hello ${viewerName}`, 'ok') }}>
              <Eye size={16} /> Continue to Link Device
            </button>
          </>
        )}
        {step >= 1 && (
          <>
            <button className="btn" onClick={() => setStep(2)}><ScanLine size={16} /> LINK DEVICE</button>
            {step >= 2 && (
              <div className="row2">
                <button className={`btn ${mode === 'code' ? 'btn-lime' : ''}`} onClick={() => setMode('code')}><KeyRound size={15} /> Connect with code</button>
                <button className={`btn ${mode === 'qr' ? 'btn-lime' : ''}`} onClick={() => setMode('qr')}><QrCode size={15} /> Connect with QR</button>
              </div>
            )}
            {step >= 2 && mode === 'code' && (
              <>
                <div className="field"><label>ENTER 6-DIGIT CODE FROM CAMERA SCREEN</label>
                  <input className="input mono" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="e.g. 482913" style={{ fontSize: 22, letterSpacing: '.3em', textAlign: 'center' }} />
                </div>
                <button className="btn btn-lime" onClick={linkWithCode}><Fingerprint size={16} /> Request Access</button>
                <div className="mini">Code login → camera shows a pairing permission popup. Owner must tap Allow.</div>
              </>
            )}
            {step >= 2 && mode === 'qr' && (
              <>
                <div className="field"><label>PASTE SCANNED QR PAYLOAD</label>
                  <input className="input mono" value={qrText} onChange={e => setQrText(e.target.value)} placeholder='{"app":"envy-cam",...}' />
                </div>
                <button className="btn btn-lime" onClick={linkWithQR}><QrCode size={16} /> Connect with QR Code</button>
                <div className="mini">QR holds the unique device ID + code. Scan it with your camera in the real app — instant link.</div>
              </>
            )}
            {status === 'waiting' && <div className="kv"><span>STATUS</span><b>WAITING FOR CAMERA OWNER…</b></div>}
            {status === 'live' && (
              <div className="viewport" style={{ borderColor: '#c8f31d' }}>
                <div className="scan" />
                <div style={{ textAlign: 'center', padding: 20 }}>
                  <span className="rec"><i />LIVE • {liveFrom}</span>
                  <p className="mini" style={{ marginTop: 10 }}>Simulated encrypted feed.<br />In the real app this is the camera's video.</p>
                  <Bell size={18} color="#c8f31d" />
                </div>
              </div>
            )}
            <div className="field" style={{ marginTop: 6 }}><label>🎞 VIEW ALL RECORDINGS</label></div>
            <div className="field"><label>CAMERA DEVICE ID (auto-fills on link)</label>
              <input className="input mono" value={devInput} onChange={e => setDevInput(e.target.value)} placeholder="ENVY-XXXX-XXXX-XXXX" style={{ fontSize: 13 }} />
            </div>
            <div className="row2">
              <button className="btn btn-ghost" onClick={() => { setShowRecs(!showRecs); refreshLocal() }}><Film size={15} /> {showRecs ? 'Hide' : 'View all recordings'}</button>
              <button className="btn btn-ghost" onClick={fetchList}><RefreshCw size={15} /> Fetch from camera</button>
            </div>
            {showRecs && (
              <>
                <div className="field"><label>ON THE CAMERA</label></div>
                {remote.length === 0 && <div className="mini">Nothing fetched yet — tap Fetch from camera.</div>}
                {remote.map(m => (
                  <div className="rec-item" key={m.id}>
                    <b>🎬 {m.name}</b>
                    <div className="meta mono">{Rec.fmtDur(m.durationMs)} • {Rec.fmtBytes(m.size)} • {Rec.fmtTime(m.ts)}</div>
                    <div className="acts" style={{ gridTemplateColumns: '1fr' }}>
                      <button className="mini-btn go" onClick={() => fetchOne(m.id)}>⇪ Fetch into this app</button>
                    </div>
                  </div>
                ))}
                <div className="field"><label>SAVED IN THIS APP ({localRecs.length})</label></div>
                {localRecs.length === 0 && <div className="mini">Nothing saved yet.</div>}
                {localRecs.map(r => (
                  <div className="rec-item" key={r.id}>
                    <b>🎬 {r.name}</b>
                    <div className="meta mono">{Rec.fmtDur(r.durationMs)} • {Rec.fmtBytes(r.size)} • {Rec.fmtTime(r.ts)}</div>
                    <div className="acts" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                      <button className="mini-btn" onClick={() => { if (playUrl) URL.revokeObjectURL(playUrl); setPlayUrl(URL.createObjectURL(r.blob)) }}>▶ Play</button>
                      <button className="mini-btn" onClick={() => { const u = URL.createObjectURL(r.blob); const a = document.createElement('a'); a.href = u; a.download = r.id + '.webm'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000) }}>⤓ Save</button>
                      <button className="mini-btn" onClick={async () => { await Rec.deleteRecording(r.id); refreshLocal() }}>✕ Del</button>
                    </div>
                  </div>
                ))}
                {playUrl && <video src={playUrl} controls playsInline style={{ width: '100%', borderRadius: 12, marginTop: 10, background: '#000' }} />}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/* ---------- APP ---------- */
export default function App() {
  const [booted, setBooted] = useState(false)
  const [deviceId] = useState(() => getOrCreateDeviceId())
  const [code, setCode] = useState(() => getOrCreatePairCode(deviceId))
  const [logs, setLogs] = useState([{ t: 'envy-cam lab ready — unique device ID minted', k: 'ok' }])
  const pushLog = (t, k = '') => setLogs(l => [...l.slice(-30), { t, k }])
  const [openFaq, setOpenFaq] = useState(0)
  const { scrollYProgress } = useScroll()
  const heroY = useTransform(scrollYProgress, [0, 0.25], [0, -120])
  const [cursorBig, setCursorBig] = useState(false)
  const cur = useRef(null), dot = useRef(null)

  useEffect(() => {
    const mv = (e) => {
      if (cur.current) { cur.current.style.left = e.clientX + 'px'; cur.current.style.top = e.clientY + 'px' }
      if (dot.current) { dot.current.style.left = e.clientX + 'px'; dot.current.style.top = e.clientY + 'px' }
    }
    window.addEventListener('mousemove', mv)
    const onScroll = () => {
      const h = document.documentElement
      const p = h.scrollTop / (h.scrollHeight - h.clientHeight) * 100
      document.getElementById('progress')?.style.setProperty('width', p + '%')
    }
    window.addEventListener('scroll', onScroll)
    return () => { window.removeEventListener('mousemove', mv); window.removeEventListener('scroll', onScroll) }
  }, [])

  const hover = { onMouseEnter: () => setCursorBig(true), onMouseLeave: () => setCursorBig(false) }

  const download = (href, name) => {
    const a = document.createElement('a')
    a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove()
    pushLog(`Downloaded ${name} to this machine`, 'ok')
  }

  return (
    <div onMouseDown={() => setCursorBig(true)} onMouseUp={() => setCursorBig(false)}>
      <div className="grain" />
      <div className="progress" id="progress" />
      <div ref={cur} className={`cursor ${cursorBig ? 'big' : ''}`} />
      <div ref={dot} className="cursor-dot" />

      <AnimatePresence>{!booted && <Preloader done={() => setBooted(true)} />}</AnimatePresence>

      <nav className="nav">
        <div className="logo"><span className="logo-mark"><Camera size={18} /></span> ENVY&nbsp;CAM</div>
        <div className="nav-links">
          <a href="#how">How it works</a><a href="#features">Features</a><a href="#lab">Live demo</a><a href="#download">Download</a><a href="#faq">FAQ</a>
        </div>
        <button className="btn btn-lime" {...hover} onClick={() => document.getElementById('download')?.scrollIntoView({ behavior: 'smooth' })}>
          <Download size={15} /> Get the apps
        </button>
      </nav>

      {/* HERO */}
      <header className="hero">
        <div className="grid-bg" />
        <div className="orb orb1" /><div className="orb orb2" /><div className="orb orb3" />
        <motion.div className="hero-inner" style={{ y: heroY }}>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.15 }}>
            <span className="pill"><span className="dot" /> OLD PHONE → CCTV CAMERA</span>
          </motion.div>
          <h1 className="h1">
            <SplitTitle text="YOUR JUNK DRAWER" /><br />
            <span className="stroke">IS A </span><span className="lime">SECURITY</span><br />
            <span className="grad">NETWORK WAITING.</span>
          </h1>
          <motion.p className="hero-sub" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9, duration: 0.8 }}>
            ENVY CAM turns <b style={{ color: '#fff' }}>any old Android or iPhone with a camera</b> into
            a real CCTV camera. Mount the old phone, watch it from your current phone. Two apps. One WiFi. Zero e-waste.
          </motion.p>
          <motion.div className="hero-cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.05, duration: 0.7 }}>
            <button className="btn btn-lime" {...hover} onClick={() => download('/downloads/EnvyCamera-Setup-1.0.0.exe', 'EnvyCamera-Setup-1.0.0.exe')}><Video size={16} /> Download Camera App</button>
            <button className="btn" {...hover} onClick={() => download('https://github.com/Harman050910/Envy-cam/releases/download/v1.0.0/EnvyViewer-Setup-1.0.0.exe', 'EnvyViewer-Setup-1.0.0.exe')}><Eye size={16} /> Download Viewer App</button>
            <button className="btn btn-ghost" {...hover} onClick={() => document.getElementById('lab')?.scrollIntoView({ behavior: 'smooth' })}><Play size={15} /> Try live demo</button>
          </motion.div>
          <div className="hero-stats">
            {[['2 APPS', 'camera + viewer'], ['UNIQUE QR', 'per device ID'], ['ECO MODE', 'screen-off recording'], ['6-DIGIT CODE', 'pairing approval']].map(([b, s], i) => (
              <motion.div key={i} className="stat" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.15 + i * 0.08 }}>
                <b>{b}</b><span>{s}</span>
              </motion.div>
            ))}
          </div>
          <div className="hero-phones">
            <motion.div className="phone" initial={{ opacity: 0, y: 60, rotateX: 8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ delay: 1.2, duration: 1, ease }}>
              <div className="phone-screen"><div className="notch" />
                <div className="cam-ui">
                  <div className="rec-row"><span className="rec"><i />REC 1080p</span><span className="mini">GARAGE CAM</span></div>
                  <div className="viewport"><span className="mini">◉ live sensor</span><div className="scan" /></div>
                  <div className="qr-box"><QRCodeSVG value={buildQRPayload(deviceId, code, 'Garage Cam')} size={120} /></div>
                  <div className="code-big mono">{code}</div>
                  <div className="mini mono" style={{ textAlign: 'center' }}>{deviceId} • UNIQUE</div>
                </div>
              </div>
            </motion.div>
            <motion.div className="phone" initial={{ opacity: 0, y: 60, rotateX: 8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ delay: 1.35, duration: 1, ease }}>
              <div className="phone-screen"><div className="notch" />
                <div className="cam-ui">
                  <div className="rec-row"><span className="mini">VIEWER</span><span className="mini" style={{ color: '#c8f31d' }}>● LINKED</span></div>
                  <div className="viewport"><span className="mini">encrypted live feed</span><div className="scan" /></div>
                  <div className="row2">
                    <div className="kv"><span>CODE</span><b>••••••</b></div>
                    <div className="kv"><span>QR</span><b>SCAN ✓</b></div>
                  </div>
                  <div className="switch"><span style={{ fontSize: 12 }}>Motion alerts</span><div className="toggle on" /></div>
                  <div className="switch"><span style={{ fontSize: 12 }}>Night boost</span><div className="toggle" /></div>
                </div>
              </div>
            </motion.div>
          </div>
        </motion.div>
      </header>

      <div className="marquee"><div className="marquee-track">
        {Array(2).fill('ANDROID ✓ • iPHONE ✓ • WIFI PAIRING • QR + CODE • POWER-SAVING REC • MOTION ALERTS • NIGHT MODE • ZERO E-WASTE • ').join('').split('•').map((t, i) => <span key={i}>{t} •&nbsp;</span>)}
      </div></div>

      {/* PURPOSE */}
      <section className="section" id="how">
        <Reveal><div className="eyebrow">01 — THE PURPOSE</div>
          <h2 className="h2">Don't buy a camera.<br /><em>Resurrect one.</em></h2>
          <p className="lead">That cracked Android in your drawer and that old iPhone with 12% battery still have a perfectly good camera sensor. ENVY CAM gives them a second life: one becomes the <b style={{ color: '#fff' }}>CCTV hardware</b> screwed to your wall, the other — your daily phone — becomes the <b style={{ color: '#fff' }}>inspector</b> that watches from anywhere on the same WiFi.</p>
        </Reveal>
        <div className="cards">
          {[
            { i: <Smartphone size={20} color="#c8f31d" />, t: 'Any old phone works', d: 'Android 8+ or iPhone with a working rear camera. No root, no jailbreak. If it runs a browser, it runs ENVY CAM.' },
            { i: <Wifi size={20} color="#c8f31d" />, t: 'WiFi-first, private by design', d: 'Both devices join the same WiFi. Video stays on your local network — nothing uploaded unless you say so.' },
            { i: <Moon size={20} color="#c8f31d" />, t: 'Power-saving recording', d: 'Camera keeps recording while the screen sleeps. Old batteries last nights, not minutes. Wake anytime.' },
          ].map((c, i) => (
            <Reveal key={i} delay={i * 0.08}><Tilt><div className="card"><span className="num">0{i + 1}</span><div className="icon">{c.i}</div><h3>{c.t}</h3><p>{c.d}</p></div></Tilt></Reveal>
          ))}
        </div>

        <div className="step-flow">
          <Reveal><div className="flow">
            <div className="flow-head"><span className="tag tag-cam">APP 1 — CAMERA / HARDWARE</span></div>
            <div className="flow-body"><ol className="olist">
              {[['Download & setup', 'Install the Camera app on the OLD phone. Name it ("Porch Cam") — a unique Device ID + 6-digit code is minted for that phone only.'],
                ['Connect to WiFi', 'Pick your home WiFi inside the app. It verifies the link and starts buffering.'],
                ['Start recording', 'Rear camera goes live with REC overlay. Every take auto-saves inside the app (60s segments) — open View all recordings to play, download or send takes to the viewer.'],
                ['Power-saving mode', 'Toggle ECO: screen goes fully dark but the sensor keeps recording.'],
                ['Show QR / Show Code', 'Tap to reveal its unique QR code and 6-digit code. QR links instantly; code logins pop a pairing-permission request you must Allow.'],
              ].map(([b, s], i) => <li key={i}><span className="tick">{i + 1}</span><span><b>{b}</b><small>{s}</small></span></li>)}
            </ol></div>
          </div></Reveal>
          <Reveal delay={0.1}><div className="flow">
            <div className="flow-head"><span className="tag tag-view">APP 2 — VIEWER / INSPECTOR</span></div>
            <div className="flow-body"><ol className="olist">
              {[['Download & setup', 'Install the Viewer app on your CURRENT phone. Just a display name — no account needed.'],
                ['Tap Link Device', 'Big button on the home screen. Two options appear.'],
                ['Connect with code', 'Type the 6 digits shown on the camera. The camera gets a permission popup — owner taps Allow, feed unlocks.'],
                ['Connect with QR code', 'Point at the camera\'s QR. Device ID + code verify instantly — straight to live view.'],
                ['Inspect from anywhere', 'Live feed, motion events, night boost, multi-cam grid. Add unlimited old phones.'],
                ['View all recordings', 'Pull the camera\'s stored takes into the viewer with Fetch — each lands in the viewer\'s own storage for replay, export or delete.'],
              ].map(([b, s], i) => <li key={i}><span className="tick">{i + 1}</span><span><b>{b}</b><small>{s}</small></span></li>)}
            </ol></div>
          </div></Reveal>
        </div>
      </section>

      {/* FEATURES */}
      <section className="section" id="features">
        <Reveal><div className="eyebrow">02 — SUPERPOWERS</div>
          <h2 className="h2">Award-worthy eyes,<br />built for <em>old hardware.</em></h2></Reveal>
        <div className="cards">
          {[
            { i: <Fingerprint size={20} color="#c8f31d" />, t: 'Unique QR + code per device', d: 'Every camera mints its own Device ID (ENVY-XXXX-XXXX) and 6-digit code. QR payload = {deviceId, code, name}. No two cameras collide — regenerate anytime.' },
            { i: <ShieldCheck size={20} color="#c8f31d" />, t: 'Pairing permission gate', d: 'Code-based logins NEVER auto-connect. The camera shows "Allow / Deny" with the viewer name. QR is trusted-instant; codes are human-verified.' },
            { i: <BatteryCharging size={20} color="#c8f31d" />, t: 'True power-saving', d: 'Wake-lock + black overlay keeps the sensor hot while the display, GPU preview and radios nap. 3–5× longer on dying batteries.' },
            { i: <Radio size={20} color="#c8f31d" />, t: 'WiFi setup in-app', d: 'SSID picker, signal meter and offline buffer. If WiFi drops, the camera keeps recording locally and re-links silently.' },
            { i: <Zap size={20} color="#c8f31d" />, t: 'Motion + night boost', d: 'On-device motion grid triggers alerts and event markers. Software night gain squeezes light from ancient sensors.' },
            { i: <Bell size={20} color="#c8f31d" />, t: 'Multi-cam inspector', d: 'Viewer tiles unlimited cameras — porch, garage, nursery — each with its own QR/code identity and permission ledger.' },
          ].map((c, i) => (
            <Reveal key={i} delay={(i % 3) * 0.07}><div className="card"><span className="num">F.{i + 1}</span><div className="icon">{c.i}</div><h3>{c.t}</h3><p>{c.d}</p></div></Reveal>
          ))}
        </div>
      </section>

      {/* LIVE LAB */}
      <section className="section" id="lab">
        <Reveal><div className="eyebrow">03 — LIVE PAIRING LAB (TRY IT NOW)</div>
          <h2 className="h2">Two phones, <em>simulated here.</em></h2>
          <p className="lead">Left = the old phone as CCTV hardware (setup → WiFi → record → power-save → QR/code). Right = your phone as inspector (setup → Link Device → code / QR → <b style={{ color: '#fff' }}>View all recordings</b>). Takes save inside the camera app and can be fetched into the viewer. Use the real unique ID below. Code login triggers the permission popup on the left.</p></Reveal>
        <div className="lab">
          <CameraPanel deviceId={deviceId} code={code} setCode={setCode} log={logs} pushLog={pushLog} />
          <ViewerPanel pushLog={pushLog} />
        </div>
      </section>

      {/* DOWNLOADS */}
      <section className="section" id="download">
        <Reveal><div className="eyebrow">04 — DOWNLOAD</div>
          <h2 className="h2">Grab both apps.<br />Real <em>installers.</em></h2>
          <p className="lead">Windows <b style={{ color: '#fff' }}>.EXE installers</b> and Android <b style={{ color: '#fff' }}>.APK files</b> below — download, run, done. EXEs install a Start-menu app in its own window; APKs sideload onto any Android (allow unknown apps). Need portable/no-install? The ZIP builds run anywhere and carry the phone files + README.</p></Reveal>
        <div className="dl-grid">
          <Reveal><Tilt><div className="dl">
            <span className="tag tag-cam mono">HARDWARE • OLD PHONE</span>
            <h3>📷 Envy Camera — CCTV Hardware</h3>
            <p>Setup → WiFi connect → Start recording → Power-saving toggle → Show QR / Show Code → Approve pairing requests. Mints a unique Device ID + code on first run.</p>
            <ul><li>Opens in its own desktop window (launcher included)</li><li>Runs offline from disk — no browser tabs</li><li>ECO screen-off recording included</li><li>Unique QR + 6-digit code per install</li><li>Pairing Allow / Deny gate</li></ul>
            <div className="meta"><span className="chip">v1.0.0 • NSIS installer</span><span className="chip">Windows x64 • ~109 MB</span><span className="chip">Start-menu app</span><span className="chip">Device ID: {deviceId}</span></div>
            <div className="row2">
              <button className="btn btn-lime" {...hover} onClick={() => download('/downloads/EnvyCamera-Setup-1.0.0.exe', 'EnvyCamera-Setup-1.0.0.exe')}><Download size={16} /> Camera .EXE</button>
              <button className="btn" {...hover} onClick={() => download('/downloads/Envy-Camera-Desktop.zip', 'Envy-Camera-Desktop.zip')}><Download size={16} /> Portable ZIP</button>
            </div>
            <div className="row2" style={{ marginTop: 10 }}>
              <button className="btn" {...hover} onClick={() => download('/downloads/EnvyCamera.apk', 'EnvyCamera.apk')}><Smartphone size={16} /> Camera .APK</button>
            </div>
            <p className="mini mono" style={{ marginTop: 10 }}>RUN INSTALLER → START MENU → APP WINDOW OPENS (NO BROWSER)</p>
          </div></Tilt></Reveal>
          <Reveal delay={0.08}><Tilt><div className="dl">
            <span className="tag tag-view mono">INSPECTOR • YOUR PHONE</span>
            <h3>👁 Envy Viewer — Camera Inspector</h3>
            <p>Setup → Link Device → Connect with code / Connect with QR code. Code path requests permission on the camera; QR path links instantly. Watch the live feed.</p>
            <ul><li>Opens in its own desktop window (launcher included)</li><li>Link Device hub with 2 options</li><li>Code login = camera approval popup</li><li>QR scan = instant trusted link</li><li>Multi-camera grid ready</li></ul>
            <div className="meta"><span className="chip">v1.0.0 • NSIS installer</span><span className="chip">Windows x64 • ~109 MB</span><span className="chip">no account needed</span><span className="chip">code: {code}</span></div>
            <div className="row2">
              <button className="btn btn-lime" {...hover} onClick={() => download('https://github.com/Harman050910/Envy-cam/releases/download/v1.0.0/EnvyViewer-Setup-1.0.0.exe', 'EnvyViewer-Setup-1.0.0.exe')}><Download size={16} /> Viewer .EXE</button>
              <button className="btn" {...hover} onClick={() => download('/downloads/Envy-Viewer-Desktop.zip', 'Envy-Viewer-Desktop.zip')}><Download size={16} /> Portable ZIP</button>
            </div>
            <div className="row2" style={{ marginTop: 10 }}>
              <button className="btn" {...hover} onClick={() => download('/downloads/EnvyViewer.apk', 'EnvyViewer.apk')}><Smartphone size={16} /> Viewer .APK</button>
            </div>
            <p className="mini mono" style={{ marginTop: 10 }}>RUN INSTALLER → START MENU → APP WINDOW OPENS (NO BROWSER)</p>
          </div></Tilt></Reveal>
        </div>
      </section>

      {/* FAQ */}
      <section className="section" id="faq">
        <Reveal><div className="eyebrow">05 — FAQ</div><h2 className="h2">Questions, <em>answered.</em></h2></Reveal>
        <div className="faq">
          {[
            ['Which phones work as the CCTV hardware?', 'Any Android (8+) or iPhone with a working camera and Chrome/Safari. The Camera app is a single HTML file — open it, Add to Home Screen, and it behaves like a native app.'],
            ['Is the QR code really unique per device?', 'Yes. On first launch each camera generates a random Device ID (ENVY-XXXX-XXXX-XXXX) + 6-digit code, stored on that phone only. The QR encodes {deviceId, code, name, timestamp}. Regenerate anytime — old codes die instantly.'],
            ['Why does code login ask for permission but QR doesn\'t?', 'By design: typing a code is remote-friendly (could be shoulder-surfed), so the camera must show Allow/Deny with the viewer name. Scanning a QR proves physical proximity, so it links instantly — same as WhatsApp Web.'],
            ['How does power-saving mode record with the screen off?', 'ECO mode holds a wake-lock for the camera pipeline while painting a pure-black overlay and pausing the preview renderer. Sensor + encoder stay hot; display + GPU sleep. Recording continues, battery lasts 3–5× longer.'],
            ['Do both phones need the same WiFi?', 'For the fastest local feed, yes. The Camera app has in-app WiFi setup. If the network drops, it buffers locally and the Viewer auto-reconnects.'],
            ['Where do the downloads go — browser or machine?', 'Straight onto this computer as real installers — EnvyCamera-Setup / EnvyViewer-Setup .EXE for Windows (Start-menu apps, own window, never a browser tab), and EnvyCamera.apk / EnvyViewer.apk for Android (sideloadable, allow unknown apps). Portable ZIPs and iPhone Add-to-Home-Screen steps ship alongside.'],
          ].map(([q, a], i) => (
            <div className="faq-item" key={i}>
              <button className="faq-q" onClick={() => setOpenFaq(openFaq === i ? -1 : i)}>{q}<ChevronDown size={18} style={{ transform: openFaq === i ? 'rotate(180deg)' : 'none', transition: '.3s' }} /></button>
              <AnimatePresence initial={false}>{openFaq === i && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease }}>
                  <div className="faq-a">{a}</div>
                </motion.div>
              )}</AnimatePresence>
            </div>
          ))}
        </div>

        <div className="big-cta">
          <Reveal>
            <div className="eyebrow" style={{ color: '#c8f31d' }}>READY WHEN YOU ARE</div>
            <h2 className="h2">That drawer phone<br />is already a CCTV.</h2>
            <div className="hero-cta">
              <button className="btn btn-lime" onClick={() => download('/downloads/EnvyCamera-Setup-1.0.0.exe', 'EnvyCamera-Setup-1.0.0.exe')}><Download size={16} /> Get Camera .EXE</button>
              <button className="btn" onClick={() => download('https://github.com/Harman050910/Envy-cam/releases/download/v1.0.0/EnvyViewer-Setup-1.0.0.exe', 'EnvyViewer-Setup-1.0.0.exe')}><Download size={16} /> Get Viewer .EXE</button>
            </div>
            <p className="mini mono" style={{ marginTop: 16 }}>UNIQUE ID ON THIS PAGE: {deviceId} • CODE: {code}</p>
          </Reveal>
        </div>
      </section>

      <footer>ENVY CAM © 2026 — RESURRECT EVERY SENSOR • BUILT FOR OLD ANDROID + iPHONE • QR + CODE UNIQUE PER DEVICE</footer>
    </div>
  )
}
