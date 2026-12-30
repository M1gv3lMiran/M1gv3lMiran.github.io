/* Coches, cuentas y permisos.
   · Con js/config.js relleno: Supabase. Quién puede editar lo decide su base de datos
     (supabase/esquema.sql); aquí solo se pregunta para saber qué botones enseñar.
   · Sin rellenar: demostración en la memoria de la pestaña. No protege nada. */
window.Datos = (function () {
  'use strict';

  var CATALOGO = [
    { id: 'bmw-e46', modelo: 'BMW E46', color: 'negro', modelo3d: 'modelos/bmw-e46.glb', foto: 'fotos/bmw-e46.webp', peso: 7012912 },
    { id: 'seat-leon-1p', modelo: 'Seat León 1P', color: 'blanco', modelo3d: 'modelos/seat-leon-1p.glb', foto: 'fotos/seat-leon-1p.webp', peso: 8177512 }
  ];
  var CAMPOS = ['alias', 'modelo', 'chuches', 'descripcion', 'fallos'];
  var CFG = window.CARS_CONFIG || {};

  var sesion = null;       // { correo } o null
  var mios = [];           // ids de los coches de esta cuenta
  var fichas = {};
  var oyentes = [];
  CATALOGO.forEach(function (c) {
    fichas[c.id] = { alias: '', modelo: c.modelo, chuches: '', descripcion: '', fallos: [] };
  });

  function avisar() { oyentes.forEach(function (f) { f(); }); }
  function copia(x) { return JSON.parse(JSON.stringify(x)); }
  function soloCampos(d) {
    var r = {};
    CAMPOS.forEach(function (c) { r[c] = d[c]; });
    return r;
  }

  /* ---------- demostración ---------- */
  function crearDemo() {
    var cuentas = new Map();   // solo en memoria: se borra al recargar
    var duenos = {};
    var codigos = { 'DEMO-NEGRO': 'bmw-e46', 'DEMO-BLANCO': 'seat-leon-1p' };
    function entrar(correo) {
      sesion = { correo: correo };
      mios = Object.keys(duenos).filter(function (id) { return duenos[id] === correo; });
      avisar();
    }
    return {
      iniciar: async function () {},
      registrar: async function (correo, clave) {
        if (cuentas.has(correo)) throw new Error('Ya hay una cuenta con ese correo. Inicia sesión.');
        cuentas.set(correo, clave);
        entrar(correo);
        return 'dentro';
      },
      entrar: async function (correo, clave) {
        if (cuentas.get(correo) !== clave) throw new Error('El correo o la contraseña no coinciden.');
        entrar(correo);
      },
      salir: async function () { sesion = null; mios = []; avisar(); },
      guardar: async function (id, datos) {
        if (!sesion || duenos[id] !== sesion.correo) throw new Error('Este coche no es de tu cuenta.');
        fichas[id] = copia(datos);
      },
      afiliar: async function (codigo) {
        var id = codigos[codigo.trim().toUpperCase()];
        if (!id || duenos[id]) throw new Error('Código no válido, usado o caducado.');
        duenos[id] = sesion.correo;
        mios.push(id);
        avisar();
        return id;
      }
    };
  }

  /* ---------- Supabase ---------- */
  function esClaveSecreta(k) {
    if (/^sb_secret_/.test(k)) return true;
    try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; }
    catch (e) { return false; }
  }

  function traducir(e) {
    var c = e && e.code;
    var textos = {
      invalid_credentials: 'El correo o la contraseña no coinciden.',
      email_not_confirmed: 'Falta confirmar el correo: abre el enlace que te hemos enviado.',
      user_already_exists: 'Ya hay una cuenta con ese correo. Inicia sesión.',
      email_exists: 'Ya hay una cuenta con ese correo. Inicia sesión.',
      weak_password: 'Esa contraseña es demasiado fácil. Prueba con otra más larga.',
      email_address_invalid: 'Ese correo no es válido.',
      email_address_not_authorized: 'No se puede enviar el correo de confirmación a esa dirección.',
      over_email_send_rate_limit: 'Se han enviado demasiados correos. Prueba dentro de un rato.',
      over_request_rate_limit: 'Demasiados intentos. Espera un poco y vuelve a probar.',
      signup_disabled: 'Ahora mismo no se pueden crear cuentas.',
      '42501': 'Este coche no es de tu cuenta.',
      PGRST301: 'La sesión ha caducado. Vuelve a iniciarla.'
    };
    if (textos[c]) return new Error(textos[c]);
    // Los avisos propios de esquema.sql ya vienen en español
    if (c === 'P0001' || c === '22023') return new Error(e.message + '.');
    if (c === '23514') return new Error('Hay un texto demasiado largo.');
    return new Error('No se ha podido conectar. Comprueba la conexión y vuelve a probar.');
  }

  function crearSupabase() {
    var sb;
    async function pedir(promesa) {
      var r;
      try { r = await promesa; } catch (e) { throw traducir(e); }
      if (r.error) throw traducir(r.error);
      return r.data;
    }
    async function ponerSesion(s) {
      var correo = s && s.user ? s.user.email : null;
      var lista = correo ? await pedir(sb.rpc('mis_coches')) : [];
      sesion = correo ? { correo: correo } : null;
      mios = lista;
      avisar();
    }
    function cargarLibreria() {
      return new Promise(function (ok, mal) {
        var s = document.createElement('script');
        s.src = 'supabase.js';
        s.onload = ok;
        s.onerror = function () { mal(new Error('No se ha podido cargar la conexión.')); };
        document.head.appendChild(s);
      });
    }
    return {
      iniciar: async function () {
        await cargarLibreria();
        sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { flowType: 'pkce' } });
        // Sesión que caduca o que se cierra en otra pestaña. Fuera del aviso: dentro, la librería se bloquea.
        sb.auth.onAuthStateChange(function (ev, s) {
          if (ev !== 'SIGNED_OUT' && ev !== 'SIGNED_IN') return;
          var correo = s && s.user ? s.user.email : null;
          if (correo === (sesion ? sesion.correo : null)) return;
          setTimeout(function () { ponerSesion(s).catch(function () {}); }, 0);
        });
        var filas = await pedir(sb.from('coches').select('id,' + CAMPOS.join(',')));
        if (!filas || !filas.length) throw new Error('El servidor no tiene los coches. ¿Se ha ejecutado esquema.sql?');
        filas.forEach(function (f) { if (fichas[f.id]) fichas[f.id] = soloCampos(f); });
        await ponerSesion((await pedir(sb.auth.getSession())).session);
      },
      registrar: async function (correo, clave) {
        var d = await pedir(sb.auth.signUp({
          email: correo, password: clave,
          options: { emailRedirectTo: location.origin + location.pathname }
        }));
        if (!d.session) return 'confirmar';
        await ponerSesion(d.session);
        return 'dentro';
      },
      entrar: async function (correo, clave) {
        var d = await pedir(sb.auth.signInWithPassword({ email: correo, password: clave }));
        await ponerSesion(d.session);
      },
      salir: async function () {
        await sb.auth.signOut({ scope: 'local' });
        await ponerSesion(null);
      },
      guardar: async function (id, datos) {
        // Si el coche no es suyo, la base de datos no cambia ninguna fila y no da error
        var filas = await pedir(sb.from('coches').update(soloCampos(datos)).eq('id', id).select('id,' + CAMPOS.join(',')));
        if (!filas.length) throw new Error('No se ha guardado: este coche no es de tu cuenta.');
        fichas[id] = soloCampos(filas[0]);
      },
      afiliar: async function (codigo) {
        var id = await pedir(sb.rpc('afiliar_coche', { p_codigo: codigo }));
        mios = await pedir(sb.rpc('mis_coches'));
        avisar();
        return id;
      }
    };
  }

  var modo = CFG.supabaseUrl || CFG.supabaseKey ? 'supabase' : 'demo';
  var motor = modo === 'demo' ? crearDemo() : crearSupabase();
  var problema = '';

  async function iniciar() {
    try {
      if (modo === 'supabase') {
        // Si falta algo se dice: nunca se pasa a demostración sin avisar
        if (!CFG.supabaseUrl || !CFG.supabaseKey) throw new Error('Falta la dirección o la clave pública en js/config.js.');
        if (esClaveSecreta(CFG.supabaseKey)) throw new Error('En js/config.js hay una clave secreta. Quítala y anúlala en Supabase.');
      }
      await motor.iniciar();
    } catch (e) {
      problema = e.message;
    }
    avisar();
  }

  return {
    modo: modo,
    catalogo: CATALOGO,
    iniciar: iniciar,
    problema: function () { return problema; },
    sesion: function () { return sesion; },
    misCoches: function () { return mios.slice(); },
    esMio: function (id) { return !!sesion && mios.indexOf(id) >= 0; },
    ficha: function (id) { return copia(fichas[id]); },
    alCambiar: function (f) { oyentes.push(f); },
    registrar: function (c, p) { return motor.registrar(c, p); },
    entrar: function (c, p) { return motor.entrar(c, p); },
    salir: function () { return motor.salir(); },
    guardar: function (id, d) { return motor.guardar(id, d); },
    afiliar: function (c) { return motor.afiliar(c); }
  };
})();
