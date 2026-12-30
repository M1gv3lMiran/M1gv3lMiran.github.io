/* Visor 3D: un único WebGLRenderer que se reutiliza con todos los coches.
   El modelo de cada coche solo se descarga al abrir su ficha. */
window.Visor = (function () {
  'use strict';

  var prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var modeloEl = document.getElementById('modelo');
  var modeloGrandeEl = document.getElementById('modeloGrande');
  var estadoModelo = document.getElementById('estadoModelo');
  var estadoTexto = document.getElementById('estadoTexto');
  var overlay = document.getElementById('overlay');
  var guardados = {};          // modelos ya descargados, por id
  var actual = null;           // id del coche que se está enseñando
  var descarga = null;         // AbortController de la descarga en curso

  var renderer = null;
  var scene = null;
  var camera = null;
  var modeloGrupo = null;
  var sizeBox = { x: 4.2, y: 1.4, z: 1.9 };
  var baseDistance = 6.2;

  // Estado orbital suave (ángulos en radianes)
  var targetTheta = 0.68;     // vista 3/4 delantera
  var targetPhi = 1.32;       // ligeramente elevada
  var targetDist = 6.2;
  var curTheta = targetTheta;
  var curPhi = targetPhi;
  var curDist = targetDist;
  var animandoCamara = false;
  var camRafId = null;

  var VISTA = { theta: 0.68, phi: 1.32 };

  function crearSombraContacto(ancho, largo, yBase) {
    var c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(128, 128, 18, 128, 128, 120);
    grad.addColorStop(0, 'rgba(17, 17, 19, 0.22)');
    grad.addColorStop(0.55, 'rgba(17, 17, 19, 0.08)');
    grad.addColorStop(1, 'rgba(17, 17, 19, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);

    var tex = new THREE.CanvasTexture(c);
    var mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9
    });
    var geo = new THREE.PlaneGeometry(ancho * 1.28, largo * 1.28);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = yBase - 0.004;
    return mesh;
  }

  function calcularDistanciaBase(aspect) {
    var safeAspect = Math.max(0.5, aspect || 1);
    var halfW = Math.hypot(sizeBox.x, sizeBox.z) * 0.5;
    var halfH = sizeBox.y * 0.5;
    var vFov = (camera.fov * Math.PI) / 180;
    var tanV = Math.tan(vFov / 2);
    var tanH = tanV * safeAspect;
    var dV = (halfH + halfW * 0.34) / tanV;
    var dH = halfW / tanH;
    return Math.max(dV, dH) * 1.15;
  }

  function actualizarTamanoRenderer(ajustarZoomBase) {
    if (!renderer || !camera) return;
    var contenedor = overlay.open ? modeloGrandeEl : modeloEl;
    var rect = contenedor.getBoundingClientRect();
    var w = Math.max(1, Math.floor(rect.width));
    var h = Math.max(1, Math.floor(rect.height));

    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    var nuevaBase = calcularDistanciaBase(camera.aspect);
    if (ajustarZoomBase || baseDistance <= 0) {
      var ratio = baseDistance > 0 ? targetDist / baseDistance : 1;
      baseDistance = nuevaBase;
      targetDist = clamp(baseDistance * ratio, baseDistance * 0.56, baseDistance * 1.75);
      if (ajustarZoomBase) {
        curDist = targetDist;
      }
    }
    camera.near = Math.max(0.05, baseDistance * 0.02);
    camera.far = baseDistance * 16;
    camera.updateProjectionMatrix();
    renderUnaVez();
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function aplicarCamara() {
    if (!camera) return;
    var sinPhi = Math.sin(curPhi);
    var x = curDist * sinPhi * Math.sin(curTheta);
    var y = curDist * Math.cos(curPhi);
    var z = curDist * sinPhi * Math.cos(curTheta);
    camera.position.set(x, y, z);
    camera.lookAt(0, 0, 0);
  }

  function renderUnaVez() {
    if (!renderer || !scene || !camera) return;
    aplicarCamara();
    renderer.render(scene, camera);
  }

  function solicitarRender() {
    if (!renderer) return;
    if (prefersReduced) {
      curTheta = targetTheta;
      curPhi = targetPhi;
      curDist = targetDist;
      renderUnaVez();
      return;
    }
    if (animandoCamara) return;
    animandoCamara = true;

    function tick() {
      var factor = 0.14;
      var dTheta = targetTheta - curTheta;
      var dPhi = targetPhi - curPhi;
      var dDist = targetDist - curDist;

      curTheta += dTheta * factor;
      curPhi += dPhi * factor;
      curDist += dDist * factor;

      renderUnaVez();

      if (Math.abs(dTheta) > 0.0006 || Math.abs(dPhi) > 0.0006 || Math.abs(dDist) > 0.001) {
        camRafId = window.requestAnimationFrame(tick);
      } else {
        curTheta = targetTheta;
        curPhi = targetPhi;
        curDist = targetDist;
        renderUnaVez();
        animandoCamara = false;
        camRafId = null;
      }
    }

    camRafId = window.requestAnimationFrame(tick);
  }

  function habilitarInteraccion(contenedor, alTap) {
    var punteros = new Map();
    var arrastre = false;
    var sx = 0, sy = 0;
    var movido = false;
    var distInicialPinch = 0;
    var distCamaraPinch = 0;

    function distanciaPinch() {
      var vals = Array.from(punteros.values());
      if (vals.length < 2) return 0;
      var dx = vals[0].x - vals[1].x;
      var dy = vals[0].y - vals[1].y;
      return Math.hypot(dx, dy);
    }

    contenedor.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      contenedor.setPointerCapture && contenedor.setPointerCapture(e.pointerId);

      if (punteros.size === 1) {
        arrastre = true;
        sx = e.clientX;
        sy = e.clientY;
        movido = false;
        contenedor.style.cursor = 'grabbing';
      } else if (punteros.size === 2) {
        arrastre = false;
        movido = true;
        distInicialPinch = distanciaPinch();
        distCamaraPinch = targetDist;
      }
    });

    contenedor.addEventListener('pointermove', function (e) {
      if (!punteros.has(e.pointerId)) return;
      punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (punteros.size === 2 && distInicialPinch > 0) {
        var actual = distanciaPinch();
        if (actual > 10) {
          var escala = distInicialPinch / actual;
          targetDist = clamp(distCamaraPinch * escala, baseDistance * 0.56, baseDistance * 1.75);
          solicitarRender();
        }
        return;
      }

      if (!arrastre) return;
      var dx = e.clientX - sx;
      var dy = e.clientY - sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) movido = true;
      sx = e.clientX;
      sy = e.clientY;

      targetTheta -= dx * 0.0075;
      targetPhi = clamp(targetPhi - dy * 0.0065, 0.28, Math.PI * 0.495);
      solicitarRender();
    });

    function soltar(e) {
      var eraUno = punteros.size === 1;
      punteros.delete(e.pointerId);
      if (punteros.size === 0) {
        contenedor.style.cursor = 'grab';
        // Un pointercancel es el navegador haciendo scroll, no un toque
        if (e.type !== 'pointercancel' && arrastre && eraUno && !movido && typeof alTap === 'function') {
          alTap();
        }
        arrastre = false;
        distInicialPinch = 0;
      }
    }

    contenedor.addEventListener('pointerup', soltar);
    contenedor.addEventListener('pointercancel', soltar);

    contenedor.addEventListener('wheel', function (e) {
      // En la portada la rueda baja por la página; el zoom queda con Ctrl o en la vista ampliada
      if (contenedor === modeloEl && !e.ctrlKey) return;
      e.preventDefault();
      var delta = e.deltaY * 0.0012;
      targetDist = clamp(targetDist * (1 + delta), baseDistance * 0.56, baseDistance * 1.75);
      solicitarRender();
    }, { passive: false });

    contenedor.addEventListener('keydown', function (e) {
      var paso = 0.14;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        targetTheta += paso;
        solicitarRender();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        targetTheta -= paso;
        solicitarRender();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        targetPhi = clamp(targetPhi - paso * 0.6, 0.28, Math.PI * 0.495);
        solicitarRender();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        targetPhi = clamp(targetPhi + paso * 0.6, 0.28, Math.PI * 0.495);
        solicitarRender();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        targetDist = clamp(targetDist * 0.9, baseDistance * 0.56, baseDistance * 1.75);
        solicitarRender();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        targetDist = clamp(targetDist * 1.1, baseDistance * 0.56, baseDistance * 1.75);
        solicitarRender();
      } else if ((e.key === 'Enter' || e.key === ' ') && typeof alTap === 'function') {
        e.preventDefault();
        alTap();
      }
    });
  }

  function abrirOverlay() {
    if (overlay.open || !modeloGrupo) return;
    overlay.showModal();
    modeloGrandeEl.appendChild(renderer.domElement);
    actualizarTamanoRenderer(true);
    modeloGrandeEl.focus();
  }

  // Vale para el botón Volver, para Escape y para el gesto de volver del móvil
  overlay.addEventListener('close', function () {
    if (!renderer) return;
    modeloEl.appendChild(renderer.domElement);
    actualizarTamanoRenderer(true);
    if (actual) modeloEl.focus();
  });
  document.getElementById('btnVolver').addEventListener('click', function () { overlay.close(); });

  habilitarInteraccion(modeloEl, abrirOverlay);
  habilitarInteraccion(modeloGrandeEl, null);

  window.addEventListener('resize', function () {
    if (actual) actualizarTamanoRenderer(true);
  }, { passive: true });

  function prepararEscena() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;

    scene = new THREE.Scene();
    // Reflejos de estudio
    var pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 200);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8798, 0.9));
    [[0xfffaf4, 1.65, 6, 9, 7], [0xeef2f7, 0.9, -7, 4, 5], [0xf6f7fb, 1.25, -3, 6, -8]].forEach(function (l) {
      var luz = new THREE.DirectionalLight(l[0], l[1]);
      luz.position.set(l[2], l[3], l[4]);
      scene.add(luz);
    });
    modeloEl.appendChild(renderer.domElement);
  }

  async function descargar(coche, senal) {
    var r = await fetch(coche.modelo3d, { signal: senal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var lector = r.body.getReader(), trozos = [], leido = 0;
    for (;;) {
      var t = await lector.read();
      if (t.done) break;
      trozos.push(t.value);
      leido += t.value.length;
      estadoTexto.textContent = 'Cargando modelo… ' + Math.min(99, Math.round(100 * leido / coche.peso)) + ' %';
    }
    return new Blob(trozos).arrayBuffer();
  }

  function montar(cargado) {
    var grupo = new THREE.Group();
    grupo.add(cargado);
    cargado.updateMatrixWorld(true);
    var box = new THREE.Box3().setFromObject(cargado);
    var size = box.getSize(new THREE.Vector3());
    cargado.position.sub(box.getCenter(new THREE.Vector3()));
    var medidas = { x: Math.max(0.1, size.x), y: Math.max(0.1, size.y), z: Math.max(0.1, size.z) };
    grupo.add(crearSombraContacto(medidas.x, medidas.z, -medidas.y * 0.5));
    return { grupo: grupo, medidas: medidas };
  }

  function quitar() {
    if (descarga) { descarga.abort(); descarga = null; }
    if (camRafId) { window.cancelAnimationFrame(camRafId); camRafId = null; }
    animandoCamara = false;
    if (modeloGrupo) { scene.remove(modeloGrupo); modeloGrupo = null; }
    actual = null;
    if (overlay.open) overlay.close();
  }

  async function abrir(coche) {
    if (actual === coche.id && modeloGrupo) return;
    quitar();
    actual = coche.id;
    estadoModelo.style.backgroundImage = 'url("' + coche.foto + '")';
    estadoModelo.classList.remove('oculto-suave', 'fallido');
    estadoTexto.textContent = 'Cargando modelo…';
    if (renderer) renderer.domElement.style.visibility = 'hidden';
    var control = descarga = new AbortController();
    try {
      if (!guardados[coche.id]) {
        var datos = await descargar(coche, control.signal);
        guardados[coche.id] = montar(await leerGLB(datos));
      }
      // Mientras se descargaba, puede que se haya abierto otro coche
      if (actual !== coche.id || descarga !== control) return;
      prepararEscena();
      modeloGrupo = guardados[coche.id].grupo;
      sizeBox = guardados[coche.id].medidas;
      scene.add(modeloGrupo);
      targetTheta = curTheta = VISTA.theta;
      targetPhi = curPhi = VISTA.phi;
      camera.aspect = modeloEl.clientWidth / Math.max(1, modeloEl.clientHeight);
      baseDistance = targetDist = curDist = calcularDistanciaBase(camera.aspect);
      actualizarTamanoRenderer(true);
      renderer.domElement.style.visibility = '';
      estadoModelo.style.backgroundImage = '';
      estadoModelo.classList.add('oculto-suave');
    } catch (e) {
      if (control.signal.aborted || actual !== coche.id) return;
      estadoModelo.classList.add('fallido');
      estadoTexto.textContent = 'No se ha podido cargar el modelo 3D. Recarga la página para volver a intentarlo.';
    } finally {
      if (descarga === control) descarga = null;
    }
  }

  return { abrir: abrir, cerrar: quitar };
})();
