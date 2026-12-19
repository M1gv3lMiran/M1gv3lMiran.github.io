// Guarda los proyectos en el repositorio con la API de GitHub.
// La clave solo se guarda en este navegador si se marca «Recordar». Nunca va a los archivos.
const $ = id => document.getElementById(id);
const DATOS = "proyectos.json";
const IGNORAR = /(^|\/)(\.git|node_modules|\.DS_Store|Thumbs\.db)(\/|$)/;
const PRIVADO = /(^|\/)(\.env[^/]*|\.npmrc|\.netrc|id_rsa|id_ed25519|credentials\.json|[^/]+\.(pem|key|p12|pfx))$/i;
const GUARDADA = "escaparate-clave";
const COLORES = ["#0f5c46", "#2f58a8", "#d9482f", "#f2b632", "#7a2e4d"];
let clave = "", repo = "", rama = "", datos = null, editando = null, ocupado = false, turno = 0, colorElegido = false;

async function api(ruta, opciones = {}) {
  let r;
  try {
    r = await fetch("https://api.github.com/repos/" + repo + ruta, {
      method: opciones.metodo || "GET",
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + clave, "X-GitHub-Api-Version": "2022-11-28" },
      body: opciones.cuerpo && JSON.stringify(opciones.cuerpo)
    });
  } catch {
    throw new Error("No hay conexión con GitHub. Comprueba internet y vuelve a intentarlo.");
  }
  if (r.ok) return r.json();
  if (r.status === 401) throw new Error("GitHub no acepta la clave. Puede estar mal copiada o caducada.");
  if (r.status === 403 || r.status === 429) throw new Error("GitHub no lo permite. Revisa que la clave tenga «Contents» en «Read and write», o espera unos minutos.");
  if (r.status === 404) throw new Error("No encuentro ese repositorio, o la clave no tiene acceso a él.");
  if (r.status === 409 || r.status === 422) throw new Error("El repositorio cambió o no está listo. Vuelve a intentarlo.");
  throw new Error("GitHub ha respondido con un error (" + r.status + "). Vuelve a intentarlo.");
}

function decir(id, texto, error = false) {
  $(id).textContent = texto;
  $(id).classList.toggle("error", error);
}

const aTexto = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), c => c.charCodeAt(0)));
const aBase64 = archivo => new Promise((bien, mal) => {
  const l = new FileReader();
  l.onload = () => bien(l.result.slice(l.result.indexOf(",") + 1));
  l.onerror = () => mal(new Error("No se pudo leer " + archivo.name));
  l.readAsDataURL(archivo);
});

// Lee siempre la última versión, por si se cambió desde otro dispositivo.
async function leer() {
  const ref = await api("/git/ref/heads/" + encodeURIComponent(rama));
  const commit = await api("/git/commits/" + ref.object.sha);
  const arbol = await api("/git/trees/" + commit.tree.sha + "?recursive=1");
  if (arbol.truncated) throw new Error("El repositorio tiene demasiados archivos para gestionarlo desde aquí.");
  const archivo = arbol.tree.find(x => x.path === DATOS);
  if (!archivo) throw new Error("Falta proyectos.json. Sube primero los archivos del escaparate a ese repositorio.");
  const blob = await api("/git/blobs/" + archivo.sha);
  return { commit: ref.object.sha, arbolSha: commit.tree.sha, arbol: arbol.tree, datos: JSON.parse(aTexto(blob.content)) };
}

async function guardar(base, cambios, mensaje) {
  base.datos.actualizado = new Date().toISOString();
  const tree = [...cambios, { path: DATOS, mode: "100644", type: "blob", content: JSON.stringify(base.datos, null, 2) + "\n" }];
  const arbol = await api("/git/trees", { metodo: "POST", cuerpo: { base_tree: base.arbolSha, tree } });
  const commit = await api("/git/commits", { metodo: "POST", cuerpo: { message: mensaje, tree: arbol.sha, parents: [base.commit] } });
  await api("/git/refs/heads/" + encodeURIComponent(rama), { metodo: "PATCH", cuerpo: { sha: commit.sha, force: false } });
  datos = base.datos;
}

const borrarCarpeta = (base, id, conservar = new Set()) => base.arbol
  .filter(x => x.type === "blob" && x.path.startsWith("webs/" + id + "/") && !conservar.has(x.path))
  .map(x => ({ path: x.path, mode: x.mode, type: "blob", sha: null }));

