// Renders the guided demo to an MP4: drives headless Chrome over the DevTools protocol, steps the simulation, grabs a frame each step.
// Usage: node video/record.js   (needs Chrome and ffmpeg)
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1500, H = 1240, FPS = 15, SPEED = 8, SIM_TICKS = 2700;     // 270 sim-seconds shown at 8x -> ~34 s of video
const dir = process.env.FRAMES || '/private/tmp/claude-501/frames';
const url = 'file://' + path.resolve(__dirname, '../prototype/index.html') + '#record';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9333', '--user-data-dir=/private/tmp/claude-501/chrome-rec', '--allow-file-access-from-files', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let page; for (let i = 0; i < 20 && !page; i++) { await sleep(500); try { page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(t => t.type === 'page'); } catch (e) { } }
    const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url }); await sleep(2500);
    const perFrame = SPEED * 10 / FPS; let done = 0, n = 0;                 // ticks of 0.1 s advanced per video frame
    while (done < SIM_TICKS) {
      const step = Math.round((n + 1) * perFrame) - Math.round(n * perFrame);
      await send('Runtime.evaluate', { expression: `window.__rec.advance(${step})` }); done += step;
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      fs.writeFileSync(path.join(dir, 'f' + String(n++).padStart(4, '0') + '.jpg'), Buffer.from(r.result.data, 'base64'));
    }
    console.log('frames:', n);
  } finally { proc.kill(); }
  const out = path.resolve(__dirname, 'demo.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%04d.jpg'), '-vf', 'scale=1440:-2', '-c:v', 'libx264', '-crf', '27', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(dir, 'f0120.jpg'), '-vf', 'scale=1440:-2', path.resolve(__dirname, 'poster.png')]);
  console.log('wrote', out, (fs.statSync(out).size / 1e6).toFixed(1) + ' MB');
})();
