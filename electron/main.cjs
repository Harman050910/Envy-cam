const { app, BrowserWindow, session } = require('electron')
const path = require('path')

function resolveApp() {
  try {
    return require(path.join(app.getAppPath(), 'package.json')).envyApp || 'camera'
  } catch {
    return 'camera'
  }
}

const FILES = { camera: 'EnvyCamera.html', viewer: 'EnvyViewer.html' }
const TITLES = { camera: 'Envy Camera — CCTV Hardware', viewer: 'Envy Viewer — Camera Inspector' }
const SIZES = { camera: [480, 880], viewer: [520, 880] }

function createWindow() {
  const kind = resolveApp()
  const [w, h] = SIZES[kind] || [500, 880]
  const win = new BrowserWindow({
    width: w,
    height: h,
    minWidth: 380,
    minHeight: 620,
    title: TITLES[kind],
    autoHideMenuBar: true,
    backgroundColor: '#07090d',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  })
  win.setMenuBarVisibility(false)

  // Grant camera/mic to our local app files so getUserMedia works.
  // Electron checks permissions in two places: the "check" handler answers
  // whether access is already allowed, and the "request" handler answers the
  // prompt. Both must allow media, otherwise getUserMedia rejects and the app
  // falls back to the synthetic demo feed.
  const MEDIA_PERMS = new Set(['media', 'mediaKeySystem', 'camera', 'microphone', 'audioCapture', 'videoCapture'])

  session.defaultSession.setPermissionCheckHandler((_wc, permission) => MEDIA_PERMS.has(permission))

  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    if (MEDIA_PERMS.has(permission)) {
      callback(true)
      return
    }
    callback(false)
  })

  win.loadFile(path.join(process.resourcesPath, FILES[kind]))
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
