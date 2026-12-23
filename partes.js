// Modo «por partes»: al pulsar «Probar aquí», la web se carga sin que responda a los clics.
// Al pasar el ratón, cada parte crece un poco. Al pulsarla, la vista hace zoom sobre ella y sale al lado el prompt para hacer solo esa parte.
// Las partes y sus prompts están en «partes» de proyectos.json. Si una web no las tiene, se deducen de su HTML.
let partes = [];
let documento = null; // el de la web cargada
let porPartes = false; // si la vista previa está en este modo
let elegida = null;

// Solo se puede mirar dentro de una web del mismo dominio.
const puedePartes = p => p.incrustable !== false && new URL(p.web, location.href).origin === location.origin;

const seVe = el => el.checkVisibility() && el.getBoundingClientRect().height > 0;

function elementoDe(parte) {
  if (parte.el) return parte.el;
  const visible = () => [...documento.querySelectorAll(parte.selector)].find(seVe);
  // Si está en otra pestaña de la web, «abrir» es el botón que la enseña.
  if (!visible() && parte.abrir) documento.querySelector(parte.abrir)?.click();
  return visible();
}

// La parte más interior que contiene el punto señalado.
function parteEn(nodo) {
  for (let el = nodo; el && el.nodeType === 1; el = el.parentElement) {
    const parte = partes.find(p => p.el ? p.el === el : el.matches(p.selector));
    if (parte) return { parte, el };
  }
  return null;
}

// Al pasar el ratón: crece hacia dentro de la pantalla, para no salirse por los bordes.
function senalar(dada) {
  const el = elegida ? null : dada?.el;
  documento.querySelectorAll("[data-parte=activa]").forEach(x => { if (x !== el) x.dataset.parte = ""; });
  if (!el || el.dataset.parte === "activa") return;
  const { innerWidth: w, innerHeight: h } = documento.defaultView;
  const r = el.getBoundingClientRect();
  const eje = (inicio, tam, total) => tam < total
    ? Math.max(0, Math.min(1, (inicio - 8) / Math.max(1, total - tam - 16))) * tam
    : total / 2 - inicio;
  el.style.setProperty("--parte-x", eje(r.left, r.width, w) + "px");
  el.style.setProperty("--parte-y", eje(r.top, r.height, h) + "px");
  el.style.setProperty("--parte-escala", Math.max(1.03, Math.min(1.08, (w - 16) / r.width, (h - 16) / r.height)));
  el.dataset.parte = "activa";
}

// Lo que se ve dentro de una parte: muchas ocupan todo el ancho, pero su contenido no.
function contenidoDe(el, r) {
  const cajas = [], textos = documento.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n; (n = textos.nextNode());) {
    if (!n.data.trim()) continue;
    const rango = documento.createRange();
    rango.selectNodeContents(n);
    cajas.push(...rango.getClientRects());
  }
  for (const x of el.querySelectorAll("img,svg,canvas,video,input,select,textarea,button")) cajas.push(x.getBoundingClientRect());
  const c = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const b of cajas) {
    if (!b.width || !b.height) continue;
    c.left = Math.min(c.left, b.left); c.right = Math.max(c.right, b.right);
    c.top = Math.min(c.top, b.top); c.bottom = Math.max(c.bottom, b.bottom);
  }
  if (c.left === Infinity) return r;
  const w = documento.defaultView.innerWidth, aire = w * .025;
  return {
    left: Math.max(0, Math.max(r.left, c.left) - aire), right: Math.min(w, Math.min(r.right, c.right) + aire),
    top: Math.max(r.top, c.top) - aire, bottom: Math.min(r.bottom, c.bottom) + aire
  };
}

// Alto de la web que queda a la vista: sin sitio al lado, el panel del prompt tapa la parte de abajo.
function altoLibre(w, h) {
  if (junto.matches) return h;
  const escena = $("vista"), barra = escena.querySelector(".barra").offsetHeight + 34, arriba = innerWidth <= 820 ? 64 : 84;
  const escala = Math.min((innerWidth - (innerWidth <= 820 ? 24 : 320)) / w, (escena.offsetHeight - arriba - barra) / h, 1);
  return Math.max(120, Math.min(h, (innerHeight - $("parte").offsetHeight - arriba - 12) / escala));
}

