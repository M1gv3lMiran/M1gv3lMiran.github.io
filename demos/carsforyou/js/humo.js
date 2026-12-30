/* Humo fluido de fondo en toda la página (colores #475569 y #94a3b8).
   Más denso arriba, detrás del coche; más suave al bajar, para leer bien. */
(function () {
  'use strict';
  var prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var lienzo = document.getElementById('humo');
  var gl = lienzo && lienzo.getContext('webgl', { alpha: true, antialias: false, depth: false });
  if (!gl) return;

  var vs = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
  var fs = [
    'precision highp float;',
    'uniform vec2 res;',
    'uniform float t;',
    'uniform float coche;',
    'float azar(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float ruido(vec2 p) {',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(azar(i), azar(i + vec2(1.0, 0.0)), f.x),',
    '             mix(azar(i + vec2(0.0, 1.0)), azar(i + vec2(1.0, 1.0)), f.x), f.y);',
    '}',
    'float fbm(vec2 p) {',
    '  float v = 0.0, a = 0.5;',
    '  for (int i = 0; i < 4; i++) {',
    '    v += a * ruido(p);',
    '    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / res;',
    '  vec2 p = (uv - 0.5) * vec2(res.x / res.y, 1.0) * 2.4 + 20.0;',
    '  vec2 q = vec2(fbm(p + vec2(-0.10 * t, 0.04 * t)), fbm(p + vec2(5.2, 1.3 - 0.08 * t)));',
    '  float n = fbm(p + 2.2 * q + vec2(-0.14 * t, -0.05 * t));',
    '  vec2 c = (uv - 0.5) * vec2(1.7, 1.9);',
    '  float centro = 1.0 - smoothstep(0.15, 1.0, length(c));',
    '  float a = smoothstep(0.30, 0.72, n) * mix(0.34, 0.72, centro * coche);',
    '  vec3 col = mix(vec3(0.580, 0.639, 0.722), vec3(0.278, 0.333, 0.412), smoothstep(0.35, 0.7, q.x));',
    '  gl_FragColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  var prog = gl.createProgram();
  [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (par) {
    var s = gl.createShader(par[0]);
    gl.shaderSource(s, par[1]);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  });
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var pos = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  var uRes = gl.getUniformLocation(prog, 'res');
  var uT = gl.getUniformLocation(prog, 't');
  var uCoche = gl.getUniformLocation(prog, 'coche');

  var ultimo = 0;
  var segundos = 12;

  function pintar() {
    var bajado = window.pageYOffset / (window.innerHeight * 0.35);
    gl.uniform1f(uCoche, Math.max(0, Math.min(1, 1 - bajado)));
    gl.uniform1f(uT, segundos);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // El humo es difuso: basta con poca resolución
  function medir() {
    lienzo.width = Math.max(1, Math.round(lienzo.clientWidth * 0.4));
    lienzo.height = Math.max(1, Math.round(lienzo.clientHeight * 0.4));
    gl.viewport(0, 0, lienzo.width, lienzo.height);
    gl.uniform2f(uRes, lienzo.width, lienzo.height);
    pintar();
  }

  function paso(ahora) {
    window.requestAnimationFrame(paso);
    var dt = ahora - ultimo;
    if (dt < 30) return;
    ultimo = ahora;
    if (document.hidden || document.querySelector('.overlay[open]')) return;
    segundos += Math.min(dt, 100) / 1000;
    pintar();
  }

  medir();
  window.addEventListener('resize', medir, { passive: true });
  if (prefersReduced) {
    // Humo quieto: solo se ajusta su densidad al bajar
    window.addEventListener('scroll', pintar, { passive: true });
    return;
  }
  window.requestAnimationFrame(paso);
})();

