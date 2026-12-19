// Guarda los proyectos en el repositorio con la API de GitHub.
// La clave vive solo en esta variable: no se escribe en el navegador ni en los archivos.
const $ = id => document.getElementById(id);
const DATOS = "proyectos.json";
const IGNORAR = /(^|\/)(\.git|node_modules|\.DS_Store|Thumbs\.db)(\/|$)/;
const PRIVADO = /(^|\/)(\.env[^/]*|\.npmrc|\.netrc|id_rsa|id_ed25519|credentials\.json|[^/]+\.(pem|key|p12|pfx))$/i;
let clave = "", repo = "", rama = "", datos = null, editando = null, ocupado = false;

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
  let u;
  try { u = new URL(texto); } catch { u = null; }
  if (!u || u.protocol !== "https:") throw new Error(campo + " debe empezar por https://");
  return u.href;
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

// Espera a que GitHub Pages sirva la versión nueva.
async function esperarPagina(marca) {
  const url = direccionPublica();
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 10000));
    if (datos.actualizado !== marca) return;
    try {
      const r = await fetch(url + DATOS + "?t=" + Date.now(), { cache: "no-store" });
      if (r.ok && (await r.json()).actualizado === marca) return decir("m-proyecto", "Ya está en tu página: " + url);
    } catch { /* todavía no está disponible */ }
  }
  decir("m-proyecto", "Guardado en GitHub, pero la página aún no ha cambiado. Comprueba que GitHub Pages esté activado en " + repo + ".");
}

function bloquear(si) {
  ocupado = si;
  document.querySelectorAll("#panel button").forEach(b => { b.disabled = si; });
}

async function publicar(tarea) {
  if (ocupado) return;
  bloquear(true);
  try {
    await tarea();
    limpiar();
    pintar();
    decir("m-proyecto", "Guardado en GitHub. Tu página se actualizará en uno o dos minutos.");
    esperarPagina(datos.actualizado);
  } catch (e) {
    decir("m-proyecto", e.message, true);
  } finally {
    bloquear(false);
  }
}

function origen(valor) {
  document.querySelector(`[name=origen][value=${valor}]`).checked = true;
  $("c-enlace").hidden = valor !== "enlace";
  $("c-carpeta").hidden = valor !== "carpeta";
}

function limpiar() {
  editando = null;
  $("proyecto").reset();
  origen("enlace");
  $("titulo-form").textContent = "Proyecto nuevo";
  $("publicar").textContent = "Publicar";
  $("cancelar").hidden = true;
  decir("m-proyecto", "");
}

const esPropia = p => !/^https?:/.test(p.web);

function editar(p) {
  limpiar();
  editando = p.id;
  $("titulo-form").textContent = "Cambiar " + p.nombre;
  $("publicar").textContent = "Guardar cambios";
  $("cancelar").hidden = false;
  $("p-nombre").value = p.nombre;
  $("p-descripcion").value = p.descripcion;
  $("p-prompt").value = p.prompt;
  $("p-codigo").value = p.codigo || "";
  $("p-color").value = p.color;
  $("p-skills").value = p.skills.map(s => [s.nombre, s.uso, s.enlace].filter(Boolean).join(" | ")).join("\n");
  if (esPropia(p)) origen("carpeta");
  else $("p-web").value = p.web;
  $("p-nombre").focus();
}

function pintar() {
  $("existentes").replaceChildren(...datos.proyectos.map(p => {
    const li = document.createElement("li");
    const nombre = document.createElement("strong");
    nombre.textContent = p.nombre + (p.ejemplo ? " (ejemplo)" : "");
    const cambiar = document.createElement("button");
    cambiar.textContent = "Cambiar";
    cambiar.setAttribute("aria-label", "Cambiar " + p.nombre);
    cambiar.onclick = () => editar(p);
    const borrar = document.createElement("button");
    borrar.textContent = "Borrar";
    borrar.setAttribute("aria-label", "Borrar " + p.nombre);
    borrar.onclick = () => {
      if (!confirm("¿Borrar «" + p.nombre + "» de tu página?")) return;
      publicar(async () => {
        decir("m-proyecto", "Borrando…");
        const base = await leer();
        base.datos.proyectos = base.datos.proyectos.filter(x => x.id !== p.id);
        await guardar(base, borrarCarpeta(base, p.id), "Borrar " + p.nombre);
      });
    };
    for (const b of [cambiar, borrar]) { b.type = "button"; b.className = "suelto"; }
    li.append(nombre, cambiar, borrar);
    return li;
  }));
}

