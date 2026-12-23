// Página de skills. Las propias se descargan; las de otros se enlazan.
(() => {
  const $ = id => document.getElementById(id);
  const el = (tipo, texto, clase) => {
    const e = document.createElement(tipo);
    if (texto) e.textContent = texto;
    if (clase) e.className = clase;
    return e;
  };
  const ruta = (s, archivo) => "skills/" + s.id + "/" + archivo.split("/").map(encodeURIComponent).join("/") + "?v=" + s.version;

  async function bajar(s, archivo) {
    const r = await fetch(ruta(s, archivo));
    if (!r.ok) throw new Error("No se pudo leer " + archivo);
    return new Uint8Array(await r.arrayBuffer());
  }

  const TABLA = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  function crc32(datos) {
    let c = 0xFFFFFFFF;
    for (const b of datos) c = TABLA[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // ZIP sin comprimir: basta para unos pocos archivos de texto y evita una biblioteca.
  function crearZip(archivos) {
    const partes = [], indice = [];
    let pos = 0, largoIndice = 0;
    for (const { nombre, datos } of archivos) {
      const n = new TextEncoder().encode(nombre);
      const comun = new DataView(new ArrayBuffer(26));
      comun.setUint16(0, 20, true);
      comun.setUint16(2, 0x0800, true);
      comun.setUint16(8, 0x21, true);
      comun.setUint32(10, crc32(datos), true);
      comun.setUint32(14, datos.length, true);
      comun.setUint32(18, datos.length, true);
      comun.setUint16(22, n.length, true);
      partes.push(Uint8Array.of(0x50, 0x4B, 3, 4), comun.buffer, n, datos);
      const fin = new DataView(new ArrayBuffer(14));
      fin.setUint32(10, pos, true);
      indice.push(Uint8Array.of(0x50, 0x4B, 1, 2, 20, 0), comun.buffer, fin.buffer, n);
      pos += 30 + n.length + datos.length;
      largoIndice += 46 + n.length;
    }
    const cierre = new DataView(new ArrayBuffer(22));
    cierre.setUint32(0, 0x06054B50, true);
    cierre.setUint16(8, archivos.length, true);
    cierre.setUint16(10, archivos.length, true);
    cierre.setUint32(12, largoIndice, true);
    cierre.setUint32(16, pos, true);
    return new Blob([...partes, ...indice, cierre.buffer], { type: "application/zip" });
  }

  async function descargar(s) {
    const archivos = await Promise.all(s.archivos.map(async a => ({ nombre: s.id + "/" + a, datos: await bajar(s, a) })));
    const a = el("a");
    a.href = URL.createObjectURL(crearZip(archivos));
    a.download = s.id + ".zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return "Descargada";
  }

  async function copiar(s) {
    await navigator.clipboard.writeText(new TextDecoder().decode(await bajar(s, "SKILL.md")));
    return "Copiada";
  }

  function boton(texto, s, accion, fallo) {
    const b = el("button", texto);
    b.type = "button";
    b.setAttribute("aria-label", texto + " " + s.nombre);
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { b.textContent = await accion(s); } catch { b.textContent = fallo; }
      $("estado").textContent = b.textContent;
      b.disabled = false;
      setTimeout(() => { b.textContent = texto; }, 2500);
    });
    return b;
  }

  function fila(s, proyectos) {
    const li = el("li");
    const texto = el("div", "", "texto");
    texto.append(el("p", s.uso));
    li.append(el("h2", s.nombre), texto);
    const webs = proyectos.filter(p => p.skills.some(x => x.nombre.toLowerCase() === s.nombre.toLowerCase()));
    if (webs.length) {
      const p = el("p", "En ", "donde");
      webs.forEach((w, i) => {
        const a = el("a", w.nombre);
        a.href = "index.html#" + w.id;
        p.append(i ? ", " : "", a);
      });
      texto.append(p);
    }
    const acciones = el("div", "", "acciones");
    if (s.archivos) acciones.append(boton("Descargar", s, descargar, "No se pudo descargar"), boton("Copiar", s, copiar, "No se pudo copiar"));
    else {
      const a = el("a", "Ver en GitHub");
      a.href = s.enlace;
      a.setAttribute("aria-label", "Ver " + s.nombre + " en GitHub");
      acciones.append(a, el("span", "de " + s.autor));
    }
    li.append(acciones);
    return li;
  }

  const leer = async archivo => {
    const r = await fetch(archivo, { cache: "no-cache" });
    if (!r.ok) throw new Error("No se pudo leer " + archivo);
    return r.json();
  };

  async function iniciar() {
    // Si fallan los proyectos, la lista sale igual, sin decir en qué web se usa cada skill.
    const [{ skills }, { proyectos }] = await Promise.all([leer("skills.json"), leer("proyectos.json").catch(() => ({ proyectos: [] }))]);
    if (skills.length) $("skills-todas").replaceChildren(...skills.map(s => fila(s, proyectos)));
    else $("skills-todas").before(el("p", "Todavía no hay skills."));
  }
  iniciar().catch(() => $("skills-todas").before(el("p", "No se han podido cargar las skills. Recarga la página.")));
})();
