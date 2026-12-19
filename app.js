const $ = id => document.getElementById(id);
const TAMANOS = { ordenador: [1280, 800], movil: [390, 760] };
let PROYECTOS = [];
let actual = null;
let vista = matchMedia("(max-width: 820px)").matches ? "movil" : "ordenador";
let probando = false;

function enlace(el, url) {
  el.hidden = !url;
  if (url) el.href = url;
}

// Texto blanco u oscuro según el color de fondo del proyecto.
function textoSobre(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b > .19 ? "#14201d" : "#ffffff";
}

function medir() {
  const [ancho, alto] = TAMANOS[vista];
  const hueco = $("hueco");
  const maxAlto = Math.max(360, Math.min(innerHeight * .78, 760));
  const escala = Math.min(hueco.clientWidth / ancho, maxAlto / alto, 1);
  const marco = $("marco");
  marco.style.width = ancho * escala + "px";
  marco.style.height = alto * escala + "px";
  marco.style.marginLeft = -ancho * escala / 2 + "px";
  hueco.style.setProperty("--alto", alto * escala + "px");
  const web = marco.querySelector("iframe");
  if (web) {
    web.width = ancho;
    web.height = alto;
    web.style.transform = `scale(${escala})`;
  }
}

function ponerFoto(img) {
  img.src = actual.capturas[vista] + "?v=" + actual.capturas.fecha;
}

// Se enseña la foto guardada. La web real se carga al pulsar «Probar aquí».
// Si todavía no hay foto, se ve la web, pero sin atrapar el scroll ni el teclado.
function pintarPieza() {
  const conWeb = probando || !actual.capturas;
  let pieza = $("marco").firstElementChild;
  if (conWeb && pieza?.tagName !== "IFRAME") {
    pieza = document.createElement("iframe");
    pieza.title = "Vista previa de " + actual.nombre;
    pieza.src = actual.web + (actual.version ? "?v=" + actual.version : "");
    $("marco").replaceChildren(pieza);
  } else if (!conWeb) {
    pieza = document.createElement("img");
    pieza.alt = "Vista previa de " + actual.nombre;
    ponerFoto(pieza);
    $("marco").replaceChildren(pieza);
  }
  if (conWeb) {
    pieza.inert = !probando;
    pieza.style.pointerEvents = probando ? "auto" : "none";
    if (probando) pieza.focus({ preventScroll: true });
  }
  medir();
}

function probar(si) {
  probando = si;
  pintarPieza();
  $("probar").textContent = si ? "Dejar de probar" : "Probar aquí";
  $("probar").setAttribute("aria-pressed", si);
}

function cambiarVista(nueva) {
  vista = nueva;
  document.querySelectorAll("[data-vista]").forEach(b => b.setAttribute("aria-pressed", b.dataset.vista === vista));
  const foto = $("marco").querySelector("img");
  if (foto) ponerFoto(foto);
  medir();
}

function mostrar() {
  const p = PROYECTOS.find(x => "#" + x.id === location.hash) || actual || PROYECTOS[0];
  if (!p || p === actual) return;
  const primera = !actual;
  actual = p;
  document.querySelectorAll("#lista a").forEach(a => {
    if (a.hash === "#" + p.id) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  });
  const escena = document.querySelector(".escena");
  escena.style.setProperty("--escena", p.color);
  escena.style.setProperty("--sobre", textoSobre(p.color));

  $("marco").replaceChildren();
  $("probar").hidden = p.incrustable === false;

  $("nombre").textContent = p.nombre;
  $("descripcion").textContent = p.descripcion;
  $("descripcion").hidden = !p.descripcion;
  document.querySelector(".skills").hidden = !p.skills.length;
  document.querySelector(".prompt").hidden = !p.prompt;
  $("aviso").hidden = !p.ejemplo;
  enlace($("abrir"), p.web);
  enlace($("codigo"), p.codigo);
  $("prompt").textContent = p.prompt;
  $("prompt").scrollTop = 0;
  $("copiar").textContent = "Copiar";
  $("skills").replaceChildren(...p.skills.map(s => {
    const li = document.createElement("li");
    const a = document.createElement(s.enlace ? "a" : "strong");
    if (s.enlace) a.href = s.enlace;
    a.textContent = s.nombre;
    const uso = document.createElement("span");
    uso.textContent = s.uso;
    li.append(a, uso);
    return li;
  }));
  probar(false);
  if (!primera) $("estado").textContent = "Mostrando " + p.nombre;
}

document.querySelectorAll("[data-vista]").forEach(b => b.addEventListener("click", () => cambiarVista(b.dataset.vista)));
$("probar").addEventListener("click", () => probar(!probando));
$("copiar").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(actual.prompt);
    $("copiar").textContent = "Copiado";
    $("estado").textContent = "Prompt copiado";
  } catch {
    getSelection().selectAllChildren($("prompt"));
    $("copiar").textContent = "Texto seleccionado";
    $("estado").textContent = "No se pudo copiar. El texto está seleccionado.";
  }
});
async function iniciar() {
  const respuesta = await fetch("proyectos.json", { cache: "no-cache" });
  if (!respuesta.ok) throw new Error("No se pudo leer proyectos.json");
  const datos = await respuesta.json();
  PROYECTOS = datos.proyectos;
  enlace($("github"), datos.github);
  $("lista").append(...PROYECTOS.map(p => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = "#" + p.id;
    a.textContent = p.nombre;
    li.append(a);
    return li;
  }));
  pintarBiblioteca(PROYECTOS).catch(() => { /* la portada funciona sin las skills */ });
  const vacio = !PROYECTOS.length;
  $("vista").hidden = vacio;
  document.querySelector(".ficha").hidden = vacio;
  if (vacio) return;
  addEventListener("hashchange", mostrar);
  new ResizeObserver(medir).observe($("hueco"));
  cambiarVista(vista);
  mostrar();
}
addEventListener("DOMContentLoaded", () => iniciar().catch(() => {
  $("vista").hidden = true;
  document.querySelector(".ficha").hidden = true;
  const p = document.createElement("p");
  p.textContent = "No se han podido cargar los proyectos. Recarga la página.";
  $("contenido").append(p);
}));
