// Utilidades compartidas: bucle de animación con botón de pausa, y correo de contacto.
const CORREO = 'mirandablazquezma@gmail.com';
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mez = (a, b, t) => a + (b - a) * t, suave = t => t * t * (3 - 2 * t);

// pintar(tiempo, delta) se llama en cada cuadro; con la animación parada, solo al desplazarse o cambiar el tamaño
function animar(pintar) {
  let t = 0, previo = 0, cuadro = 0, pausado = false;
  const activa = () => !pausado && !quieto.matches && !document.hidden;
  const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(bucle); };
  function bucle(ahora) {
    cuadro = 0; const d = Math.min((ahora - previo) / 1000 || 0, .1); previo = ahora;
    if (activa()) t += d;
    pintar(t, activa() ? d : 0);
    if (activa()) pedir();
  }
  const b = document.createElement('button'); b.type = 'button'; b.className = 'pausa'; b.hidden = quieto.matches;
  b.innerHTML = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path class="a" d="M6 4h3v12H6zM11 4h3v12h-3z"/><path class="b" d="M6 3.5v13l10-6.5z"/></svg>';
  const rotulo = () => b.setAttribute('aria-label', pausado ? 'Reanudar la animación' : 'Pausar la animación');
  b.onclick = () => { pausado = !pausado; b.classList.toggle('parado', pausado); rotulo(); pedir(); document.dispatchEvent(new CustomEvent('pausa', { detail: pausado })); }; rotulo();
  document.body.append(b);
  addEventListener('scroll', pedir, { passive: true }); addEventListener('resize', pedir);
  document.addEventListener('visibilitychange', pedir);
  quieto.addEventListener('change', () => { b.hidden = quieto.matches; pedir(); });
  pintar(0, 0); pedir();
  return { pedir, activa };
}

for (const a of document.querySelectorAll('[data-contacto]')) if (CORREO) { a.href = 'mailto:' + CORREO; a.textContent = CORREO; }

// los vídeos se reproducen solo mientras se ven; el botón de pausa también los para, y con movimiento reducido quedan los controles
{ let parado = false; const vistos = new Map();
  const poner = v => { v.controls = quieto.matches; if (vistos.get(v) && !parado && !quieto.matches) v.play().catch(() => { v.controls = true; }); else v.pause(); };
  const ojo = new IntersectionObserver(l => l.forEach(e => { vistos.set(e.target, e.isIntersecting); poner(e.target); }), { threshold: .3 });
  document.querySelectorAll('video').forEach(v => ojo.observe(v));
  document.addEventListener('pausa', e => { parado = e.detail; vistos.forEach((_, v) => poner(v)); });
  quieto.addEventListener('change', () => vistos.forEach((_, v) => poner(v))); }

// el menú se aparta al bajar y vuelve al subir
{ const h = document.querySelector('header'); let y0 = scrollY;
  if (h) addEventListener('scroll', () => { const y = scrollY; if (Math.abs(y - y0) < 6) return; h.classList.toggle('fuera', y > y0 && y > 120); y0 = y; }, { passive: true }); }

// programa WebGL 2 mínimo
function programa(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;\n' + s); gl.compileShader(o); gl.attachShader(p, o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
  }
  gl.linkProgram(p); gl.useProgram(p);
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}
// lienzo a pantalla completa con un solo sombreador de fragmentos
function pantalla(lienzo, fs, escala = 1) {
  const gl = lienzo.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const { u } = programa(gl, 'void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}', fs);
  gl.bindVertexArray(gl.createVertexArray());
  return {
    gl, u, pintar() {
      const r = Math.min(devicePixelRatio || 1, 2) * escala, w = Math.round(lienzo.clientWidth * r), h = Math.round(lienzo.clientHeight * r);
      if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
      gl.viewport(0, 0, w, h); gl.uniform3f(u.uRes, w, h, r); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}
