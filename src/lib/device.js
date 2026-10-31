export function getOrCreateDeviceId(key = 'envy_device_id') {
  try {
    let id = localStorage.getItem(key)
    if (!id) {
      const arr = new Uint8Array(16)
      crypto.getRandomValues(arr)
      const hex = [...arr].map(b => b.toString(16).padStart(2, '0')).join('')
      id = `ENVY-${hex.slice(0, 4).toUpperCase()}-${hex.slice(4, 8).toUpperCase()}-${hex.slice(8, 12).toUpperCase()}`
      localStorage.setItem(key, id)
    }
    return id
  } catch {
    return 'ENVY-' + Math.random().toString(36).slice(2, 10).toUpperCase()
  }
}

export function getOrCreatePairCode(deviceId, key = 'envy_pair_code') {
  try {
    let code = localStorage.getItem(key)
    if (!code) {
      // Derive stable but unique 6-digit code from deviceId + random salt
      let salt = localStorage.getItem(key + '_salt')
      if (!salt) {
        salt = String(Math.floor(100000 + Math.random() * 900000))
        localStorage.setItem(key + '_salt', salt)
      }
      let h = 0
      const s = deviceId + ':' + salt
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
      code = String(100000 + (h % 900000))
      localStorage.setItem(key, code)
    }
    return code
  } catch {
    return String(Math.floor(100000 + Math.random() * 900000))
  }
}

export function regeneratePairCode(key = 'envy_pair_code') {
  try {
    const code = String(Math.floor(100000 + Math.random() * 900000))
    localStorage.setItem(key, code)
    localStorage.setItem(key + '_salt', String(Date.now()))
    return code
  } catch {
    return String(Math.floor(100000 + Math.random() * 900000))
  }
}

export function buildQRPayload(deviceId, code, name = 'ENVY Camera') {
  return JSON.stringify({ app: 'envy-cam', v: 1, deviceId, code, name, ts: Date.now() })
}

export function parseQRPayload(text) {
  try {
    const o = JSON.parse(text)
    if (o && o.deviceId && o.code) return o
    return null
  } catch {
    // allow raw code entry like "123456" or "ENVY-XXXX 123456"
    const m = String(text).match(/(\d{6})/)
    if (m) return { deviceId: null, code: m[1] }
    return null
  }
}

const CH = 'envy_pair_channel'
export function sendPairRequest(deviceId, code, viewerName = 'Viewer') {
  const msg = { type: 'pair-request', deviceId, code, viewerName, ts: Date.now() }
  try {
    localStorage.setItem('envy_last_pair_request', JSON.stringify(msg))
  } catch {}
  try {
    const bc = new BroadcastChannel(CH)
    bc.postMessage(msg)
    setTimeout(() => bc.close(), 500)
  } catch {}
}
