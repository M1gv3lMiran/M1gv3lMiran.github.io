// Formulario de skills. Comparte la conexión y las funciones de subir.js.
const SECRETO = /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
let skillEditada = null;
const origenSkill = () => document.querySelector("[name=origen-skill]:checked").value;

function mostrarOrigenSkill(valor) {
  document.querySelector(`[name=origen-skill][value=${valor}]`).checked = true;
  $("cs-enlace").hidden = valor !== "enlace";
  $("cs-carpeta").hidden = valor !== "carpeta";
}

function apartado(cual) {
  document.querySelectorAll("[data-apartado]").forEach(b => b.setAttribute("aria-pressed", b.dataset.apartado === cual));
  $("zona-proyectos").hidden = cual !== "proyectos";
  $("zona-skills").hidden = cual !== "skills";
}

// Nombre y descripción que trae la propia skill en la cabecera de SKILL.md.
function cabeceraSkill(texto) {
  const bloque = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(texto)?.[1] || "";
  const dato = clave => {
    const v = new RegExp("^" + clave + ":[ \\t]*(.+)$", "m").exec(bloque)?.[1].trim() || "";
    return /^[>|][+-]?$/.test(v) ? "" : v.replace(/^(["'])(.*)\1$/, "$2");
  };
  return { nombre: dato("name"), uso: dato("description") };
}

async function prepararSkill() {
  const todos = [...$("s-carpeta").files].map(f => ({ f, ruta: f.webkitRelativePath.split("/").slice(1).join("/") || f.name }));
  const lista = todos.filter(x => !IGNORAR.test(x.ruta));
  const privados = lista.filter(x => PRIVADO.test(x.ruta));
  if (privados.length) throw new Error("Esta carpeta contiene archivos que pueden tener claves: " + privados.map(x => x.ruta).join(", ") + ". Quítalos y vuelve a elegirla.");
  const principal = lista.find(x => x.ruta === "SKILL.md");
  if (!principal) throw new Error("No hay un SKILL.md en esa carpeta. Elige la carpeta de una sola skill.");
  if (lista.length > 100) throw new Error("La carpeta tiene " + lista.length + " archivos. El máximo es 100.");
  if (lista.reduce((s, x) => s + x.f.size, 0) > 5 * 1024 * 1024) throw new Error("La carpeta pesa más de 5 MB.");
  for (const x of lista) if (SECRETO.test(await x.f.text())) throw new Error("Parece que hay una clave dentro de " + x.ruta + ". Quítala y vuelve a elegir la carpeta.");
  return { lista, ...cabeceraSkill(await principal.f.text()) };
}

function enlaceSkill(texto) {
  const u = new URL(urlSegura(texto, "El enlace de la skill"));
  const autor = u.pathname.split("/").filter(Boolean);
  if (u.hostname !== "github.com" || autor.length < 2) throw new Error("Pega el enlace del repositorio en GitHub, por ejemplo https://github.com/autor/skill");
  return { enlace: u.origin + u.pathname.replace(/\/$/, ""), autor: autor[0] };
}

function limpiarSkill() {
  skillEditada = null;
  $("skill").reset();
  mostrarOrigenSkill("carpeta");
  $("titulo-skill").textContent = "Skill nueva";
  $("publicar-skill").textContent = "Publicar skill";
  $("cancelar-skill").hidden = true;
  decir("m-skill", "");
}

function editarSkill(s) {
  turno++;
  limpiarSkill();
  skillEditada = s.id;
  $("titulo-skill").textContent = "Cambiar " + s.nombre;
  $("publicar-skill").textContent = "Guardar cambios";
  $("cancelar-skill").hidden = false;
  $("s-nombre").value = s.nombre;
  $("s-uso").value = s.uso;
  mostrarOrigenSkill(s.archivos ? "carpeta" : "enlace");
  if (!s.archivos) $("s-enlace").value = s.enlace;
  $("s-nombre").focus();
}

async function seguirSkill() {
  const mio = ++turno;
  if (await esperarPagina(mio, SKILLS, biblioteca.actualizado)) decir("m-skill", "Listo. Ya se ve en " + direccionPublica() + "#biblioteca");
  else if (mio === turno) decir("m-skill", "Guardado en GitHub. Tu página tardará un poco más en cambiar.");
}

async function publicarSkill(tarea) {
  if (ocupado) return;
  bloquear(true);
  try {
    await tarea();
    limpiarSkill();
    pintarSkills();
    decir("m-skill", "Guardado. Actualizando tu página…");
    seguirSkill();
  } catch (e) {
    decir("m-skill", e.message, true);
  } finally {
    bloquear(false);
  }
}

function borrarSkill(s) {
  if (!confirm("¿Borrar la skill «" + s.nombre + "» de tu página?")) return;
  publicarSkill(async () => {
    decir("m-skill", "Borrando…");
    const base = await leer();
    base.biblioteca.skills = base.biblioteca.skills.filter(x => x.id !== s.id);
    await guardar(base, borrarCarpeta(base, s.id, new Set(), "skills"), "Borrar la skill " + s.nombre, SKILLS);
  });
}

function pintarSkills() {
  $("skills-existentes").replaceChildren(...biblioteca.skills.map(s => filaGestion(s, s.nombre, [["Cambiar", editarSkill], ["Borrar", borrarSkill]])));
}

document.querySelectorAll("[data-apartado]").forEach(b => b.addEventListener("click", () => apartado(b.dataset.apartado)));
document.querySelectorAll("[name=origen-skill]").forEach(r => r.addEventListener("change", () => mostrarOrigenSkill(r.value)));
$("cancelar-skill").addEventListener("click", limpiarSkill);
$("s-carpeta").addEventListener("change", async () => {
  if (!$("s-carpeta").files.length) return;
  try {
    const { lista, nombre, uso } = await prepararSkill();
    if (!$("s-nombre").value) $("s-nombre").value = nombre.slice(0, 60);
    if (!$("s-uso").value) $("s-uso").value = uso.slice(0, 300);
    decir("m-skill", lista.length === 1 ? "1 archivo listo para subir." : lista.length + " archivos listos para subir.");
  } catch (e) { decir("m-skill", e.message, true); }
});

$("skill").addEventListener("submit", e => {
  e.preventDefault();
  publicarSkill(async () => {
    const propia = origenSkill() === "carpeta";
    const previa = biblioteca.skills.find(s => s.id === skillEditada);
    const archivos = propia && $("s-carpeta").files.length ? (await prepararSkill()).lista : [];
    if (propia && !archivos.length && !previa?.archivos) throw new Error("Elige la carpeta de la skill.");
    if (!propia && !$("s-enlace").value.trim()) throw new Error("Pega el enlace de la skill.");
    const externa = propia ? null : enlaceSkill($("s-enlace").value);
    const nombre = $("s-nombre").value.trim(), uso = $("s-uso").value.trim();
    if (!nombre || !uso) throw new Error("Escribe el nombre y para qué sirve.");
    if (SECRETO.test(nombre + " " + uso)) throw new Error("Parece que hay una clave en el texto. Quítala.");
    decir("m-skill", "Guardando…");

    const base = await leer();
    const lista = base.biblioteca.skills;
    const i = lista.findIndex(s => s.id === skillEditada);
    if (skillEditada && i < 0) throw new Error("Esa skill ya no existe. Recarga la página.");
    if (lista.some(s => s.id !== skillEditada && s.nombre.toLowerCase() === nombre.toLowerCase())) throw new Error("Ya tienes una skill que se llama «" + nombre + "».");
    const id = skillEditada || crearId(nombre, new Set(lista.map(s => s.id)), "skill");

    const cambios = [];
    for (const [n, { f, ruta }] of archivos.entries()) {
      decir("m-skill", "Subiendo archivo " + (n + 1) + " de " + archivos.length + "…");
      const blob = await api("/git/blobs", { metodo: "POST", cuerpo: { content: await aBase64(f), encoding: "base64" } });
      cambios.push({ path: "skills/" + id + "/" + ruta, mode: "100644", type: "blob", sha: blob.sha });
    }
    if (archivos.length || !propia) cambios.push(...borrarCarpeta(base, id, new Set(cambios.map(c => c.path)), "skills"));

    const s = propia
      ? { id, nombre, uso, archivos: archivos.length ? archivos.map(x => x.ruta) : lista[i].archivos, version: archivos.length ? Date.now() : lista[i].version }
      : { id, nombre, uso, ...externa };
    if (i < 0) lista.unshift(s);
    else lista[i] = s;
    await guardar(base, cambios, (i < 0 ? "Añadir la skill " : "Cambiar la skill ") + nombre, SKILLS);
  });
});

if (location.hash === "#skills") apartado("skills");