// Acerca la vista a la parte elegida, o la devuelve a su sitio si no hay ninguna.
function encuadrar() {
  const web = documento?.defaultView.frameElement, el = elegida?.el;
  if (!web) return;
  documento.documentElement.toggleAttribute("data-zoom", !!el);
  senalar(null);
  // Las demás partes se atenúan: la elegida queda sola, sin recuadros.
  documento.querySelectorAll("[data-parte]").forEach(x => { x.dataset.parte = el && !x.contains(el) && !el.contains(x) ? "fuera" : ""; });
  if (!el) { web.style.transform = ""; return; }
  const v = documento.defaultView, w = v.innerWidth, h = v.innerHeight, libre = altoLibre(w, h);
  let r = el.getBoundingClientRect();
  // Se mueve la web y no scrollIntoView, que desplazaría también la página de fuera.
  v.scrollBy({ top: r.top - Math.max(0, (libre - r.height) / 2), behavior: "instant" });
  r = el.getBoundingClientRect();
  const c = contenidoDe(el, r), ancho = c.right - c.left, alto = c.bottom - c.top;
  const zoom = Math.max(1, Math.min(2.6, w / ancho, libre / alto));
  const mover = (centro, total, hueco) => Math.max(hueco - total * zoom, Math.min(0, hueco / 2 - centro * zoom));
  const y = alto * zoom > libre ? c.top + libre / zoom / 2 : (c.top + c.bottom) / 2; // si no cabe, desde arriba
  web.style.transform = `translate(${mover((c.left + c.right) / 2, w, w)}px,${mover(y, h, libre)}px) scale(${zoom})`;
}

function elegirParte(parte, el) {
  elegida = { parte, el };
  $("parte-nombre").textContent = parte.nombre;
  $("parte-prompt").textContent = parte.prompt ??= deducirPrompt(parte);
  $("parte-prompt").scrollTop = 0;
  $("copiar-parte").textContent = "Copiar prompt";
  $("parte").hidden = false;
  document.querySelectorAll("#partes button").forEach(b => b.setAttribute("aria-pressed", b.textContent === parte.nombre));
  $("estado").textContent = "Prompt de la parte: " + parte.nombre;
  encuadrar();
  colocar();
  $("vista").scrollIntoView();
}

function cerrarParte() {
  elegida = null;
  $("parte").hidden = true;
  document.querySelectorAll("#partes button").forEach(b => b.setAttribute("aria-pressed", "false"));
  encuadrar();
  colocar();
}

// Con sitio, el prompt va junto al cuadro, desde donde empieza al crecer hasta la barra.
const junto = matchMedia("(min-width:1000px) and (min-height:640px)");
function colocar() {
  const panel = $("parte"), escena = $("vista"), arriba = 84;
  panel.style.setProperty("--parte-arriba", escena.offsetTop + arriba + "px");
  panel.style.setProperty("--parte-alto", escena.offsetHeight - arriba - escena.querySelector(".barra").offsetHeight - 34 + "px");
  Galeria.apartar(!panel.hidden && junto.matches ? panel.offsetWidth + innerWidth - panel.getBoundingClientRect().right : 0);
  window.Fondo?.medirCalma();
}

// Lo llama app.js al empezar o dejar de probar y al cambiar de proyecto.
function salirDePartes() {
  porPartes = false;
  documento = null;
  cerrarParte();
}

function pintarPartes() {
  $("partes").replaceChildren(...partes.map(parte => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tranquilo";
    b.textContent = parte.nombre;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => elegirDesdeLista(parte));
    li.append(b);
    return li;
  }));
  $("ver-partes").hidden = partes.length > 0;
}

function elegirDesdeLista(parte) {
  if (!porPartes) probar(true);
  elegirParte(parte, documento && elementoDe(parte));
}

// Al cambiar de proyecto.
function prepararPartes(p) {
  partes = (p.partes || []).map(x => ({ ...x }));
  $("zona-partes").hidden = !puedePartes(p);
  pintarPartes();
}

