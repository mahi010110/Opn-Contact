
let genP = null;
function loadGen(){
  return genP || (genP = import('../assets/vendor/qrcode-generator.mjs')
    .then(m => m.qrcode, e => { genP = null; throw e; }));
}
export async function makeQrSvg(text){
  const qrcode = await loadGen();
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

let jsqrP = null;
function loadJsQR(){
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return jsqrP || (jsqrP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'assets/vendor/jsQR.js';
    s.onload = () => res(window.jsQR);
    s.onerror = () => rej(new Error('vendor'));
    document.head.append(s);
  }));
}
export async function startScan(video, onCode){
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }, audio: false
    });
  } catch (e) {
    throw new Error(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      ? 'camera-refusee' : 'camera-absente');
  }
  video.srcObject = stream;
  await video.play().catch(() => {});
  let detector = null;
  if ('BarcodeDetector' in window){
    try { detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) {}
  }
  const jsQR = detector ? null : await loadJsQR();
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  let stopped = false, found = false, lastRaw = '';
  const tick = async () => {
    if (stopped) return;
    if (video.readyState >= 2 && !found){
      try {
        let raw = '';
        if (detector){
          const codes = await detector.detect(video);
          raw = (codes[0] && codes[0].rawValue) || '';
        } else {
          cv.width = video.videoWidth;
          cv.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          const d = ctx.getImageData(0, 0, cv.width, cv.height);
          const r = jsQR(d.data, d.width, d.height);
          raw = (r && r.data) || '';
        }
        if (raw && raw !== lastRaw){
          lastRaw = raw;
          found = !onCode(raw);
        }
      } catch (e) {}
    }
    if (!stopped) setTimeout(tick, 200);
  };
  tick();
  return () => { stopped = true; stream.getTracks().forEach(t => t.stop()); };
}