$("conexion").addEventListener("submit", async e => {
  e.preventDefault();
  const boton = e.submitter || $("conexion").querySelector("button");
  boton.disabled = true;
  decir("m-conexion", "Conectando…");
  try {
    repo = $("repo").value.trim();
    clave = $("clave").value.trim();
    const info = await api("");
    if (info.permissions && !info.permissions.push) throw new Error("Esa clave solo puede leer. Dale permiso «Read and write» en «Contents».");
    rama = info.default_branch;
    datos = (await leer()).datos;
    $("clave").value = "";
    $("conexion").hidden = true;
    $("panel").hidden = false;
    pintar();
    $("p-nombre").focus();
  } catch (error) {
    clave = "";
    decir("m-conexion", error.message, true);
  } finally {
    boton.disabled = false;
  }
});

document.querySelectorAll("[name=origen]").forEach(r => r.addEventListener("change", () => origen(r.value)));
$("cancelar").addEventListener("click", limpiar);
$("p-carpeta").addEventListener("change", () => {
  try {
    if ($("p-carpeta").files.length) decir("m-proyecto", prepararCarpeta().length + " archivos listos para subir.");
  } catch (e) { decir("m-proyecto", e.message, true); }
});

$("proyecto").addEventListener("submit", e => {
  e.preventDefault();
  publicar(async () => {
    const conCarpeta = document.querySelector("[name=origen]:checked").value === "carpeta";
    const previo = datos.proyectos.find(p => p.id === editando);
    const archivos = conCarpeta && $("p-carpeta").files.length ? prepararCarpeta() : [];
    if (conCarpeta && !archivos.length && !(previo && esPropia(previo))) throw new Error("Elige la carpeta de la web.");
    const web = conCarpeta ? "" : urlSegura($("p-web").value.trim(), "El enlace de la web");
    const codigo = $("p-codigo").value.trim() && urlSegura($("p-codigo").value.trim(), "El enlace al código");
    const skills = leerSkills();
    decir("m-proyecto", "Guardando…");

    const base = await leer();
    const i = base.datos.proyectos.findIndex(p => p.id === editando);
    if (editando && i < 0) throw new Error("Ese proyecto ya no existe. Recarga la página.");
    const id = editando || crearId($("p-nombre").value, new Set(base.datos.proyectos.map(p => p.id)));
    const anterior = i < 0 ? {} : base.datos.proyectos[i];

    let cambios = [];
    for (const [n, { f, ruta }] of archivos.entries()) {
      decir("m-proyecto", "Subiendo archivo " + (n + 1) + " de " + archivos.length + "…");
      const blob = await api("/git/blobs", { metodo: "POST", cuerpo: { content: await aBase64(f), encoding: "base64" } });
      cambios.push({ path: "webs/" + id + "/" + ruta, mode: "100644", type: "blob", sha: blob.sha });
    }
    if (archivos.length || !conCarpeta) cambios.push(...borrarCarpeta(base, id, new Set(cambios.map(c => c.path))));

    const p = { ...anterior, id, nombre: $("p-nombre").value.trim(), descripcion: $("p-descripcion").value.trim(), codigo, color: $("p-color").value, skills, prompt: $("p-prompt").value.trim() };
    delete p.ejemplo;
    if (archivos.length) { p.web = "webs/" + id + "/index.html"; p.version = Date.now(); p.captura = ""; }
    else if (!conCarpeta) {
      if (web !== anterior.web) p.captura = "";
      p.web = web;
      delete p.version;
    }
    if (i < 0) base.datos.proyectos.unshift(p);
    else base.datos.proyectos[i] = p;
    await guardar(base, cambios, (i < 0 ? "Añadir " : "Cambiar ") + p.nombre);
  });
});

// En GitHub Pages, el repositorio se deduce de la dirección.
const m = location.hostname.match(/^([\w-]+)\.github\.io$/);
if (m) {
  const carpeta = location.pathname.split("/").slice(1, -1)[0];
  $("repo").value = m[1] + "/" + (carpeta || m[1] + ".github.io");
}
