// Galería de la portada: cada web es un cuadro colgado delante de la piedra.
// Aquí solo está el movimiento y el dibujo de los cuadros; los datos los pone app.js.
const Galeria = (() => {
  const TAMANOS = { ordenador: [1280, 800], movil: [390, 760] };
  const reducido = matchMedia("(prefers-reduced-motion: reduce)");
  const caja = document.getElementById("galeria"), escena = document.getElementById("vista");
  const limitar = (x, a, b) => Math.max(a, Math.min(b, x));
  const mezcla = (a, b, t) => a + (b - a) * t;

  let cuadros = [], vista = "ordenador", alElegir = () => {};
  let puesto = 0, meta = 0, vel = 0;          // qué cuadro está en el centro (con decimales al moverse)
  let angulo = 0, velAngulo = 0;              // balanceo de los cuadros
  let grande = 0, velGrande = 0, probando = false;
  let aparte = 0, velAparte = 0, panel = 0, metaPanel = 0; // sitio para el prompt de una parte
  let giro = 1, porGirar = false;             // media vuelta al cambiar ordenador/móvil
  let ancho = 0, alto = 0, arriba = 0, fotograma = 0, antes = 0;
  let arrastre = null, arrastrado = false;

  const anillo = () => cuadros.length > 2;    // con tres o más, la galería da la vuelta
  const indice = n => ((n % cuadros.length) + cuadros.length) % cuadros.length;

  function medir() {
    const r = caja.getBoundingClientRect();
    ancho = r.width;
    alto = r.height;
    arriba = r.top + scrollY;
    pedir();
  }

  function cargarFoto(c) {
    if (!c.p.capturas) return;
    const src = c.p.capturas[vista] + "?v=" + c.p.capturas.fecha;
    if (c.img.getAttribute("src") !== src) c.img.src = src;
  }

  function dibujar() {
    const [w, h] = TAMANOS[vista], n = cuadros.length;
    if (!n || !ancho) return;
    const normal = Math.min((innerWidth <= 820 ? ancho - 48 : Math.max(ancho * .55, 640)) / w, alto / h, 1);
    // Al probar, el cuadro crece en su sitio hasta donde deja la barra.
    const barra = escena.querySelector(".barra").offsetHeight + 34;
    const tope = innerWidth <= 820 ? 64 : 84;
    const inicio = arriba - escena.offsetTop;
    const crecido = Math.min((innerWidth - (innerWidth <= 820 ? 24 : 320)) / w, (escena.offsetHeight - tope - barra) / h, 1);
    const central = mezcla(mezcla(normal, Math.max(normal, crecido), grande), Math.min(Math.max(normal, crecido), (innerWidth - panel - 120) / w), aparte);
    const vecino = normal * (innerWidth <= 820 ? .62 : .5);
    const aire = innerWidth <= 820 ? 22 : 46;
    cuadros.forEach((c, i) => {
      let d = i - puesto;
      if (anillo()) d = ((d + n / 2) % n + n) % n - n / 2;
      const a = Math.abs(d), cerca = Math.min(a, 1), s = mezcla(central, vecino, cerca);
      const salto = w * (central + vecino) / 2 + aire;
      const x = Math.sign(d) * (cerca * salto + Math.max(0, a - 1) * (w * vecino + aire)) - aparte * panel / 2;
      // Cada vecino cuelga a su altura.
      const cae = cerca * (innerWidth <= 820 ? 40 : 96 + i * 37 % 70) + (inicio - tope) * -grande * (1 - cerca);
      const borde = anillo() ? limitar((n / 2 - a) * 2.5, 0, 1) : 1;
      const ver = borde * limitar(3.4 - a, 0, 1) * (1 - .8 * grande * cerca) * (1 - aparte * cerca);
      const visible = ver > .01 && Math.abs(x) - w * s / 2 < innerWidth / 2 + 60;
      c.li.style.visibility = visible ? "" : "hidden";
      if (!visible) return;
      if (a < 2.5) cargarFoto(c);
      const rota = angulo * mezcla(1, 1.5, cerca) * (1 - grande);
      c.li.style.transform = `translate3d(${x.toFixed(2)}px,${(cae - 170).toFixed(2)}px,0) rotate(${rota.toFixed(3)}deg) translateY(170px) scale(${s.toFixed(5)}) scaleX(${Math.abs(giro).toFixed(3)})`;
      c.li.style.opacity = ver.toFixed(3);
      c.li.style.zIndex = 100 - Math.round(a * 10);
      c.velo.style.opacity = (cerca * .5).toFixed(3);
    });
  }

  function paso(ahora) {
    fotograma = 0;
    const dt = limitar((ahora - antes) / 1000, .001, .034);
    antes = ahora;
    let vivo = Boolean(arrastre);
    if (reducido.matches) {
      if (!arrastre) puesto = meta;
      vel = angulo = velAngulo = velGrande = 0;
      grande = probando ? 1 : 0;
      aparte = metaPanel ? 1 : 0;
      velAparte = 0;
      if (porGirar) { porGirar = false; aplicarVista(); }
      giro = 1;
    } else {
      const previa = vel;
      if (!arrastre) {
        // Muelle casi crítico: llega rápido y se puede cambiar de destino a medias.
        vel += ((meta - puesto) * 105 - vel * 19) * dt;
        puesto += vel * dt;
        if (Math.abs(meta - puesto) < .0006 && Math.abs(vel) < .006) { puesto = meta; vel = 0; }
      }
      // Los cuadros cuelgan: la aceleración los balancea y vuelven solos.
      velAngulo += ((vel - previa) / dt * .55 - angulo * 46 - velAngulo * 5.2) * dt;
      angulo = limitar(angulo + velAngulo * dt, -7, 7);
      velGrande += (((probando ? 1 : 0) - grande) * 150 - velGrande * 23) * dt;
      grande += velGrande * dt;
      if (Math.abs((probando ? 1 : 0) - grande) < .0008 && Math.abs(velGrande) < .01) { grande = probando ? 1 : 0; velGrande = 0; }
      const lado = metaPanel ? 1 : 0;
      velAparte += ((lado - aparte) * 150 - velAparte * 23) * dt;
      aparte += velAparte * dt;
      if (Math.abs(lado - aparte) < .0008 && Math.abs(velAparte) < .01) { aparte = lado; velAparte = 0; }
      if (porGirar) {
        giro -= dt / .13;
        if (giro <= 0) { giro = 0; porGirar = false; aplicarVista(); }
      } else giro = Math.min(1, giro + dt / .17);
      vivo ||= puesto !== meta || vel !== 0 || Math.abs(angulo) > .02 || Math.abs(velAngulo) > .05 || giro < 1 || porGirar || grande !== (probando ? 1 : 0) || aparte !== lado;
      if (!vivo) angulo = velAngulo = 0;
    }
    dibujar();
    if (vivo) fotograma = requestAnimationFrame(paso);
  }
  function pedir() {
    if (fotograma) return;
    antes = performance.now() - 16;
    fotograma = requestAnimationFrame(paso);
  }

  function aplicarVista() {
    const [w, h] = TAMANOS[vista];
    for (const c of cuadros) {
      c.li.style.width = w + "px";
      c.li.style.height = h + "px";
      c.li.style.marginLeft = -w / 2 + "px";
      c.li.dataset.forma = vista;
      c.img.removeAttribute("src");
      const web = c.li.querySelector("iframe");
      if (web) { web.width = w; web.height = h; }
    }
  }

  function montar(proyectos, avisar) {
    alElegir = avisar;
    caja.replaceChildren(...proyectos.map((p, i) => {
      const li = document.createElement("div"), img = document.createElement("img");
      const velo = document.createElement("div"), titulo = document.createElement("p");
      li.className = "cuadro";
      li.style.setProperty("--proyecto", p.color);
      titulo.textContent = p.nombre;
      img.alt = "";
      img.decoding = "async";
      img.draggable = false;
      img.hidden = !p.capturas;
      velo.className = "velo";
      li.append(titulo, img, velo);
      li.addEventListener("click", () => { if (!arrastrado && i !== indice(meta)) alElegir(i); });
      cuadros.push({ p, li, img, velo });
      return li;
    }));
    aplicarVista();
    new ResizeObserver(medir).observe(caja);
    addEventListener("resize", medir);
    document.fonts?.ready.then(medir);
    medir();
  }

  // Va al cuadro i por el camino más corto.
  function ir(i, deGolpe) {
    let salto = i - indice(meta);
    const n = cuadros.length;
    if (anillo() && Math.abs(salto) > n / 2) salto -= Math.sign(salto) * n;
    meta += salto;
    if (deGolpe) puesto = meta;
    cuadros.forEach((c, k) => {
      c.li.classList.toggle("activo", k === i);
      c.img.alt = k === i ? "Vista previa de " + c.p.nombre : "";
    });
    pedir();
  }
  function mover(n) {
    const i = anillo() ? indice(meta + n) : limitar(meta + n, 0, cuadros.length - 1);
    if (i !== indice(meta)) alElegir(i);
  }

  function cambiarVista(nueva, deGolpe) {
    if (nueva === vista && !deGolpe) return;
    vista = nueva;
    if (deGolpe) aplicarVista();
    else porGirar = true;
    pedir();
  }

  // Safari no pasa el foco a la web con iframe.focus(): hace falta pedirlo a su ventana.
  const enfocar = marco => { marco.focus({ preventScroll: true }); marco.contentWindow?.focus(); };

  // El cuadro central se aparta para dejar sitio a un panel de ese ancho. Con 0, vuelve.
  function apartar(sitio) {
    metaPanel = sitio;
    if (sitio) panel = sitio;
    pedir();
  }

  // Enseña la web real dentro del cuadro. Sin foto, se ve la web pero no se puede tocar.
  // Con alCargar (partes.js), la foto sigue a la vista hasta que la web está lista.
  function web(i, conWeb, tocar, alCargar) {
    for (const [k, c] of cuadros.entries()) {
      let marco = c.li.querySelector("iframe");
      if (k !== i || !conWeb) { marco?.remove(); continue; }
      if (marco && (alCargar || marco.dataset.partes)) { marco.remove(); marco = null; }
      if (!marco) {
        marco = document.createElement("iframe");
        marco.title = "Vista previa de " + c.p.nombre;
        [marco.width, marco.height] = TAMANOS[vista];
        marco.addEventListener("load", () => { if (probando && !marco.inert && !alCargar) enfocar(marco); });
        if (alCargar) {
          marco.dataset.partes = "cargando";
          marco.tabIndex = -1;
          marco.addEventListener("load", () => {
            if (!marco.isConnected) return;
            marco.dataset.partes = "lista";
            alCargar(marco);
          }, { once: true });
        }
        marco.src = c.p.web + (c.p.version ? "?v=" + c.p.version : "");
        c.velo.before(marco);
      }
      marco.inert = !tocar;
      if (tocar && !alCargar) enfocar(marco);
    }
    probando = tocar;
    escena.classList.toggle("probando", tocar);
    pedir();
  }

  /* Arrastre, rueda horizontal y teclado */

  const paso1 = () => Math.max(160, TAMANOS[vista][0] * Math.min((ancho - 48) / TAMANOS[vista][0], alto / TAMANOS[vista][1], 1) * .75 + 40);
  caja.addEventListener("pointerdown", e => {
    arrastrado = false;
    if (e.button || probando || cuadros.length < 2) return;
    arrastre = { id: e.pointerId, x: e.clientX, desde: puesto, ultimo: e.clientX, t: e.timeStamp, v: 0 };
  });
  addEventListener("pointermove", e => {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const dx = e.clientX - arrastre.x;
    if (!arrastrado && Math.abs(dx) < 7) return;
    if (!arrastrado) { arrastrado = true; caja.setPointerCapture(e.pointerId); caja.classList.add("arrastrando"); }
    const dt = Math.max(1, e.timeStamp - arrastre.t);
    arrastre.v = mezcla(arrastre.v, (e.clientX - arrastre.ultimo) / dt, .5);
    arrastre.ultimo = e.clientX;
    arrastre.t = e.timeStamp;
    let nuevo = arrastre.desde - dx / paso1();
    if (!anillo()) { const t = limitar(nuevo, 0, cuadros.length - 1); nuevo = t + (nuevo - t) * .3; }
    vel = -arrastre.v * 1000 / paso1();
    puesto = nuevo;
    pedir();
  });
  function soltar(e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const v = e.timeStamp - arrastre.t > 90 ? 0 : arrastre.v;
    arrastre = null;
    caja.classList.remove("arrastrando");
    if (arrastrado) {
      // El impulso cuenta: un gesto corto y rápido también pasa de cuadro.
      vel = -v * 1000 / paso1();
      let destino = Math.round(puesto - limitar(v * 190 / paso1(), -.7, .7));
      if (!anillo()) destino = limitar(destino, 0, cuadros.length - 1);
      const i = indice(destino);
      if (i !== indice(meta)) { meta = destino; alElegir(i); }
      setTimeout(() => { arrastrado = false; });
    }
    pedir();
  }
  addEventListener("pointerup", soltar);
  addEventListener("pointercancel", soltar);

  let rueda = 0, ultimaRueda = 0, gastada = false;
  caja.addEventListener("wheel", e => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // la rueda vertical sigue moviendo la página
    e.preventDefault();
    if (e.timeStamp - ultimaRueda > 140) { rueda = 0; gastada = false; }
    ultimaRueda = e.timeStamp;
    rueda += e.deltaX;
    if (!gastada && Math.abs(rueda) > 45) { gastada = true; mover(Math.sign(rueda)); }
  }, { passive: false });
  escena.addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!n) return;
    e.preventDefault();
    mover(n);
  });
  reducido.addEventListener("change", pedir);

  return { montar, ir, mover, cambiarVista, web, apartar };
})();
