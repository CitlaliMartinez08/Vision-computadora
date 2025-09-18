// -------------------- Referencias UI --------------------
let stream = null;
let processing = false;
let timer = null;

const els = {
  video: document.getElementById('video'),
  canvas: document.getElementById('canvas'),
  btnStart: document.getElementById('btnStart'),
  btnStop: document.getElementById('btnStop'),
  countBlinks: document.getElementById('countBlinks'),
  countBrows: document.getElementById('countBrows'),
  countMouth: document.getElementById('countMouth'),
  fps: document.getElementById('fps'),
  mouthThresh: document.getElementById('mouthThresh'),
  browThresh: document.getElementById('browThresh'),
  year: document.getElementById('year'),
  devName: document.getElementById('devName'),
  devEmail: document.getElementById('devEmail')
};

// Footer info via fetch
fetch('assets/programmer.json')
  .then(r => r.json())
  .then(data => {
    els.devName.textContent = data.name || '—';
    els.devEmail.textContent = data.email || '';
    els.devEmail.href = data.email ? `mailto:${data.email}` : '#';
    els.year.textContent = new Date().getFullYear();
  })
  .catch(() => {
    els.year.textContent = new Date().getFullYear();
  });

els.btnStart.addEventListener('click', start);
els.btnStop.addEventListener('click', stop);
const btnReset = document.getElementById('btnReset');
btnReset.addEventListener('click', resetCounters);


// -------------------- Estados --------------------
const state = {
  blinks: 0,
  mouthOpens: 0,
  browRaises: 0,
  eyeClosedFrames: 0,
  eyeOpen: true,
  mouthOpen: false,
  browRaised: false,
  prevGray: null
};

// ⚠️ Declarar antes de ensureCascades para evitar TDZ
var cascadesLoaded = false; // usar var para no caer en zona muerta temporal

// Los clasificadores se inicializan después de cvReady
let classifiers = { face: null, eye: null, mouth: null };

// -------------------- Inicio / fin --------------------
async function start () {
  // Espera a que OpenCV y los modelos estén listos
  await window.cvReady;

  // Inicializar clasificadores AHORA (cv ya existe)
  if (!classifiers.face) {
    if (typeof cv === 'undefined') {
      console.error('OpenCV.js no se cargó. Revisa tu conexión o la URL del script.');
      return;
    }
    classifiers.face = new cv.CascadeClassifier();
    classifiers.eye = new cv.CascadeClassifier();
    classifiers.mouth = new cv.CascadeClassifier();

    if (!ensureCascades()) {
      console.error('No se pudieron cargar las cascadas. Revisa las rutas /haarcascade_*.xml');
      return;
    }
  }

  if (processing) return;
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
  els.video.srcObject = stream;

  await els.video.play();
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  processing = true;
  loop.lastTime = 0;
  loop();
}

function stop () {
  processing = false;
  if (timer) cancelAnimationFrame(timer);
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
}

// -------------------- Clasificadores --------------------
function ensureCascades () {
  if (cascadesLoaded) return true;
  // Los .xml se montan en '/' del FS virtual en opencv-loader.js
  const a = classifiers.face.load('/haarcascade_frontalface_default.xml');
  const b = classifiers.eye.load('/haarcascade_eye_tree_eyeglasses.xml');
  const c = classifiers.mouth.load('/haarcascade_mcs_mouth.xml');
  cascadesLoaded = a && b && c;
  if (!cascadesLoaded) console.warn('Cascadas NO cargadas. ¿Existen los XML en assets/models y se montaron correctamente?');
  return cascadesLoaded;
}

// -------------------- Render / Proceso --------------------
function resizeCanvas () {
  const rect = els.video.getBoundingClientRect();
  els.canvas.width = rect.width;
  els.canvas.height = rect.height;
}

const ctx = els.canvas.getContext('2d');

function loop () {
  if (!processing) return;
  timer = requestAnimationFrame(loop);

  const fps = Math.max(5, Math.min(30, parseInt(els.fps.value || '15', 10)));
  const interval = 1000 / fps;

  if (!loop.lastTime) loop.lastTime = 0;
  const now = performance.now();
  if (now - loop.lastTime < interval) return; // throttle
  loop.lastTime = now;

  processFrame();
}

