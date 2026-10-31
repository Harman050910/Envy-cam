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

/* ---------- APP ---------- */
export default function App() {
  const [booted, setBooted] = useState(false)
  const [deviceId] = useState(() => getOrCreateDeviceId())
  const [code, setCode] = useState(() => getOrCreatePairCode(deviceId))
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
          <a href="#how">How it works</a><a href="#features">Features</a><a href="#download">Download</a><a href="#faq">FAQ</a>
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
          <motion.div className="hero-cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.05, duration: 0.7 }} />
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
            <div className="row2" style={{ marginTop: 10 }}>
              <button className="btn btn-lime" {...hover} onClick={() => download('/downloads/EnvyCamera.apk', 'EnvyCamera.apk')}><Smartphone size={16} /> Download for mobile</button>
            </div>
            <p className="mini mono" style={{ marginTop: 10 }}>INSTALL ON OLD PHONE → SETUP → START RECORDING</p>
          </div></Tilt></Reveal>
          <Reveal delay={0.08}><Tilt><div className="dl">
            <span className="tag tag-view mono">INSPECTOR • YOUR PHONE</span>
            <h3>👁 Envy Viewer — Camera Inspector</h3>
            <p>Setup → Link Device → Connect with code / Connect with QR code. Code path requests permission on the camera; QR path links instantly. Watch the live feed.</p>
            <ul><li>Opens in its own desktop window (launcher included)</li><li>Link Device hub with 2 options</li><li>Code login = camera approval popup</li><li>QR scan = instant trusted link</li><li>Multi-camera grid ready</li></ul>
            <div className="meta"><span className="chip">v1.0.0 • NSIS installer</span><span className="chip">Windows x64 • ~109 MB</span><span className="chip">no account needed</span><span className="chip">code: {code}</span></div>
            <div className="row2">
              <button className="btn btn-lime" {...hover} onClick={() => download('/downloads/Envy-Viewer-Desktop.zip', 'Envy-Viewer-Desktop.zip')}><Download size={16} /> Download for PC</button>
            </div>
            <div className="row2" style={{ marginTop: 10 }}>
              <button className="btn" {...hover} onClick={() => download('/downloads/EnvyViewer.apk', 'EnvyViewer.apk')}><Smartphone size={16} /> Download for mobile</button>
            </div>
            <p className="mini mono" style={{ marginTop: 10 }}>INSTALL ON YOUR PHONE → LINK DEVICE → WATCH LIVE FEED</p>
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
              <button className="btn" onClick={() => download('/downloads/Envy-Viewer-Desktop.zip', 'Envy-Viewer-Desktop.zip')}><Download size={16} /> Get Viewer for PC</button>
            </div>
            <p className="mini mono" style={{ marginTop: 16 }}>UNIQUE ID ON THIS PAGE: {deviceId} • CODE: {code}</p>
          </Reveal>
        </div>
      </section>

      <footer>ENVY CAM © 2026 — RESURRECT EVERY SENSOR • BUILT FOR OLD ANDROID + iPHONE • QR + CODE UNIQUE PER DEVICE</footer>
    </div>
  )
}
