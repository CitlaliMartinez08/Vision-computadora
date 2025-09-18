
(function () {
  const statusEl = document.getElementById('cvStatus');
  const updateStatus = (msg) => { if (statusEl) statusEl.textContent = msg; };

  const OPENCV_URLS = [
    'https://cdn.jsdelivr.net/npm/opencv.js@4.8.0/opencv.js',
    'https://cdnjs.cloudflare.com/ajax/libs/opencv.js/4.8.0/opencv.js',
    'https://docs.opencv.org/4.x/opencv.js'
  ];

  // Monta un cascade .xml en el FS virtual de OpenCV bajo '/'
  async function mountCascade(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('No se pudo descargar ' + url);
    const buf = await res.arrayBuffer();
    const fileName = url.split('/').pop();
    cv.FS_createDataFile('/', fileName, new Uint8Array(buf), true, false);
  }

  function loadScriptSequential(urls) {
    return new Promise((resolve, reject) => {
      let i = 0;
      const tryNext = () => {
        if (i >= urls.length) return reject(new Error('No se pudo cargar OpenCV.js desde los CDNs'));
        const url = urls[i++];
        const s = document.createElement('script');
        s.async = true;
        s.src = url;
        s.onload = () => resolve(url);
        s.onerror = () => tryNext();
        document.head.appendChild(s);
      };
      tryNext();
    });
  }

  window.cvReady = (async () => {
    updateStatus('cargando OpenCV...');
    await loadScriptSequential(OPENCV_URLS);

    // Espera a que el runtime WASM esté listo
    await new Promise((resolve) => {
      cv['onRuntimeInitialized'] = resolve;
    });

    updateStatus('inicializado');

    // Montar cascadas en '/'
    try {
      await Promise.all([
        mountCascade('assets/models/haarcascade_frontalface_default.xml'),
        mountCascade('assets/models/haarcascade_eye_tree_eyeglasses.xml'),
        mountCascade('assets/models/haarcascade_mcs_mouth.xml')
      ]);
      updateStatus('modelos cargados');
    } catch (err) {
      console.error(err);
      updateStatus('error cargando modelos');
      throw err;
    }
  })();
})();