function prepararCarpeta() {
  const todos = [...$("p-carpeta").files].map(f => ({ f, ruta: f.webkitRelativePath.split("/").slice(1).join("/") || f.name }));
  const lista = todos.filter(x => !IGNORAR.test(x.ruta));
  const privados = lista.filter(x => PRIVADO.test(x.ruta));
  if (privados.length) throw new Error("Esta carpeta contiene archivos que pueden tener claves: " + privados.map(x => x.ruta).join(", ") + ". Quítalos y vuelve a elegirla.");
  if (!lista.some(x => x.ruta === "index.html")) throw new Error("No hay un index.html en esa carpeta. Si usas React o Vite, elige la carpeta dist o build.");
  if (lista.length > 300) throw new Error("La carpeta tiene " + lista.length + " archivos. El máximo es 300.");
  if (lista.reduce((s, x) => s + x.f.size, 0) > 25 * 1024 * 1024) throw new Error("La carpeta pesa más de 25 MB.");
  return lista;
}

function urlSegura(texto, campo) {
  let t = texto.trim().replace(/^http:\/\//i, "https://");
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = "https://" + t;
  let u;
  try { u = new URL(t); } catch { u = null; }
  if (!u || u.protocol !== "https:" || !u.hostname.includes(".") || u.username) throw new Error(campo + " no parece una dirección web. Cópialo entero, por ejemplo https://mi-web.com");
  return u.href;
}

// Si se pega el repositorio en vez de la web, se usa su página de GitHub Pages.
function webDesdeEnlace(texto) {
  const url = urlSegura(texto, "El enlace");
  const u = new URL(url);
  const [usuario, nombre] = u.pathname.split("/").filter(Boolean);
  if (u.hostname.replace(/^www\./, "") !== "github.com" || !nombre) return { web: url, codigo: "" };
  const limpio = nombre.replace(/\.git$/, "");
  const sitio = usuario.toLowerCase() + ".github.io";
  return { web: "https://" + sitio + "/" + (limpio.toLowerCase() === sitio ? "" : limpio + "/"), codigo: "https://github.com/" + usuario + "/" + limpio };
}

function nombreProvisional(web) {
  const u = new URL(web);
  const trozo = u.pathname.split("/").filter(x => x && !/\.html?$/.test(x)).pop() || u.hostname.replace(/^www\./, "").split(".")[0];
  let t = trozo;
  try { t = decodeURIComponent(trozo); } catch { /* se deja como está */ }
  t = t.replace(/[-_]+/g, " ").trim();
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 60);
}

function crearId(nombre, usados) {
  const base = nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "proyecto";
  let id = base;
  for (let n = 2; usados.has(id); n++) id = base + "-" + n;
  return id;
}

const leerSkills = () => $("p-skills").value.split("\n").map(l => l.trim()).filter(Boolean).map(l => {
  const [nombre, uso = "", enlace = ""] = l.split("|").map(x => x.trim());
  return { nombre, uso, enlace: enlace && urlSegura(enlace, "El enlace de " + nombre) };
});

function direccionPublica() {
  const [usuario, nombre] = repo.toLowerCase().split("/");
  return "https://" + usuario + ".github.io/" + (nombre === usuario + ".github.io" ? "" : repo.split("/")[1] + "/");
}

const pausa = ms => new Promise(bien => setTimeout(bien, ms));

// Espera a que GitHub haga la foto y a que la página pública la enseñe.
async function seguir(id) {
  const mio = ++turno;
  const url = direccionPublica();
  for (let i = 0; i < 40 && datos.proyectos.some(p => p.id === id && p.pendiente); i++) {
    await pausa(8000);
    if (mio !== turno) return;
    try {
      const nuevos = JSON.parse(aTexto((await api("/contents/" + DATOS + "?ref=" + encodeURIComponent(rama))).content));
      if (mio !== turno) return;
      datos = nuevos;
    } catch { /* se vuelve a intentar */ }
  }
  pintar();
  const p = datos.proyectos.find(x => x.id === id);
  if (p?.pendiente) return decir("m-proyecto", "La vista previa está tardando. Mira la pestaña Actions de tu repositorio por si hay un error.", true);
  if (p?.error) return decir("m-proyecto", p.nombre + ": " + p.error, true);
  if (p) decir("m-proyecto", "Vista previa de «" + p.nombre + "» guardada. Actualizando tu página…");
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(url + DATOS + "?t=" + Date.now(), { cache: "no-store" });
      const publicada = r.ok && (await r.json()).actualizado === datos.actualizado;
      if (mio !== turno) return;
      if (publicada) return decir("m-proyecto", "Listo. Ya se ve en " + url + (p ? "#" + id : ""));
    } catch { /* todavía no está disponible */ }
    await pausa(8000);
    if (mio !== turno) return;
  }
  decir("m-proyecto", "Guardado en GitHub. Tu página tardará un poco más en cambiar.");
}

function bloquear(si) {
  ocupado = si;
  if (si) turno++;
  document.querySelectorAll("#panel button").forEach(b => { b.disabled = si; });
}

