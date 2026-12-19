// Lo ejecuta GitHub Actions cuando cambia proyectos.json.
//   capturar: abre cada web nueva, guarda sus fotos y anota lo que encuentra.
//   aplicar:  pasa esas notas a la última versión de proyectos.json.
import { readFile, writeFile, mkdir, rm, readdir, copyFile } from "node:fs/promises";
import { join } from "node:path";

const TEMPORAL = process.env.TEMPORAL || "/tmp/vistas";
const NOTAS = join(TEMPORAL, "notas.json");
const TAMANOS = { ordenador: [1280, 800, 1.5], movil: [390, 760, 2] };
const leerDatos = async () => JSON.parse(await readFile("proyectos.json", "utf8"));
const limpio = (t, max) => (t || "").replace(/\s+/g, " ").trim().slice(0, max);

export function sePuedeIncrustar(cabeceras, web) {
  if (!/^https?:/.test(web)) return true;
  if (cabeceras["x-frame-options"]) return false;
  const regla = /frame-ancestors([^;]*)/i.exec(cabeceras["content-security-policy"] || "");
  return !regla || /(^|\s)(\*|https:)(\s|$)/.test(regla[1]);
}

// Solo se abren webs de la cuenta dueña del repositorio.
export const esMia = (web, usuario) => !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(web) || new URL(web, "https://x.invalid").origin === "https://" + usuario.toLowerCase() + ".github.io";

async function fotografiar(navegador, p) {
  const url = /^https?:/.test(p.web) ? p.web : "http://127.0.0.1:8000/" + p.web;
  const nota = { web: p.web };
  for (const [vista, [width, height, deviceScaleFactor]] of Object.entries(TAMANOS)) {
    const contexto = await navegador.newContext({ viewport: { width, height }, deviceScaleFactor, isMobile: vista === "movil", hasTouch: vista === "movil", locale: "es-ES", reducedMotion: "reduce" });
    try {
      const pagina = await contexto.newPage();
      const r = await pagina.goto(url, { waitUntil: "load", timeout: 45000 });
      if (!r || !r.ok()) throw new Error("La web responde con un error" + (r ? " (" + r.status() + ")" : ""));
      await pagina.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      await pagina.waitForTimeout(1200);
      await pagina.screenshot({ path: join(TEMPORAL, p.id + "-" + vista + ".jpg"), type: "jpeg", quality: 80 });
      if (vista === "ordenador") {
        nota.incrustable = sePuedeIncrustar(r.headers(), p.web);
        Object.assign(nota, await pagina.evaluate(() => {
          const m = s => document.querySelector(s)?.content || "";
          return { nombre: document.title || m('meta[property="og:title"]'), descripcion: m('meta[name="description"]') || m('meta[property="og:description"]'), color: m('meta[name="theme-color"]') };
        }));
      }
    } finally {
      await contexto.close();
    }
  }
  return nota;
}

async function capturar() {
  await rm(TEMPORAL, { recursive: true, force: true });
  await mkdir(TEMPORAL, { recursive: true });
  const { chromium } = await import("playwright-core");
  const pendientes = (await leerDatos()).proyectos.filter(p => p.pendiente || !p.capturas);
  const notas = {};
  const navegador = await chromium.launch({ channel: "chrome" });
  for (const p of pendientes) {
    if (!/^[a-z0-9-]+$/.test(p.id)) continue;
    if (!esMia(p.web, process.env.GITHUB_REPOSITORY_OWNER || "")) {
      notas[p.id] = { web: p.web, error: "Solo se admiten webs de tu cuenta de GitHub." };
      continue;
    }
    try {
      notas[p.id] = await fotografiar(navegador, p);
      console.log("Lista:", p.id);
    } catch (e) {
      const propio = e.message.startsWith("La web responde");
      notas[p.id] = { web: p.web, error: propio ? e.message : "No se ha podido abrir la web. Comprueba el enlace." };
      console.log("Error:", p.id, e.message);
    }
  }
  await navegador.close();
  await writeFile(NOTAS, JSON.stringify(notas));
}

export function aplicarNotas(datos, notas, ahora) {
  let cambios = 0;
  for (const p of datos.proyectos) {
    const n = notas[p.id];
    if (!n || n.web !== p.web) continue; // se borró o se cambió mientras tanto
    cambios++;
    delete p.pendiente;
    if (n.error) { p.error = n.error; continue; }
    delete p.error;
    const auto = p.auto || [];
    if (auto.includes("nombre") && limpio(n.nombre, 60)) p.nombre = limpio(n.nombre, 60);
    if (auto.includes("descripcion")) p.descripcion = limpio(n.descripcion, 300);
    if (auto.includes("color") && /^#[0-9a-f]{6}$/i.test(n.color)) p.color = n.color;
    delete p.auto;
    p.incrustable = n.incrustable;
    p.capturas = { ordenador: "capturas/" + p.id + "-ordenador.jpg", movil: "capturas/" + p.id + "-movil.jpg", fecha: ahora };
  }
  if (cambios) datos.actualizado = new Date(ahora).toISOString();
  return cambios;
}

async function aplicar() {
  const datos = await leerDatos();
  const notas = JSON.parse(await readFile(NOTAS, "utf8"));
  aplicarNotas(datos, notas, Date.now());
  await mkdir("capturas", { recursive: true });
  const vigentes = new Set();
  for (const p of datos.proyectos) for (const vista of Object.keys(TAMANOS)) {
    const archivo = p.id + "-" + vista + ".jpg";
    vigentes.add(archivo);
    if (notas[p.id]?.web === p.web && !notas[p.id].error) await copyFile(join(TEMPORAL, archivo), join("capturas", archivo));
  }
  for (const f of await readdir("capturas")) if (!vigentes.has(f)) await rm(join("capturas", f));
  await writeFile("proyectos.json", JSON.stringify(datos, null, 2) + "\n");
}

if (process.argv[2] === "capturar") await capturar();
if (process.argv[2] === "aplicar") await aplicar();