// La web ha terminado de cargar en el cuadro.
function conectarPartes(web) {
  documento = web.contentDocument;
  if (!documento?.body) { documento = null; probar(false); return; }
  const ventana = documento.defaultView;
  const estilo = documento.createElement("style");
  estilo.textContent = `html{overflow-x:clip}
[data-parte]{transition:scale .2s cubic-bezier(.2,0,0,1),opacity .35s ease!important}
[data-parte=activa]{scale:var(--parte-escala)!important;transform-origin:var(--parte-x) var(--parte-y)!important}
[data-zoom] [data-parte]{transition:opacity .35s ease!important;scale:none!important}
[data-parte=fuera]{opacity:.12!important}
*{cursor:default!important}[data-parte],[data-parte] *{cursor:zoom-in!important}[data-zoom] *{cursor:zoom-out!important}
@media (prefers-reduced-motion:reduce){[data-parte]{transition:none!important}}`;
  documento.head.append(estilo);
  if (!partes.length) {
    partes = deducirPartes();
    pintarPartes();
  }
  partes.forEach(p => (p.el ? [p.el] : documento.querySelectorAll(p.selector)).forEach(el => { el.dataset.parte = ""; }));
  documento.querySelectorAll("canvas").forEach(el => { el.dataset.parte = ""; }); // los fondos animados también se atenúan

  // La web no recibe nada: ni clics, ni arrastres, ni teclas.
  for (const tipo of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "dblclick", "submit", "dragstart", "keydown", "keyup"]) {
    ventana.addEventListener(tipo, e => {
      e.stopImmediatePropagation();
      if (!tipo.startsWith("touch") && e.cancelable) e.preventDefault();
    }, { capture: true, passive: false });
  }
  const pestanas = partes.map(p => p.abrir).filter(Boolean).join();
  ventana.addEventListener("click", e => {
    if (!e.isTrusted) return; // lo ha pulsado elementoDe
    if (pestanas && e.target.closest(pestanas)) { if (elegida) cerrarParte(); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    const dada = parteEn(e.target);
    // Con el zoom puesto, pulsar la misma parte o fuera de todas lo quita.
    if (dada && dada.el !== elegida?.el) elegirParte(dada.parte, dada.el);
    else if (elegida) cerrarParte();
  }, true);
  ventana.addEventListener("pointermove", e => {
    if (e.pointerType !== "touch") senalar(parteEn(e.target));
  }, true);
  documento.documentElement.addEventListener("pointerleave", () => senalar(null));
  ventana.addEventListener("resize", () => { // al pasar de ordenador a móvil
    if (elegida && !(elegida.el && seVe(elegida.el))) elegida.el = elementoDe(elegida.parte);
    encuadrar();
  });

  if (elegida) {
    elegida.el = elementoDe(elegida.parte);
    encuadrar();
    setTimeout(() => { if (documento === web.contentDocument && elegida) encuadrar(); }, 900); // cuando acaba su entrada
  }
}

// --- Webs sin partes escritas a mano ---

const TIPOS = { HEADER: "Cabecera", NAV: "Menú", FOOTER: "Pie", FORM: "Formulario", ASIDE: "Lateral", SECTION: "Sección", ARTICLE: "Artículo", UL: "Lista", OL: "Lista", CANVAS: "Dibujo", MAIN: "Contenido" };
const corto = (t, max) => (t = (t || "").replace(/\s+/g, " ").trim()).length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;

function deducirPartes() {
  const dentro = "header,nav,footer,form,aside,section,article,main>*,body>*:not(main)";
  const alto = documento.documentElement.scrollHeight;
  const usados = new Set();
  return [...documento.querySelectorAll(dentro)].filter(el => {
    const r = el.getBoundingClientRect();
    return seVe(el) && r.width >= 80 && r.height >= 24 && !(el.children.length > 1 && r.height > alto * .9);
  }).slice(0, 12).map(el => {
    const titulo = corto(el.getAttribute("aria-label") || el.querySelector("h1,h2,h3,h4")?.textContent, 32);
    const tipo = TIPOS[el.tagName] || "Bloque";
    const base = titulo ? tipo + ": " + titulo : tipo;
    let nombre = base;
    for (let n = 2; usados.has(nombre); n++) nombre = base + " " + n;
    usados.add(nombre);
    return { nombre, el };
  });
}

