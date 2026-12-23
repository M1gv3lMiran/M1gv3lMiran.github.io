const $ = id => document.getElementById(id);
// Las skills tienen su propia página: los enlaces antiguos siguen llegando.
if (location.hash === "#biblioteca") location.replace("skills.html");
let PROYECTOS = [];
let actual = null;
let vista = matchMedia("(max-width: 820px)").matches ? "movil" : "ordenador";
let probando = false;
let freno = 0;

function enlace(el, url) {
  el.hidden = !url;
  if (url) el.href = url;
}

// Al probar, primero se ve la web por partes (partes.js). «Usar la web» la deja funcionar con normalidad.
function probar(si, usar = false) {
  const conPartes = si && !usar && puedePartes(actual);
  probando = si;
  salirDePartes();
  porPartes = conPartes;
  Galeria.web(PROYECTOS.indexOf(actual), si || !actual.capturas, si, conPartes ? conectarPartes : null);
  $("usar").hidden = !si || !puedePartes(actual);
  $("usar").textContent = conPartes ? "Usar la web" : "Ver por partes";
  $("abrir").hidden = !$("usar").hidden;
  $("probar").textContent = si ? "Cerrar prueba" : "Probar aquí";
  $("probar").setAttribute("aria-pressed", si);
  if (si) $("vista").scrollIntoView();
  // El fondo se para mientras se usa una web, cuando el cuadro ya ha crecido.
  clearTimeout(freno);
  if (si) freno = setTimeout(() => window.Fondo?.parar("prueba", true), 900);
  else window.Fondo?.parar("prueba", false);
}

function cambiarVista(nueva, deGolpe) {
  vista = nueva;
  document.querySelectorAll("[data-vista]").forEach(b => b.setAttribute("aria-pressed", b.dataset.vista === vista));
  Galeria.cambiarVista(vista, deGolpe);
}

// Al usar la galería, la dirección cambia sin llenar el historial.
function elegir(i) {
  history.replaceState(null, "", "#" + PROYECTOS[i].id);
  mostrar();
}

function mostrar() {
  const p = PROYECTOS.find(x => "#" + x.id === location.hash) || actual || PROYECTOS[0];
  if (!p || p === actual) return;
  const primera = !actual, i = PROYECTOS.indexOf(p);
  if (probando) probar(false);
  actual = p;
  document.querySelectorAll("#lista a").forEach(a => {
    if (a.hash === "#" + p.id) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  });
  document.documentElement.style.setProperty("--proyecto", p.color);
  Galeria.ir(i, primera);

  $("probar").hidden = p.incrustable === false;
  $("nombre").textContent = p.nombre;
  $("puesto").textContent = (i + 1) + " de " + PROYECTOS.length;
  $("descripcion").textContent = p.descripcion;
  $("descripcion").hidden = !p.descripcion;
  document.querySelector(".skills").hidden = !p.skills.length;
  document.querySelector(".prompt").hidden = !p.prompt;
  $("aviso").hidden = !p.ejemplo;
  enlace($("abrir"), p.web);
  enlace($("codigo"), p.codigo);
  document.querySelector(".enlaces").hidden = !p.codigo;
  $("prompt").textContent = p.prompt;
  $("prompt").scrollTop = 0;
  $("copiar").textContent = "Copiar prompt";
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
  prepararPartes(p);
  probar(false);
  window.Fondo?.medirCalma(); // los textos han cambiado de tamaño
  if (primera) return;
  $("estado").textContent = "Mostrando " + p.nombre + ", " + $("puesto").textContent;
  // La luz sale de la vista previa y recorre las runas.
  const r = $("galeria").getBoundingClientRect();
  window.Fondo?.barrido(r.left + r.width / 2, r.top + r.height / 2);
}

document.querySelectorAll("[data-vista]").forEach(b => b.addEventListener("click", () => cambiarVista(b.dataset.vista)));
$("probar").addEventListener("click", () => probar(!probando));
$("usar").addEventListener("click", () => probar(true, porPartes));
$("anterior").addEventListener("click", () => Galeria.mover(-1));
$("posterior").addEventListener("click", () => Galeria.mover(1));
addEventListener("keydown", e => {
  if (e.key !== "Escape" || !probando) return;
  if (elegida) { $("cerrar-parte").click(); return; }
  probar(false);
  $("probar").focus();
});
async function copiarTexto(texto, boton) {
  try {
    await navigator.clipboard.writeText(texto.textContent);
    boton.textContent = "Prompt copiado";
    $("estado").textContent = "Prompt copiado";
  } catch {
    getSelection().selectAllChildren(texto);
    boton.textContent = "Texto seleccionado";
    $("estado").textContent = "No se pudo copiar. El texto está seleccionado.";
  }
}
$("copiar").addEventListener("click", () => copiarTexto($("prompt"), $("copiar")));
// Cualquier enlace a un proyecto lo pone en la galería y sube hasta ella.
document.addEventListener("click", e => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !PROYECTOS.some(p => "#" + p.id === a.hash)) return;
  e.preventDefault();
  if (a.hash !== location.hash) history.pushState(null, "", a.hash);
  mostrar();
  requestAnimationFrame(() => $("vista").scrollIntoView());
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
  const vacio = !PROYECTOS.length;
  $("vista").classList.toggle("vacia", vacio);
  document.querySelector(".ficha").hidden = document.querySelector(".todas").hidden = vacio;
  if (vacio) return;
  document.querySelector(".todas").hidden = $("anterior").hidden = $("posterior").hidden = PROYECTOS.length < 2;
  addEventListener("hashchange", mostrar);
  addEventListener("popstate", mostrar);
  cambiarVista(vista, true);
  Galeria.montar(PROYECTOS, elegir);
  mostrar();
}
addEventListener("DOMContentLoaded", () => iniciar().catch(() => {
  $("vista").classList.add("vacia");
  document.querySelector(".ficha").hidden = document.querySelector(".todas").hidden = true;
  const p = document.createElement("p");
  p.textContent = "No se han podido cargar los proyectos. Recarga la página.";
  $("contenido").append(p);
}));