async function publicar(tarea) {
  if (ocupado) return;
  bloquear(true);
  try {
    const id = await tarea();
    const pendiente = datos.proyectos.some(p => p.id === id && p.pendiente);
    limpiar();
    pintar();
    decir("m-proyecto", pendiente ? "Guardado. Haciendo la vista previa, tarda uno o dos minutos…" : "Guardado. Actualizando tu página…");
    seguir(id);
  } catch (e) {
    decir("m-proyecto", e.message, true);
  } finally {
    bloquear(false);
  }
}

function conCarpeta(si) {
  $("p-subir").checked = si;
  $("c-carpeta").hidden = !si;
  $("c-enlace").hidden = si;
}

function limpiar() {
  editando = null;
  colorElegido = false;
  $("proyecto").reset();
  conCarpeta(false);
  $("mas").open = false;
  $("titulo-form").hidden = true;
  $("publicar").textContent = "Añadir a mi página";
  $("cancelar").hidden = true;
  decir("m-proyecto", "");
}

const esPropia = p => !/^https?:/.test(p.web);

function editar(p) {
  turno++;
  limpiar();
  editando = p.id;
  colorElegido = true;
  $("titulo-form").textContent = "Cambiar " + p.nombre;
  $("titulo-form").hidden = false;
  $("publicar").textContent = "Guardar cambios";
  $("cancelar").hidden = false;
  $("mas").open = true;
  $("p-nombre").value = p.nombre;
  $("p-descripcion").value = p.descripcion;
  $("p-prompt").value = p.prompt;
  $("p-codigo").value = p.codigo || "";
  $("p-color").value = p.color;
  $("p-skills").value = p.skills.map(s => [s.nombre, s.uso, s.enlace].filter(Boolean).join(" | ")).join("\n");
  if (esPropia(p)) conCarpeta(true);
  else $("p-web").value = p.web;
  $("p-nombre").focus();
}

function borrar(p) {
  if (!confirm("¿Borrar «" + p.nombre + "» de tu página?")) return;
  publicar(async () => {
    decir("m-proyecto", "Borrando…");
    const base = await leer();
    base.datos.proyectos = base.datos.proyectos.filter(x => x.id !== p.id);
    await guardar(base, borrarCarpeta(base, p.id), "Borrar " + p.nombre);
    return p.id;
  });
}

function renovar(p) {
  publicar(async () => {
    decir("m-proyecto", "Pidiendo una foto nueva…");
    const base = await leer();
    const actual = base.datos.proyectos.find(x => x.id === p.id);
    if (!actual) throw new Error("Ese proyecto ya no existe. Recarga la página.");
    actual.pendiente = true;
    await guardar(base, [], "Renovar la vista previa de " + p.nombre);
    return p.id;
  });
}

function pintar() {
  $("existentes").replaceChildren(...datos.proyectos.map(p => {
    const li = document.createElement("li");
    const nombre = document.createElement("strong");
    nombre.textContent = p.nombre + (p.ejemplo ? " (ejemplo)" : "");
    li.append(nombre, ...[["Cambiar", editar], ["Renovar foto", renovar], ["Borrar", borrar]].map(([texto, accion]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "suelto";
      b.textContent = texto;
      b.setAttribute("aria-label", texto + ": " + p.nombre);
      b.onclick = () => accion(p);
      return b;
    }));
    if (p.pendiente || p.error) {
      const aviso = document.createElement("p");
      aviso.textContent = p.pendiente ? "Haciendo la vista previa…" : p.error;
      aviso.classList.toggle("espera", Boolean(p.pendiente));
      li.append(aviso);
    }
    return li;
  }));
}

// Puede fallar si el navegador bloquea el almacenamiento.
function recordada(valor) {
  try {
    if (valor === undefined) return JSON.parse(localStorage.getItem(GUARDADA));
    if (valor) localStorage.setItem(GUARDADA, JSON.stringify(valor));
    else localStorage.removeItem(GUARDADA);
  } catch { /* se pedirá la clave otra vez */ }
  return null;
}

async function conectar(nuevoRepo, nuevaClave, recordar) {
  const boton = $("conexion").querySelector("button");
  boton.disabled = true;
  decir("m-conexion", "Conectando…");
  try {
    repo = nuevoRepo.trim();
    clave = nuevaClave.trim();
    const info = await api("");
    if (info.permissions && !info.permissions.push) throw new Error("Esa clave solo puede leer. Dale permiso «Read and write» en «Contents».");
    rama = info.default_branch;
    datos = (await leer()).datos;
    recordada(recordar ? { repo, clave } : null);
    $("clave").value = "";
    decir("m-conexion", "");
    $("conexion").hidden = true;
    $("panel").hidden = false;
    pintar();
    $("p-web").focus();
  } catch (error) {
    clave = "";
    if (/no acepta la clave/.test(error.message)) recordada(null);
    decir("m-conexion", error.message, true);
  } finally {
    boton.disabled = false;
  }
}

