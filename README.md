# OpenCV Face Counters (Web)


Aplicación web con **OpenCV.js** que detecta rostro y cuenta **parpadeos**, **alzas de cejas** (por movimiento en la frente) y **aperturas de boca**.


## Requisitos
- Servir el proyecto con un servidor estático (por ejemplo, `npx http-server`), ya que el navegador bloquea `getUserMedia` en `file:///`.
- Poner los modelos Haar en `assets/models/` como en la estructura.


## Cómo funciona
- **Parpadeos**: finitos estados sobre la presencia/ausencia de detección de ojos.
- **Cejas**: flujo óptico Farnebäck en ROI de la frente; umbral configurable.
- **Boca**: razón alto/ancho del rectángulo detectado de la boca.


## Ajustes útiles
- Luz frontal y cámara a 720p suelen mejorar la detección.
- Si hay falsos positivos en boca, sube el umbral `mouthThresh`.
- Si no detecta alzas de cejas, baja ligeramente `browThresh`.


## Créditos
- OpenCV.js
- Modelos Haar (OpenCV contrib).