function color(c) {
  const [r, g, b, a = 1] = (c.match(/[\d.]+/g) || []).map(Number);
  if (!c.startsWith("rgb")) return c;
  return a === 0 ? "" : "#" + [r, g, b].map(n => Math.round(n).toString(16).padStart(2, "0")).join("") + (a < 1 ? " al " + Math.round(a * 100) + " %" : "");
}

function fondoDe(el) {
  for (; el; el = el.parentElement) {
    const c = color(documento.defaultView.getComputedStyle(el).backgroundColor);
    if (c) return c;
  }
  return "#ffffff";
}

function deducirPrompt({ nombre, el }) {
  const css = e => documento.defaultView.getComputedStyle(e);
  const letra = e => { const s = css(e); return `${s.fontFamily.split(",")[0].replace(/["']/g, "")}, ${Math.round(parseFloat(s.fontSize))}px, grosor ${s.fontWeight}, color ${color(s.color)}`; };
  const s = css(el), r = el.getBoundingClientRect();
  const textos = (sel, max) => [...new Set([...el.querySelectorAll(sel)].filter(seVe).map(e => corto(e.innerText || e.placeholder, 160)).filter(Boolean))].slice(0, max);
  const lineas = (titulo, lista) => lista.length ? [titulo + ":", ...lista.map(t => "- " + t)] : [];
  const h = el.querySelector("h1,h2,h3,h4");
  const boton = el.querySelector("button,[type=submit]");
  const campos = [...el.querySelectorAll("input:not([type=hidden]),select,textarea")].map(c => corto(c.labels?.[0]?.firstChild?.textContent || c.getAttribute("aria-label") || c.placeholder || c.name, 60)).filter(Boolean);
  const reparto = s.display.includes("grid") ? `rejilla de ${s.gridTemplateColumns.split(" ").length} columnas, separación ${s.gap}`
    : s.display.includes("flex") ? `elementos en ${s.flexDirection.startsWith("column") ? "columna" : "fila"}, separación ${s.gap}` : "un elemento debajo de otro";
  return [
    `Haz solo esta parte de una web: ${nombre}. No hagas el resto de la página.`,
    `Es de «${actual.nombre}»${actual.descripcion ? ": " + actual.descripcion : "."}`,
    "",
    ...lineas("Títulos", textos("h1,h2,h3,h4", 8)),
    ...lineas("Textos", textos("p,li:not(:has(p)),dd,blockquote", 8)),
    ...lineas("Enlaces y botones", textos("a,button", 10)),
    ...lineas("Campos", campos.slice(0, 10)),
    ...(el.querySelector("img,svg,canvas,video") || el.tagName === "CANVAS" ? ["Lleva imágenes o dibujos: usa los tuyos o deja un hueco del mismo tamaño."] : []),
    "",
    "Aspecto:",
    `- Tamaño: ${Math.round(r.width)} × ${Math.round(r.height)} px en una pantalla de ${documento.defaultView.innerWidth} px. Relleno: ${s.padding}.`,
    `- Composición: ${reparto}.`,
    `- Fondo: ${fondoDe(el)}. Esquinas: ${s.borderRadius}.`,
    `- Texto: ${letra(el)}.`,
    ...(h ? [`- Título: ${letra(h)}.`] : []),
    ...(boton ? [`- Botón: ${letra(boton)}, fondo ${fondoDe(boton)}, esquinas ${css(boton).borderRadius}.`] : []),
    "",
    "Usa HTML semántico, CSS y, solo si hace falta, JavaScript sin librerías. Tiene que verse bien a 390 px sin scroll horizontal, funcionar con teclado y respetar prefers-reduced-motion.",
    ...(actual.codigo ? ["Referencia: " + actual.codigo] : [])
  ].join("\n").replace(/\n{3,}/g, "\n\n");
}

$("copiar-parte").addEventListener("click", () => copiarTexto($("parte-prompt"), $("copiar-parte")));
$("cerrar-parte").addEventListener("click", () => {
  const boton = document.querySelector("#partes [aria-pressed=true]");
  cerrarParte();
  boton?.focus({ preventScroll: true });
});
$("ver-partes").addEventListener("click", () => probar(true));
addEventListener("resize", () => { if (!$("parte").hidden) { encuadrar(); colocar(); } });