$("conexion").addEventListener("submit", e => {
  e.preventDefault();
  conectar($("repo").value, $("clave").value, $("recordar").checked);
});
$("olvidar").addEventListener("click", () => {
  recordada(null);
  clave = "";
  turno++;
  limpiar();
  $("recordar").checked = false;
  $("panel").hidden = true;
  $("conexion").hidden = false;
  $("clave").focus();
});
$("p-subir").addEventListener("change", e => conCarpeta(e.target.checked));
$("p-color").addEventListener("input", () => { colorElegido = true; });
$("cancelar").addEventListener("click", limpiar);
$("p-carpeta").addEventListener("change", () => {
  try {
    if ($("p-carpeta").files.length) decir("m-proyecto", prepararCarpeta().length + " archivos listos para subir.");
  } catch (e) { decir("m-proyecto", e.message, true); }
});

$("proyecto").addEventListener("submit", e => {
  e.preventDefault();
  publicar(async () => {
    const subida = $("p-subir").checked;
    const previo = datos.proyectos.find(p => p.id === editando);
    const archivos = subida && $("p-carpeta").files.length ? prepararCarpeta() : [];
    if (subida && !archivos.length && !(previo && esPropia(previo))) throw new Error("Elige la carpeta de la web.");
    if (!subida && !$("p-web").value.trim()) throw new Error("Pega el enlace de tu web.");
    const enlace = subida ? { web: "", codigo: "" } : webDesdeEnlace($("p-web").value);
    const codigo = $("p-codigo").value.trim() ? urlSegura($("p-codigo").value, "El enlace al código") : enlace.codigo;
    const skills = leerSkills();
    const nombre = $("p-nombre").value.trim();
    if (subida && !nombre) throw new Error("Ponle un nombre a la web.");
    decir("m-proyecto", "Guardando…");

    const base = await leer();
    const lista = base.datos.proyectos;
    const i = lista.findIndex(p => p.id === editando);
    if (editando && i < 0) throw new Error("Ese proyecto ya no existe. Recarga la página.");
    const repetido = !subida && lista.find(p => p.web === enlace.web && p.id !== editando);
    if (repetido) throw new Error("Esa web ya está en tu página, como «" + repetido.nombre + "».");
    const visible = nombre || nombreProvisional(enlace.web);
    const id = editando || crearId(visible, new Set(lista.map(p => p.id)));
    const anterior = i < 0 ? {} : lista[i];

    const cambios = [];
    for (const [n, { f, ruta }] of archivos.entries()) {
      decir("m-proyecto", "Subiendo archivo " + (n + 1) + " de " + archivos.length + "…");
      const blob = await api("/git/blobs", { metodo: "POST", cuerpo: { content: await aBase64(f), encoding: "base64" } });
      cambios.push({ path: "webs/" + id + "/" + ruta, mode: "100644", type: "blob", sha: blob.sha });
    }
    if (archivos.length || !subida) cambios.push(...borrarCarpeta(base, id, new Set(cambios.map(c => c.path))));

    const descripcion = $("p-descripcion").value.trim();
    const auto = [!nombre && "nombre", !descripcion && "descripcion", !colorElegido && "color"].filter(Boolean);
    const p = { ...anterior, id, nombre: visible, descripcion, codigo, skills, prompt: $("p-prompt").value.trim(),
      color: colorElegido ? $("p-color").value : COLORES[lista.length % COLORES.length] };
    delete p.ejemplo;
    if (archivos.length) { p.web = "webs/" + id + "/index.html"; p.version = Date.now(); }
    else if (!subida) { p.web = enlace.web; delete p.version; }
    // Hace falta una foto nueva si la web cambia o si hay datos que sacar de ella.
    const otraWeb = archivos.length || p.web !== anterior.web;
    if (otraWeb) { delete p.capturas; delete p.incrustable; delete p.error; }
    if (otraWeb || !nombre) p.pendiente = true;
    if (p.pendiente) p.auto = auto;
    if (i < 0) lista.unshift(p);
    else lista[i] = p;
    await guardar(base, cambios, (i < 0 ? "Añadir " : "Cambiar ") + visible);
    return id;
  });
});

// En GitHub Pages, el repositorio se deduce de la dirección.
const m = location.hostname.match(/^([\w-]+)\.github\.io$/);
if (m) {
  const carpeta = location.pathname.split("/").slice(1, -1)[0];
  $("repo").value = m[1] + "/" + (carpeta || m[1] + ".github.io");
}
const previa = recordada();
if (previa?.clave) {
  $("repo").value = previa.repo;
  $("recordar").checked = true;
  conectar(previa.repo, previa.clave, true);
}