function processFrame () {
  if (!ensureCascades()) return;

  const vw = els.video.videoWidth;
  const vh = els.video.videoHeight;
  if (!vw || !vh) return;

  // Pintar en canvas visible (overlays)
  ctx.drawImage(els.video, 0, 0, els.canvas.width, els.canvas.height);

  // Capturar frame a resolución nativa para OpenCV
  const cap = document.createElement('canvas');
  cap.width = vw; cap.height = vh;
  const capCtx = cap.getContext('2d');
  capCtx.drawImage(els.video, 0, 0, vw, vh);
  const imgData = capCtx.getImageData(0, 0, vw, vh);

  const frame = new cv.Mat(vh, vw, cv.CV_8UC4);
  frame.data.set(imgData.data);

  const gray = new cv.Mat();
  cv.cvtColor(frame, gray, cv.COLOR_RGBA2GRAY);
  cv.equalizeHist(gray, gray);

  // ---------- Rostro ----------
  const faces = new cv.RectVector();
  classifiers.face.detectMultiScale(gray, faces, 1.1, 3, 0, new cv.Size(60, 60));

  if (faces.size() > 0) {
    const face = faces.get(0);
    drawRectScaled(face, '#0d6efd');

    const faceMat = gray.roi(face);

    // ---------- Ojos ----------
    const eyes = new cv.RectVector();
    classifiers.eye.detectMultiScale(faceMat, eyes, 1.15, 3, 0, new cv.Size(18, 18));
    const eyesDetected = eyes.size() >= 1;

    // FSM parpadeo (abierto->cerrado->abierto)
    if (eyesDetected) {
      if (!state.eyeOpen && state.eyeClosedFrames > 1) {
        state.blinks++;
        els.countBlinks.textContent = state.blinks;
      }
      state.eyeOpen = true;
      state.eyeClosedFrames = 0;
    } else {
      state.eyeClosedFrames++;
      if (state.eyeClosedFrames > 2) state.eyeOpen = false;
    }

    for (let i = 0; i < eyes.size(); i++) {
      const e = eyes.get(i);
      const abs = new cv.Rect(face.x + e.x, face.y + e.y, e.width, e.height);
      drawRectScaled(abs, '#198754');
    }

    // ---------- Boca ----------
    const mouthROI = new cv.Rect(0, Math.floor(face.height * 0.55), face.width, Math.floor(face.height * 0.45));
    const mouthMat = faceMat.roi(mouthROI);
    const mouths = new cv.RectVector();
    classifiers.mouth.detectMultiScale(mouthMat, mouths, 1.15, 5, 0, new cv.Size(40, 25));


    let mouthOpenNow = false;
    const mouthThresh = parseFloat(els.mouthThresh.value || '0.5');

    if (mouths.size() > 0) {
      const m = mouths.get(0);
      const mAbs = new cv.Rect(face.x + m.x, face.y + mouthROI.y + m.y, m.width, m.height);
      drawRectScaled(mAbs, '#dc3545');
      const ratio = m.height / m.width;
      mouthOpenNow = ratio > mouthThresh; // heurística
    }

    if (mouthOpenNow) {
  state.mouthFrames++;
  if (state.mouthFrames >= 3 && !state.mouthOpen) { 
    // Solo cuenta después de 3 frames consecutivos
    state.mouthOpens++;
    els.countMouth.textContent = state.mouthOpens;
    state.mouthOpen = true;
  }
} else {
  state.mouthFrames = 0;
  state.mouthOpen = false;
}


    // ---------- Cejas (movimiento) ----------
    const browROI = new cv.Rect(Math.floor(face.width * 0.15), 0, Math.floor(face.width * 0.7), Math.floor(face.height * 0.28));
    const browAbs = new cv.Rect(face.x + browROI.x, face.y + browROI.y, browROI.width, browROI.height);
    drawRectScaled(browAbs, '#ffc107');

    try {
      if (state.prevGray) {
        const prevROI = state.prevGray.roi(new cv.Rect(browAbs.x, browAbs.y, browAbs.width, browAbs.height));
        const currROI = gray.roi(new cv.Rect(browAbs.x, browAbs.y, browAbs.width, browAbs.height));

        const flow = new cv.Mat();
        cv.calcOpticalFlowFarneback(prevROI, currROI, flow, 0.5, 3, 15, 3, 5, 1.1, 0);

        const flows = new cv.MatVector();
        cv.split(flow, flows);
        const dy = flows.get(1); // componente vertical
        const absDy = new cv.Mat();
        cv.absdiff(dy, new cv.Mat(dy.rows, dy.cols, dy.type(), new cv.Scalar(0)), absDy);
        const meanDy = cv.mean(absDy)[0];

        const browThresh = parseFloat(els.browThresh.value || '1.9');
        const browRaisedNow = meanDy > browThresh;

        if (browRaisedNow && !state.browRaised) {
          state.browRaises++;
          els.countBrows.textContent = state.browRaises;
          state.browRaised = true;
        } else if (!browRaisedNow && state.browRaised) {
          state.browRaised = false;
        }

        flow.delete(); flows.delete(); dy.delete(); absDy.delete(); prevROI.delete(); currROI.delete();
      }
    } catch (_) { /* ignorar frame problemático */ }

    faceMat.delete(); eyes.delete(); mouths.delete();
  }

  // Guardar gris actual para flujo óptico
  if (state.prevGray) state.prevGray.delete();
  state.prevGray = gray.clone();

  // Limpieza
  faces.delete();
  frame.delete();
  gray.delete();
}

function drawRectScaled (rect, color) {
  const scaleX = els.canvas.width / els.video.videoWidth;
  const scaleY = els.canvas.height / els.video.videoHeight;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x * scaleX, rect.y * scaleY, rect.width * scaleX, rect.height * scaleY);
}

function resetCounters() {
  // Reinicia los valores de estado
  state.blinks = 0;
  state.mouthOpens = 0;
  state.browRaises = 0;
  state.eyeClosedFrames = 0;
  state.eyeOpen = true;
  state.mouthOpen = false;
  state.browRaised = false;

  // Actualiza los contadores visibles
  els.countBlinks.textContent = 0;
  els.countMouth.textContent = 0;
  els.countBrows.textContent = 0;

  // 🧹 Limpia el canvas para borrar la imagen congelada
  ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);

  // 🎨 Opcional: mostrar un mensaje o fondo tras reset
  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, els.canvas.width, els.canvas.height);
  ctx.fillStyle = '#888';
  ctx.font = '16px sans-serif';
  ctx.fillText('Contadores reiniciados', 10, 25);
}



// Limpieza al salir
window.addEventListener('beforeunload', () => {
  stop();
  if (state.prevGray) state.prevGray.delete();
});