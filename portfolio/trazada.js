(() => {
  const f = pantalla(document.getElementById('lineas'), `
    out vec4 c; uniform vec3 uRes; uniform float uT, uY, uNoche;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    void main(){ vec2 p = gl_FragCoord.xy / uRes.z / 430.; p.y -= uY;
      float a = n(p + vec2(uT*.03, 0.)) + .45 * n(p * 1.9 + 7. - uT*.02), v = a * 5.5, w = fwidth(v);
      float l = 1. - smoothstep(w*.4, w*1.4, abs(fract(v) - .5));
      c = vec4(mix(mix(vec3(.957), vec3(.80), l), mix(vec3(.086), vec3(.23), l), uNoche), 1.); }`);
  const logo = document.getElementById('logo'), plano = logo?.querySelector('.plano'), cinta = document.querySelectorAll('.cinta p');
  const oscuras = document.querySelectorAll('.oscuro'); let noche = 0, x = .5, y = .3, mx = null, my = null;
  if (logo) addEventListener('pointermove', e => { const r = logo.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width; my = (e.clientY - r.top) / r.height; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => mx = null);
  animar((t, d) => {
    const mitad = innerHeight * .55, a = oscuras[0].getBoundingClientRect().top, b = oscuras[oscuras.length - 1].getBoundingClientRect().bottom, on = a < mitad && b > mitad;
    document.body.classList.toggle('noche', on);
    noche = d ? mez(noche, +on, 1 - Math.exp(-d * 7)) : +on;
    if (f) { f.gl.uniform1f(f.u.uT, t); f.gl.uniform1f(f.u.uY, scrollY / 430 * .35); f.gl.uniform1f(f.u.uNoche, noche); f.pintar(); }
    // sin ratón, la lente recorre el logo sola
    const tx = mx ?? .5 + Math.sin(t * .7) * .32, ty = my ?? .45 + Math.sin(t * .43) * .4, k = d ? 1 - Math.exp(-d * 9) : 1;
    x = mez(x, tx, k); y = mez(y, ty, k);
    if (plano) { plano.style.setProperty('--x', x * 100 + '%'); plano.style.setProperty('--y', y * 100 + '%'); }
    if (cinta.length) {
    const r = cinta[0].parentNode.getBoundingClientRect(), v = lim(1 - r.bottom / (innerHeight + r.height));
    if (!quieto.matches) cinta.forEach((p, i) => { const s = (p.offsetWidth - innerWidth) * .55; p.style.transform = `translateX(${-(i ? 1 - v : v) * s}px)`; }); }
  });
})();

// en móvil, el vídeo usa la portada en su formato
if (matchMedia('(max-width:46rem)').matches) document.querySelector('video').poster = 'comun/agentes.jpg';
// carrusel de la comandera: se pasa con el dedo o con los puntos
(() => {
  const tira = document.querySelector('.moviles'), fotos = [...tira.children], puntos = document.createElement('div');
  puntos.className = 'puntos';
  fotos.forEach((f, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', `Captura ${i + 1} de ${fotos.length}: ${f.alt}`);
    b.onclick = () => tira.scrollTo({ left: f.offsetLeft - fotos[0].offsetLeft, behavior: quieto.matches ? 'auto' : 'smooth' });
    puntos.append(b);
  });
  tira.after(puntos);
  const marcar = () => {
    const paso = fotos[1].offsetLeft - fotos[0].offsetLeft, n = Math.round(tira.scrollLeft / paso);
    [...puntos.children].forEach((b, i) => i === n ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
  };
  tira.addEventListener('scroll', marcar, { passive: true }); marcar();
})();

// flujo de n8n: un bocadillo abierto como mucho; se cierra pulsando fuera o con Escape
(() => {
  const botones = [...document.querySelectorAll('.pasos button')], ancho = matchMedia('(min-width:60.01rem)');
  const abrir = b => botones.forEach(o => o.setAttribute('aria-expanded', String(!ancho.matches || o === b)));
  // en móvil los textos están siempre a la vista: el icono no es un botón
  const ajustar = () => { abrir(null); botones.forEach(b => { b.tabIndex = ancho.matches ? 0 : -1; ancho.matches ? b.removeAttribute('aria-hidden') : b.setAttribute('aria-hidden', 'true'); }); };
  document.addEventListener('click', e => {
    if (!ancho.matches || e.target.closest('.bocadillo')) return;
    const b = e.target.closest('.pasos button'); abrir(b && b.getAttribute('aria-expanded') === 'true' ? null : b);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ancho.matches) abrir(null); });
  ancho.addEventListener('change', ajustar); ajustar();
})();
