// Fondo de runas talladas en piedra que se encienden en verde. WebGL2, sin bibliotecas.
//
// Uso:  <script src="fondo.js" data-intensidad="1"></script>
//   data-intensidad   de 0 a 1. Baja la luz de todo el fondo.
//   [data-calma]      en cualquier elemento con texto encima de la piedra: ahí el
//                     fondo baja la luz y nunca pasa de un brillo con contraste AA.
// Desde otro código (todo es opcional, la página funciona sin este archivo):
//   Fondo.onda(x, y, fuerza)   enciende las runas en cadena, siguiendo los surcos.
//   Fondo.barrido(x, y)        respuesta ancha, por distancia (al cambiar de proyecto).
//   Fondo.medirCalma()         si cambia la posición de los textos sin cambiar el alto.
//   Fondo.parar(motivo, si)    detiene o reanuda el bucle. Sigue parado mientras quede un motivo.
//   <button data-fondo-pausa hidden>  se convierte solo en el botón de pausa.
//
// Cómo funciona: cada surco es un tramo entre dos nodos de un grafo. La CPU solo
// guarda la carga de cada nodo; la GPU la interpola a lo largo del surco, la difumina
// y con esa luz ilumina el relieve de la piedra.
window.Fondo = (() => {
  // Futhark antiguo y tres formas propias, en trazos sobre una caja de alto 1.
  // Faltan a propósito las runas que usan grupos extremistas.
  const RUNAS = [
    [[0,0,0,1],[0,.44,.52,.12],[0,.72,.52,.4]],
    [[0,1,0,0],[0,0,.56,.3],[.56,.3,.56,1]],
    [[0,0,0,1],[0,.22,.42,.5],[.42,.5,0,.78]],
    [[0,0,0,1],[0,0,.5,.28],[0,.32,.5,.6]],
    [[0,0,0,1],[0,0,.48,.22],[.48,.22,0,.48],[0,.48,.54,1]],
    [[0,0,.62,1],[.62,0,0,1]],
    [[0,0,0,1],[0,0,.46,.24],[.46,.24,0,.48]],
    [[0,0,0,1],[.58,0,.58,1],[0,.34,.58,.64]],
    [[.3,.06,0,.36],[0,.36,.3,.64],[.32,.34,.62,.62],[.62,.62,.32,.94]],
    [[0,0,0,1],[0,0,.3,.22],[.3,.22,.6,0],[0,1,.3,.78],[.3,.78,.6,1]],
    [[0,0,0,1],[0,0,.46,.25],[.46,.25,0,.5],[0,.5,.46,.75],[.46,.75,0,1]],
    [[0,1,0,0],[0,0,.34,.32],[.34,.32,.68,0],[.68,0,.68,1]],
    [[0,0,0,1],[.66,0,.66,1],[0,0,.66,.44],[.66,0,0,.44]],
    [[0,0,0,1],[0,0,.44,.32]],
    [[.3,.14,.6,.5],[.6,.5,.3,.86],[.3,.86,0,.5],[0,.5,.3,.14]],
    [[0,0,0,1],[.66,0,.66,1],[0,0,.66,1],[.66,0,0,1]],
    [[.3,0,.3,.28],[.3,.28,.58,.5],[.58,.5,.3,.72],[.3,.72,.02,.5],[.02,.5,.3,.28],[.3,.72,.3,1]],
    [[0,0,0,.66],[0,.66,.32,1],[.32,1,.64,.66],[.64,.66,.64,0],[.32,.2,.32,.62]],
    [[0,0,0,1],[0,.5,.34,.22],[.34,.22,.34,.78],[.34,.78,0,.5]]
  ];
  const anchoRuna = RUNAS.map(r => Math.max(...r.flatMap(t => [t[0], t[2]])));

  const API = { activo: false, onda() {}, barrido() {}, medirCalma() {}, parar() {}, pintar() {} };

  const guion = document.currentScript;
  const INTENSIDAD = Math.min(1, Math.max(0, parseFloat(guion?.dataset.intensidad ?? "1")));
  const lienzo = document.createElement("canvas");
  lienzo.setAttribute("aria-hidden", "true");
  Object.assign(lienzo.style, { position: "fixed", left: 0, top: 0, width: "100vw", height: "100vh", zIndex: -1, pointerEvents: "none" });
  const gl = lienzo.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
  if (!gl) return API;

  /* ---------- Sombreadores ---------- */
  const CABEZA = `#version 300 es
precision highp float;
precision highp int;
`;
  const RUIDO = `
float azar(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ruido(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(azar(i),azar(i+vec2(1,0)),f.x),mix(azar(i+vec2(0,1)),azar(i+vec2(1,1)),f.x),f.y); }
`;
  // Carga del surco más cercano: los dos extremos del tramo, interpolados.
  const CARGA = `
uniform sampler2D uTramos, uCargas;
vec2 carga(vec2 uv){ // x: carga, y: semiancho del surco
  vec4 d=texture(uTramos,uv);
  int id=int(d.r*255.+.5)+int(d.g*255.+.5)*256;
  vec4 c=texelFetch(uCargas,ivec2(id&1023,id>>10),0);
  return vec2(mix(c.r,c.g,d.b),d.a*16.+.4);
}
`;
  const VERTICE = CABEZA + `out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,0,1); }`;

  // Se ejecuta una vez por tamaño: relieve de la piedra, talla a cincel y desgaste.
  const F_PIEDRA = CABEZA + RUIDO + `
in vec2 vUv; out vec4 sal; uniform sampler2D uMapa; uniform vec2 uMundo;
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*ruido(p); p=mat2(1.62,1.18,-1.18,1.62)*p+7.3; a*=.5; } return s; }
float borde(vec2 p){
  float b=texture(uMapa,p/uMundo).r*64.-16.;
  return b+(ruido(p*.16)-.5)*1.5+(ruido(p*.55)-.5)*.8;
}
float alto(vec2 w){
  vec2 p=mat2(.83,.56,-.56,.83)*w; // gira el ruido para que no se note su rejilla
  float lascas=abs(fbm(p*.011+3.)-.5)*2.;
  float h=fbm(p*.0065)*26.+lascas*13.+fbm(p*.07)*4.2+ruido(p*.62)*1.1;
  float poros=smoothstep(.73,.9,ruido(p*.21+40.)); h-=poros*2.6;
  float b=borde(w);
  h-=smoothstep(5.,0.,b)*1.3;
  return h-clamp(-b+.6,0.,11.)*2.1;
}
void main(){
  vec2 p=vUv*uMundo; float e=1.;
  vec3 n=normalize(vec3(alto(p-vec2(e,0))-alto(p+vec2(e,0)),alto(p-vec2(0,e))-alto(p+vec2(0,e)),3.4));
  float tono=.42+.75*fbm(p*.0042+11.)+.22*(ruido(p*.9)-.5);
  sal=vec4(n.xy*.5+.5,clamp(tono,0.,1.),clamp((borde(p)+16.)/64.,0.,1.));
}`;

  const F_LUZ = CABEZA + RUIDO + CARGA + `
in vec2 vUv; out vec4 sal; uniform sampler2D uPiedra; uniform vec2 uMundo,uVista; uniform float uDesp;
void main(){
  vec2 p=vec2(vUv.x*uVista.x,(1.-vUv.y)*uVista.y+uDesp), uv=p/uMundo;
  float b=texture(uPiedra,uv).a*64.-16.;
  float c=carga(uv).x;
  sal=vec4(sqrt(clamp(c*smoothstep(4.,-3.,b),0.,1.)),0,0,1);
}`;

  const F_DIFUSO = CABEZA + `
in vec2 vUv; out vec4 sal; uniform sampler2D uTex; uniform vec2 uPaso;
void main(){
  float s=texture(uTex,vUv).r*.1964;
  s+=(texture(uTex,vUv+uPaso*1.411).r+texture(uTex,vUv-uPaso*1.411).r)*.2969;
  s+=(texture(uTex,vUv+uPaso*3.294).r+texture(uTex,vUv-uPaso*3.294).r)*.0945;
  s+=(texture(uTex,vUv+uPaso*5.176).r+texture(uTex,vUv-uPaso*5.176).r)*.0104;
  sal=vec4(s,0,0,1);
}`;

  const F_FINAL = CABEZA + RUIDO + CARGA + `
in vec2 vUv; out vec4 sal;
uniform sampler2D uPiedra,uCerca,uLejos; uniform vec2 uMundo,uVista,uMira; uniform float uDesp,uT,uFuerza;
uniform vec4 uCalma[8]; uniform int uNCalma; uniform float uOrilla;
vec3 fuego(float e){
  // Verde ácido, tirando a amarillo.
  vec3 c=mix(vec3(.015,.05,0.),vec3(.1,.4,.01),smoothstep(0.,.36,e));
  c=mix(c,vec3(.46,1.35,.05),smoothstep(.3,.72,e));
  return mix(c,vec3(1.9,2.6,.75),smoothstep(.7,1.2,e));
}
void main(){
  vec2 q=vec2(vUv.x*uVista.x,(1.-vUv.y)*uVista.y), p=q+vec2(0,uDesp), uv=p/uMundo;
  vec4 s=texture(uPiedra,uv);
  vec3 n=vec3(s.xy*2.-1.,0.); n.z=sqrt(max(0.,1.-dot(n.xy,n.xy)));
  float b=s.a*64.-16.;

  float calma=0.;
  for(int i=0;i<uNCalma;i++){ vec4 r=uCalma[i]; vec2 d=abs(q-r.xy)-r.zw; calma=max(calma,1.-smoothstep(0.,uOrilla,length(max(d,0.)))); }

  float cerca=texture(uCerca,vUv).r; cerca*=cerca;
  float lejos=texture(uLejos,vUv).r;
  vec2 px=26./uVista;
  vec2 g=vec2(texture(uLejos,vUv+vec2(px.x,0)).r-texture(uLejos,vUv-vec2(px.x,0)).r,
              texture(uLejos,vUv-vec2(0,px.y)).r-texture(uLejos,vUv+vec2(0,px.y)).r);
  lejos*=lejos;

  // Piedra con luz fría y rasante desde arriba a la izquierda.
  vec3 key=normalize(vec3(-.62,-.7,.42));
  float dif=max(dot(n,key),0.), bri=pow(max(dot(n,normalize(key+vec3(0,0,1))),0.),26.);
  float hondo=smoothstep(.5,-6.,b);
  vec3 piedra=vec3(.175,.205,.185)*s.z;
  vec3 col=piedra*(.2+1.5*dif*dif)+vec3(.1,.125,.11)*bri*.3;
  col*=1.-.6*hondo;
  col*=mix(1.,.62,smoothstep(.25,1.,length((vUv-.5)*vec2(1.1,1.))*1.35));

  // Las runas encendidas iluminan el relieve que tienen alrededor.
  vec3 luz=normalize(vec3(g*5.,.34));
  float roce=max(dot(n,luz),0.);
  vec3 verde=vec3(.36,1.,.05);
  col+=s.z*verde*(lejos*5.2*roce*roce+cerca*1.5*roce*roce);

  // Energía dentro del surco. El fondo se desplaza con la mirada y da profundidad.
  vec2 cg=carga(uv); float c=cg.x, prof=clamp(-b/cg.y,0.,1.);
  vec2 hp=p+(uMira-q)*.012;
  float flujo=ruido(vec2(hp.x*.045+ruido(hp*.02+uT*.11)*2.4,hp.y*.03+uT*.62));
  float veta=ruido(hp*.11+vec2(uT*.35,uT*1.05));
  float e=c*(.42+.95*flujo+.35*veta);
  // La energía ocupa el fondo de la talla; al cargarse sube por las paredes.
  float dentro=smoothstep(.7,-.7,b), nucleo=smoothstep(.62-.5*min(e,1.),.95-.25*min(e,1.),prof);
  col+=fuego(e)*dentro*(.1+1.05*nucleo)*smoothstep(0.,.12,c);
  col+=vec3(.42,1.,.08)*smoothstep(2.4,0.,abs(b))*c*c*.34;

  // Neblina: solo se ve donde hay luz.
  float nie=ruido(q*.0056+vec2(uT*.05,uT*.09))*.62+ruido(q*.0135+vec2(-uT*.07,uT*.16))*.38;
  nie=smoothstep(.34,.86,nie);
  col+=vec3(.19,.52,.03)*(lejos*2.6*nie+cerca*.34+lejos*.3);

  vec3 base=piedra*(.3+.7*dif)*(1.-.6*hondo);
  col=mix(base,col,uFuerza);
  vec3 quieto=1.-exp(-min(col,vec3(.6,.9,.4))*.5);
  col=1.-exp(-col*1.55);
  // Zona de lectura: menos luz y un tope de luminancia lineal de 0,03.
  float l=dot(pow(quieto,vec3(2.2)),vec3(.2126,.7152,.0722));
  quieto*=pow(min(1.,.03/max(l,1e-5)),1./2.2);
  col=mix(col,quieto,calma);
  sal=vec4(col+(azar(gl_FragCoord.xy+fract(uT)*61.)-.5)/200.,1);
}`;

  const V_BRASA = CABEZA + `layout(location=0) in vec4 aBrasa; uniform vec2 uVista; uniform float uPx; out float vA;
void main(){ vA=aBrasa.w; gl_PointSize=aBrasa.z*uPx; gl_Position=vec4(aBrasa.x/uVista.x*2.-1.,1.-aBrasa.y/uVista.y*2.,0,1); }`;
  const F_BRASA = CABEZA + `in float vA; out vec4 sal; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,0.,r); a*=a; sal=vec4(mix(vec3(.35,.85,.05),vec3(.95,1.,.65),smoothstep(.35,0.,r))*a*vA,1); }`;

  /* ---------- Estado ---------- */
  const reducido = matchMedia("(prefers-reduced-motion: reduce)");
  const motivos = new Set(), parado = () => reducido.matches || motivos.size > 0;
  const MAX_ONDAS = 4, MAX_BRASAS = 90, RADIO = 22;
  const brasas = new Float32Array(MAX_BRASAS * 4), brasasV = new Float32Array(MAX_BRASAS * 4); // x y tamaño alfa | vx vy vida total
  const calmaFija = new Array(8).fill(null); // elementos sticky o fixed: se leen al hacer scroll
  const calmaDoc = new Float32Array(32), calmaU = new Float32Array(32);
  const mira = { x: -9999, y: -9999, dentro: false, sx: 0, sy: 0 };
  const ondas = Array.from({ length: MAX_ONDAS }, () => ({ inicio: -99, fuerza: 0, llegada: null }));
  let prog, texturas = {}, dianas = {}, vao, vaoBrasas, bufBrasas;
  let W = 0, H = 0, MH = 0, movil = false, escala = 1, nCalma = 0, orilla = 64;
  let nodos = 0, tramos = 0, nx, ny, carga, pulso, ta, tb, datos, filas = 1, vecIni, vec, vecL, cola;
  let t = 20, antes = 0, bucle = 0, siguienteOnda = 0, ociosa = 4, turno = 0, espera = 0, sucia = true, ultimoScroll = -1, lentos = 0, pendiente = 0;

  /* ---------- Talla: runas en renglones y grietas que las unen ---------- */
  function tallar() {
    let semilla = 7 + (movil ? 5 : 0);
    const az = () => { semilla = (semilla * 1664525 + 1013904223) >>> 0; return semilla / 4294967296; };
    const X = [], Y = [], T = []; // T: [a, b, semiancho]
    const runas = [];
    const nodo = (x, y) => X.push(x) && Y.push(y) - 1;
    const unir = (a, b, g, paso) => { // parte los tramos largos para que la energía avance con detalle
      const n = Math.max(1, Math.round(Math.hypot(X[b] - X[a], Y[b] - Y[a]) / paso));
      let u = a;
      for (let i = 1; i <= n; i++) {
        const v = i === n ? b : nodo(X[a] + (X[b] - X[a]) * i / n, Y[a] + (Y[b] - Y[a]) * i / n);
        T.push([u, v, g]);
        u = v;
      }
    };

    const renglones = movil ? [112, 46, 168, 46, 128, 46, 178, 46] : [232, 78, 306, 78, 196, 78, 280, 78, 220];
    const hueco = movil ? 30 : 44;
    let y = movil ? 26 : 34, anterior = -1;
    for (let k = 0; y < MH + 40; k++) {
      const alto = renglones[k % renglones.length], chica = alto < 90;
      let x = -alto * (.1 + .4 * az());
      while (x < W + 30) {
        if (chica && az() < .13) { // separador de dos puntos, como en las inscripciones
          const g = alto * .05;
          for (const f of [.34, .66]) T.push([nodo(x, y + alto * f - 1), nodo(x + 1, y + alto * f + 1), g]);
          x += alto * .42;
          continue;
        }
        let i = Math.floor(az() * RUNAS.length);
        if (i === anterior) i = (i + 7) % RUNAS.length;
        anterior = i;
        const h = alto * (.94 + .1 * az()), giro = (az() - .5) * .05, oy = y + (az() - .5) * alto * .05;
        const pon = (a, b) => [x + a * h - (b - .5) * h * giro, oy + b * h + a * h * giro];
        const cortes = RUNAS[i].map(() => []);
        RUNAS[i].forEach((r, a) => RUNAS[i].forEach((s, b) => { // cruces entre trazos
          const dx = r[2] - r[0], dy = r[3] - r[1], ex = s[2] - s[0], ey = s[3] - s[1], det = dx * ey - dy * ex;
          if (a === b || Math.abs(det) < 1e-6) return;
          const u = ((s[0] - r[0]) * ey - (s[1] - r[1]) * ex) / det, v = ((s[0] - r[0]) * dy - (s[1] - r[1]) * dx) / det;
          if (u > -.001 && u < 1.001 && v > -.001 && v < 1.001) cortes[a].push(u);
        }));
        const propios = new Map(), desde = X.length;
        const comun = (a, b) => {
          const c = Math.round(a * 100) + ":" + Math.round(b * 100);
          if (!propios.has(c)) propios.set(c, nodo(...pon(a, b)));
          return propios.get(c);
        };
        const g = Math.max(movil ? 1.8 : 2.3, h * .036);
        RUNAS[i].forEach((r, a) => {
          const us = [0, ...cortes[a].filter(u => u > .01 && u < .99).sort((m, n) => m - n), 1];
          let u = comun(r[0], r[1]);
          for (let j = 1; j < us.length; j++) {
            const v = comun(r[0] + (r[2] - r[0]) * us[j], r[1] + (r[3] - r[1]) * us[j]);
            if (u !== v) unir(u, v, g * (.88 + .24 * az()), 30);
            u = v;
          }
        });
        runas.push({ desde, hasta: X.length, x: x + anchoRuna[i] * h / 2, y: oy + h / 2 });
        x += anchoRuna[i] * h + alto * (chica ? .36 : .3 + .12 * az());
      }
      y += alto + hueco;
    }

    const grieta = (a, b, g) => {
      const L = Math.hypot(X[b] - X[a], Y[b] - Y[a]), n = Math.max(2, Math.min(9, Math.round(L / 17)));
      const ux = -(Y[b] - Y[a]) / L, uy = (X[b] - X[a]) / L, comba = (az() - .5) * L * .3;
      let u = a;
      for (let i = 1; i <= n; i++) {
        const f = i / n, d = Math.sin(f * Math.PI) * comba + (az() - .5) * 13;
        const v = i === n ? b : nodo(X[a] + (X[b] - X[a]) * f + ux * d, Y[a] + (Y[b] - Y[a]) * f + uy * d);
        T.push([u, v, g * (.55 + .9 * az())]);
        if (i < n && az() < .16) { // ramal que muere en la piedra
          const ang = az() * 6.28, m = nodo(X[v] + Math.cos(ang) * 15, Y[v] + Math.sin(ang) * 15);
          T.push([v, m, g * .6], [m, nodo(X[m] + Math.cos(ang + .7) * 13, Y[m] + Math.sin(ang + .7) * 13), g * .3]);
        }
        u = v;
      }
    };
    const enlazar = (p, q) => {
      let mejor = 1e9, a = 0, b = 0;
      for (let i = p.desde; i < p.hasta; i++) for (let j = q.desde; j < q.hasta; j++) {
        const d = (X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2;
        if (d < mejor) { mejor = d; a = i; b = j; }
      }
      if (mejor > 4) grieta(a, b, 1.05);
    };
    // Árbol mínimo: garantiza que una onda pueda llegar a cualquier runa.
    const dist = runas.map(() => 1e9), padre = runas.map(() => 0), hecho = runas.map(() => false);
    let r = 0;
    for (let k = 1; k < runas.length; k++) {
      hecho[r] = true;
      let m = -1;
      for (let j = 0; j < runas.length; j++) {
        if (hecho[j]) continue;
        const d = Math.hypot(runas[j].x - runas[r].x, (runas[j].y - runas[r].y) * .62);
        if (d < dist[j]) { dist[j] = d; padre[j] = r; }
        if (m < 0 || dist[j] < dist[m]) m = j;
      }
      r = m;
      enlazar(runas[padre[r]], runas[r]);
    }
    runas.forEach((p, i) => { // algunos atajos entre renglones
      const q = runas[i + 6 + Math.floor(az() * 8)];
      if (q && az() < .22 && Math.hypot(p.x - q.x, p.y - q.y) < (movil ? 190 : 330)) enlazar(p, q);
    });

    nodos = X.length; tramos = T.length;
    nx = Float32Array.from(X); ny = Float32Array.from(Y);
    carga = new Float32Array(nodos); pulso = new Float32Array(nodos);
    ta = new Uint16Array(tramos); tb = new Uint16Array(tramos);
    filas = Math.ceil((tramos + 1) / 1024);
    datos = new Float32Array(1024 * filas * 4);
    const grado = new Uint16Array(nodos + 1);
    T.forEach(([a, b], i) => { ta[i] = a; tb[i] = b; grado[a]++; grado[b]++; });
    vecIni = new Uint32Array(nodos + 1);
    for (let i = 0; i < nodos; i++) vecIni[i + 1] = vecIni[i] + grado[i];
    vec = new Uint16Array(tramos * 2); vecL = new Float32Array(tramos * 2);
    const pos = vecIni.slice();
    T.forEach(([a, b]) => {
      const L = Math.hypot(nx[a] - nx[b], ny[a] - ny[b]);
      vec[pos[a]] = b; vecL[pos[a]++] = L; vec[pos[b]] = a; vecL[pos[b]++] = L;
    });
    cola = new Uint16Array(65536);
    for (const o of ondas) { o.llegada = new Float32Array(nodos); o.inicio = -99; }
    return T;
  }

  // Para cada punto de la piedra: distancia al surco más cercano, cuál es y en qué parte cae.
  function mapear(T) {
    const s = Math.min(1, Math.sqrt(1.7e6 / (W * MH))), w = Math.round(W * s), h = Math.round(MH * s);
    const borde = new Uint8Array(w * h).fill((RADIO + 16) * 4 - 1), quien = new Uint8Array(w * h * 4);
    for (let i = 0; i < T.length; i++) {
      const g = T[i][2], ax = nx[ta[i]], ay = ny[ta[i]], dx = nx[tb[i]] - ax, dy = ny[tb[i]] - ay;
      const R = RADIO + g, l2 = dx * dx + dy * dy || 1, id = i + 1;
      const x0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - R) * s)), x1 = Math.min(w - 1, Math.ceil((Math.max(ax, ax + dx) + R) * s));
      const y0 = Math.max(0, Math.floor((Math.min(ay, ay + dy) - R) * s)), y1 = Math.min(h - 1, Math.ceil((Math.max(ay, ay + dy) + R) * s));
      for (let j = y0; j <= y1; j++) for (let k = x0, o = j * w + x0; k <= x1; k++, o++) {
        const px = (k + .5) / s - ax, py = (j + .5) / s - ay;
        let f = (px * dx + py * dy) / l2;
        f = f < 0 ? 0 : f > 1 ? 1 : f;
        const ex = px - dx * f, ey = py - dy * f, v = (Math.sqrt(ex * ex + ey * ey) - g + 16) * 4;
        if (v < borde[o]) {
          borde[o] = v < 0 ? 0 : v;
          const c = o * 4;
          quien[c] = id & 255; quien[c + 1] = id >> 8; quien[c + 2] = f * 255; quien[c + 3] = Math.min(255, g * 16);
        }
      }
    }
    return { w, h, borde, quien };
  }

  /* ---------- WebGL ---------- */
  function programa(vs, fs) {
    const p = gl.createProgram();
    for (const [tipo, codigo] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(tipo);
      gl.shaderSource(sh, codigo);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "No se pudo preparar el fondo");
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name;
      u[n.replace("[0]", "")] = gl.getUniformLocation(p, n);
    }
    return { p, u };
  }
  function textura(w, h, interno, formato, tipo, pix, filtro) {
    const x = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, x);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, interno, w, h, 0, formato, tipo, pix);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return x;
  }
  function diana(w, h) {
    const tex = textura(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }
  const usar = (g, d) => {
    gl.useProgram(g.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, d ? d.fb : null);
    gl.viewport(0, 0, d ? d.w : lienzo.width, d ? d.h : lienzo.height);
  };
  const poner = (u, unidad, tex) => { gl.activeTexture(gl.TEXTURE0 + unidad); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u, unidad); };

  function preparar() {
    prog = { piedra: programa(VERTICE, F_PIEDRA), luz: programa(VERTICE, F_LUZ), difuso: programa(VERTICE, F_DIFUSO), final: programa(VERTICE, F_FINAL), brasa: programa(V_BRASA, F_BRASA) };
    vao = gl.createVertexArray();
    vaoBrasas = gl.createVertexArray();
    bufBrasas = gl.createBuffer();
    gl.bindVertexArray(vaoBrasas);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufBrasas);
    gl.bufferData(gl.ARRAY_BUFFER, brasas.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DITHER);
  }

  function ajustarLienzo() {
    const d = Math.min(devicePixelRatio || 1, movil ? 1.6 : 1.5) * escala;
    lienzo.width = Math.max(1, Math.round(W * d));
    lienzo.height = Math.max(1, Math.round(H * d));
  }

  function montar() {
    W = innerWidth; H = innerHeight;
    movil = W < 760;
    orilla = movil ? 64 : 130; // degradado entre la zona de lectura y la piedra viva
    MH = Math.round(H * 1.14);
    lienzo.style.height = H + "px";
    ajustarLienzo();
    Object.values(texturas).forEach(x => gl.deleteTexture(x));
    Object.values(dianas).forEach(d => { gl.deleteTexture(d.tex); gl.deleteFramebuffer(d.fb); });
    const m = mapear(tallar());
    const mapa = textura(m.w, m.h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, m.borde, gl.LINEAR);
    const cw = Math.ceil(W / 4), ch = Math.ceil(H / 4), lw = Math.ceil(W / 14), lh = Math.ceil(H / 14);
    dianas = { piedra: diana(m.w, m.h), luz: diana(cw, ch), cerca: diana(cw, ch), l1: diana(lw, lh), l2: diana(lw, lh) };
    texturas = {
      tramos: textura(m.w, m.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, m.quien, gl.NEAREST),
      cargas: textura(1024, filas, gl.RGBA32F, gl.RGBA, gl.FLOAT, datos, gl.NEAREST)
    };
    gl.bindVertexArray(vao);
    usar(prog.piedra, dianas.piedra);
    poner(prog.piedra.u.uMapa, 0, mapa);
    gl.uniform2f(prog.piedra.u.uMundo, W, MH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteTexture(mapa);
    brasas.fill(0); brasasV.fill(0);
    medirCalma();
  }

  function medirCalma() {
    nCalma = 0;
    for (const e of document.querySelectorAll("[data-calma]")) {
      if (e.parentElement.closest("[data-calma]")?.offsetWidth) continue; // ya cubierto por su contenedor
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || nCalma === 8) continue;
      calmaFija[nCalma] = /sticky|fixed/.test(getComputedStyle(e).position) ? e : null;
      calmaDoc.set([r.left + scrollX + r.width / 2, r.top + scrollY + r.height / 2, r.width / 2 + 10, r.height / 2 + 8], nCalma++ * 4);
    }
    sucia = true;
    if (parado()) pedir();
  }

  /* ---------- Ondas ---------- */
  // Nunca hay dos ondas en menos de 0,45 s: una runa no puede parpadear más de 3 veces por segundo.
  function nuevaOnda(fuerza) {
    if (!API.activo || parado() || t < siguienteOnda) return null;
    siguienteOnda = t + .45;
    const o = ondas[turno = (turno + 1) % MAX_ONDAS];
    o.inicio = t; o.fuerza = fuerza;
    return o;
  }
  const desplazamiento = () => reducido.matches ? 0 : (MH - H) * Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - H));

  // Si acaba de salir otra onda, la última petición espera su turno en vez de perderse.
  function aplazar(accion, ...datos) {
    clearTimeout(espera);
    if (t >= siguienteOnda || parado()) return false;
    espera = setTimeout(accion, (siguienteOnda - t) * 1000 + 30, ...datos);
    return true;
  }

  function onda(x, y, fuerza = 1) {
    if (aplazar(onda, x, y, fuerza)) return;
    const o = nuevaOnda(fuerza);
    if (!o) return;
    y += desp;
    const L = o.llegada.fill(1e6);
    let mejor = 1e9, cab = 0, fin = 0;
    for (let i = 0; i < nodos; i++) mejor = Math.min(mejor, Math.hypot(nx[i] - x, ny[i] - y));
    for (let i = 0; i < nodos; i++) {
      const d = Math.hypot(nx[i] - x, ny[i] - y);
      if (d < mejor + 46) { L[i] = d; cola[fin++ & 65535] = i; }
    }
    while (cab !== fin) { // camino más corto por los surcos
      const a = cola[cab++ & 65535];
      for (let k = vecIni[a]; k < vecIni[a + 1]; k++) {
        const b = vec[k], d = L[a] + vecL[k];
        if (d < L[b] - .5) { L[b] = d; cola[fin++ & 65535] = b; }
      }
    }
    for (let i = 0; i < nodos; i++) L[i] /= movil ? 620 : 980;
  }

  function barrido(x, y) {
    if (aplazar(barrido, x, y)) return;
    const o = nuevaOnda(.85);
    if (!o) return;
    for (let i = 0; i < nodos; i++) o.llegada[i] = Math.hypot(nx[i] - x, (ny[i] - desp - y) * 1.25) / (movil ? 700 : 1250);
  }

  /* ---------- Fotograma ---------- */
  let desp = 0;
  const suave = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);

  function simular(dt, fija) {
    const baja = Math.exp(-dt / 2.1), sube = 1 - Math.exp(-dt / .16), R = movil ? 150 : 235;
    const mx = mira.x, my = mira.y + desp;
    for (let i = 0; i < nodos; i++) {
      const x = nx[i], y = ny[i];
      let c = carga[i] * baja;
      if (mira.dentro) {
        const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const k = 1 - d2 / (R * R), meta = Math.min(1.1, k * 1.5);
          if (meta > c) c += (meta - c) * sube;
        }
      }
      let p = 0;
      for (let k = 0; k < MAX_ONDAS; k++) {
        const o = ondas[k], edad = t - o.inicio;
        if (edad > 9) continue;
        const s = edad - o.llegada[i];
        if (s <= 0) continue;
        const f = o.fuerza * Math.exp(-o.llegada[i] * .42), v = (s < .2 ? suave(s / .2) : Math.exp(-(s - .2) / .55)) * f;
        if (v > p) p = v;
        if (s < .5 && c < f * .62) c += (f * .62 - c) * sube;
      }
      carga[i] = c;
      // Rescoldo: manchas de energía que se mueven muy despacio por la piedra.
      const m = Math.sin(x * .0052 + t * .21) + Math.sin(y * .0071 - t * .16 + 1.7) + Math.sin((x - y) * .0034 + t * .12 + 4);
      const reposo = .17 + .46 * suave((m + .2) / 2.5);
      const e = Math.max(reposo, c) + p * .95;
      pulso[i] = fija === undefined ? (e > 1.25 ? 1.25 : e) : fija;
    }
    for (let i = 0, o = 4; i < tramos; i++, o += 4) { datos[o] = pulso[ta[i]]; datos[o + 1] = pulso[tb[i]]; }
  }

  function calmaEn(x, y) {
    let c = 0;
    for (let i = 0; i < nCalma; i++) {
      const o = i * 4, dx = Math.max(0, Math.abs(x - calmaU[o]) - calmaU[o + 2]), dy = Math.max(0, Math.abs(y - calmaU[o + 1]) - calmaU[o + 3]);
      c = Math.max(c, 1 - Math.hypot(dx, dy) / orilla);
    }
    return c;
  }

  function moverBrasas(dt) {
    const n = movil ? 34 : MAX_BRASAS;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      if (brasasV[o + 2] <= 0) {
        brasas[o + 3] = 0;
        const k = Math.floor(Math.random() * nodos);
        if (pulso[k] < .42 || Math.random() > pulso[k] * dt * 5) continue;
        brasas[o] = nx[k]; brasas[o + 1] = ny[k] - desp; brasas[o + 2] = 2.5 + Math.random() * 4.5;
        brasasV[o] = (Math.random() - .5) * 16; brasasV[o + 1] = -14 - Math.random() * 34;
        brasasV[o + 2] = brasasV[o + 3] = 1.6 + Math.random() * 2.4;
      }
      brasasV[o + 2] -= dt;
      brasasV[o] += Math.sin(t * 1.7 + i * 2.1) * 20 * dt;
      brasas[o] += brasasV[o] * dt; brasas[o + 1] += brasasV[o + 1] * dt;
      const v = brasasV[o + 2] / brasasV[o + 3];
      brasas[o + 3] = Math.min(1, (1 - v) * 6) * Math.max(0, v) * INTENSIDAD * Math.max(0, 1 - calmaEn(brasas[o], brasas[o + 1]) * 1.6);
    }
  }

  function dibujar() {
    for (let i = 0; i < nCalma; i++) {
      const o = i * 4;
      if (calmaFija[i]) {
        if (!sucia && scrollY === ultimoScroll) continue;
        const r = calmaFija[i].getBoundingClientRect();
        calmaU[o] = r.left + r.width / 2; calmaU[o + 1] = r.top + r.height / 2;
      } else { calmaU[o] = calmaDoc[o] - scrollX; calmaU[o + 1] = calmaDoc[o + 1] - scrollY; }
      calmaU[o + 2] = calmaDoc[o + 2]; calmaU[o + 3] = calmaDoc[o + 3];
    }
    sucia = false; ultimoScroll = scrollY;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texturas.cargas);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, filas, gl.RGBA, gl.FLOAT, datos);

    let g = prog.luz, u = g.u;
    usar(g, dianas.luz);
    poner(u.uCargas, 0, texturas.cargas); poner(u.uTramos, 1, texturas.tramos); poner(u.uPiedra, 2, dianas.piedra.tex);
    gl.uniform2f(u.uMundo, W, MH); gl.uniform2f(u.uVista, W, H); gl.uniform1f(u.uDesp, desp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    g = prog.difuso; u = g.u;
    const pasar = (de, a, x, y) => { usar(g, a); poner(u.uTex, 3, de.tex); gl.uniform2f(u.uPaso, x, y); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const { luz, cerca, l1, l2 } = dianas;
    pasar(luz, l1, 1.1 / luz.w, 0);
    pasar(l1, l2, 0, 1.15 / l1.h);
    pasar(l2, l1, 1.15 / l1.w, 0);
    pasar(l1, l2, 0, 1.15 / l1.h);
    pasar(luz, cerca, 1 / luz.w, 0);
    pasar(cerca, luz, 0, 1 / luz.h);

    g = prog.final; u = g.u;
    usar(g, null);
    poner(u.uCargas, 0, texturas.cargas); poner(u.uTramos, 1, texturas.tramos); poner(u.uPiedra, 2, dianas.piedra.tex);
    poner(u.uCerca, 3, luz.tex); poner(u.uLejos, 4, l2.tex);
    gl.uniform2f(u.uMundo, W, MH); gl.uniform2f(u.uVista, W, H); gl.uniform1f(u.uDesp, desp);
    gl.uniform1f(u.uT, t); gl.uniform1f(u.uFuerza, INTENSIDAD); gl.uniform2f(u.uMira, mira.sx, mira.sy);
    gl.uniform4fv(u.uCalma, calmaU); gl.uniform1i(u.uNCalma, nCalma); gl.uniform1f(u.uOrilla, orilla);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (reducido.matches) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(prog.brasa.p);
    gl.bindVertexArray(vaoBrasas);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufBrasas);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, brasas);
    gl.uniform2f(prog.brasa.u.uVista, W, H);
    gl.uniform1f(prog.brasa.u.uPx, lienzo.width / W);
    gl.drawArrays(gl.POINTS, 0, movil ? 34 : MAX_BRASAS);
  }

  function paso(dt) {
    t += dt;
    desp = desplazamiento();
    const k = 1 - Math.exp(-dt * 7);
    mira.sx += ((mira.dentro ? mira.x : W / 2) - mira.sx) * k;
    mira.sy += ((mira.dentro ? mira.y : H / 2) - mira.sy) * k;
    if (t > ociosa) { // una onda floja de vez en cuando mantiene viva la piedra
      ociosa = t + 8 + Math.random() * 5;
      onda(Math.random() * W, Math.random() * H, .5);
    }
    simular(dt);
    moverBrasas(dt);
    dibujar();
  }

  function cuadro(ahora) {
    bucle = requestAnimationFrame(cuadro);
    const ms = ahora - antes;
    antes = ahora;
    // Si el equipo no llega, baja la resolución (nunca por una pestaña frenada).
    lentos = ms > 21 && ms < 90 ? lentos + 1 : Math.max(0, lentos - .5);
    if (lentos > 45 && escala > .55) { escala *= .8; lentos = 0; ajustarLienzo(); }
    paso(Math.min(ms, 50) / 1000);
  }

  // Movimiento reducido o en pausa: un solo fotograma, que se repinta si cambia el scroll o el tamaño.
  function fijo() {
    pendiente = 0;
    if (!reducido.matches) { desp = desplazamiento(); return dibujar(); } // en pausa: lo último que había
    t = 27.5; desp = 0;
    carga.fill(0);
    mira.sx = W / 2; mira.sy = H / 2;
    simular(0);
    dibujar();
  }
  const pedir = () => { if (API.activo && !pendiente) pendiente = requestAnimationFrame(fijo); };

  function arrancar() {
    cancelAnimationFrame(bucle);
    bucle = 0;
    if (!API.activo) return;
    if (parado()) pedir();
    else if (!document.hidden) { antes = performance.now(); ociosa = Math.max(ociosa, t + 3); bucle = requestAnimationFrame(cuadro); }
  }

  function parar(motivo, si) {
    if (si) motivos.add(motivo); else motivos.delete(motivo);
    arrancar();
  }
  // La pausa elegida por la persona se recuerda en este navegador y vale para todas las páginas.
  function botonPausa(b) {
    const CLAVE = "fondo-en-pausa";
    const pintar = () => { b.textContent = motivos.has("persona") ? "Activar fondo" : "Pausar fondo"; b.hidden = !API.activo || reducido.matches; };
    try { if (localStorage.getItem(CLAVE)) parar("persona", true); } catch { /* sin almacenamiento */ }
    b.addEventListener("click", () => {
      const si = !motivos.has("persona");
      parar("persona", si);
      try { if (si) localStorage.setItem(CLAVE, "1"); else localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
      pintar();
    });
    reducido.addEventListener("change", pintar);
    pintar();
  }

  /* ---------- Eventos ---------- */
  const pasivo = { passive: true };
  let toque = null;
  function iniciar() {
    document.body.prepend(lienzo);
    try { preparar(); montar(); } catch (e) { console.warn("Fondo desactivado:", e.message); lienzo.remove(); return; }
    API.activo = true;
    Object.assign(API, { onda, barrido, medirCalma, parar, pintar(valor) { simular(0, valor); dibujar(); } });

    addEventListener("pointermove", e => { mira.x = e.clientX; mira.y = e.clientY; mira.dentro = true; }, pasivo);
    addEventListener("pointerdown", e => {
      toque = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      mira.x = e.clientX; mira.y = e.clientY; mira.dentro = true;
    }, pasivo);
    addEventListener("pointerup", e => {
      if (toque && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 10 && e.timeStamp - toque.t < 600) onda(e.clientX, e.clientY);
      toque = null;
      if (e.pointerType !== "mouse") mira.dentro = false;
    }, pasivo);
    addEventListener("pointercancel", () => { toque = null; mira.dentro = false; }, pasivo); // el dedo pasa a hacer scroll
    document.documentElement.addEventListener("pointerleave", () => { mira.dentro = false; }, pasivo);
    addEventListener("scroll", () => { if (parado()) pedir(); }, pasivo);
    document.addEventListener("visibilitychange", arrancar);
    reducido.addEventListener("change", arrancar);
    let reloj = 0;
    addEventListener("resize", () => {
      clearTimeout(reloj);
      reloj = setTimeout(() => {
        // La barra del navegador del móvil cambia un poco el alto: no hace falta volver a tallar.
        if (innerWidth === W && innerHeight <= H && H - innerHeight < 130) return medirCalma();
        montar();
        if (parado()) pedir();
      }, 160);
    }, pasivo);
    new ResizeObserver(medirCalma).observe(document.body);
    document.fonts?.ready.then(medirCalma);
    lienzo.addEventListener("webglcontextlost", e => { e.preventDefault(); API.activo = false; arrancar(); lienzo.style.visibility = "hidden"; });
    lienzo.addEventListener("webglcontextrestored", () => {
      texturas = {}; dianas = {};
      try { preparar(); montar(); API.activo = true; lienzo.style.visibility = ""; arrancar(); } catch { /* queda el color liso */ }
    });
    if (!reducido.matches) paso(0);
    arrancar();
    document.querySelectorAll("[data-fondo-pausa]").forEach(botonPausa);
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", iniciar); else iniciar();
  return API;
})();
