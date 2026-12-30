/* Pantallas: carrusel de inicio (#/), ficha de cada coche (#/coche/<id>), cuenta y perfil. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function crear(etiqueta, clase, texto) {
    var e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }
  var menosMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
  var catalogo = Datos.catalogo;
  var cocheActual = null;      // elemento del catálogo, o null en el inicio

  /* ---------- carrusel ---------- */
  var pista = $('pista'), puntos = $('puntos');
  var btnAnterior = $('btnAnterior'), btnSiguiente = $('btnSiguiente');
  var activo = -1;

  catalogo.forEach(function (c, i) {
    var a = crear('a', 'lamina');
    a.href = '#/coche/' + c.id;
    a.draggable = false;
    var img = crear('img');
    img.src = c.foto;
    img.width = 1600;
    img.height = 900;
    img.alt = 'Coche ' + c.color;
    img.draggable = false;
    var pie = crear('span', 'lamina-pie');
    pie.append(crear('span', 'lamina-nombre'), crear('span', 'lamina-ver', 'Ver ficha'));
    a.append(img, pie);
    var hueco = crear('div', i === 0 ? 'hueco activo' : 'hueco');
    hueco.setAttribute('role', 'group');
    hueco.setAttribute('aria-roledescription', 'diapositiva');
    hueco.setAttribute('aria-label', (i + 1) + ' de ' + catalogo.length);
    hueco.append(a);
    pista.append(hueco);

    var b = crear('button', 'punto');
    b.type = 'button';
    b.addEventListener('click', function () { irA(i); });
    puntos.append(b);
  });
  var huecos = Array.from(pista.children);

  function nombreDe(c) {
    var f = Datos.ficha(c.id);
    return f.alias || f.modelo || c.modelo;
  }
  function pintarNombres() {
    catalogo.forEach(function (c, i) {
      huecos[i].querySelector('.lamina-nombre').textContent = nombreDe(c);
      puntos.children[i].setAttribute('aria-label', 'Ir a ' + nombreDe(c));
    });
  }

  function posicion(i) {
    var h = huecos[i];
    return h.offsetLeft - (pista.clientWidth - h.offsetWidth) / 2;
  }
  function irA(i) {
    i = Math.max(0, Math.min(huecos.length - 1, i));
    pista.scrollTo({ left: posicion(i), behavior: menosMovimiento.matches ? 'auto' : 'smooth' });
  }
  function masCercano() {
    var mejor = 0, dist = Infinity;
    huecos.forEach(function (h, i) {
      var d = Math.abs(posicion(i) - pista.scrollLeft);
      if (d < dist) { dist = d; mejor = i; }
    });
    return mejor;
  }
  function marcar(i, anunciar) {
    if (i === activo) return;
    activo = i;
    huecos.forEach(function (h, k) { h.classList.toggle('activo', k === i); });
    Array.from(puntos.children).forEach(function (p, k) {
      if (k === i) p.setAttribute('aria-current', 'true'); else p.removeAttribute('aria-current');
    });
    // Al llegar a un extremo, el foco pasa al otro botón para no perderse
    var foco = document.activeElement;
    btnAnterior.disabled = i === 0;
    btnSiguiente.disabled = i === huecos.length - 1;
    if (foco === btnAnterior && btnAnterior.disabled) btnSiguiente.focus();
    if (foco === btnSiguiente && btnSiguiente.disabled) btnAnterior.focus();
    if (anunciar) $('anuncio').textContent = nombreDe(catalogo[i]) + ', ' + (i + 1) + ' de ' + huecos.length;
  }

  pista.addEventListener('scroll', function () {
    if (!cocheActual) marcar(masCercano(), true);
  }, { passive: true });
  btnAnterior.addEventListener('click', function () { irA(activo - 1); });
  btnSiguiente.addEventListener('click', function () { irA(activo + 1); });
  $('vistaInicio').addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var destino = { ArrowLeft: activo - 1, ArrowRight: activo + 1, Home: 0, End: huecos.length - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    irA(destino);
  });
  // Al tabular, el coche enfocado se trae al centro
  pista.addEventListener('focusin', function (e) {
    var i = huecos.findIndex(function (h) { return h.contains(e.target); });
    if (i >= 0 && e.target.matches(':focus-visible')) irA(i);
  });
  window.addEventListener('resize', function () {
    if (!cocheActual && activo >= 0) pista.scrollTo({ left: posicion(activo), behavior: 'auto' });
  }, { passive: true });

  // Arrastre con ratón. El dedo y el lápiz ya desplazan la pista de forma nativa.
  (function () {
    var x0 = 0, s0 = 0, indice0 = 0, bajado = false, arrastrando = false, espera = 0;
    // El ajuste automático vuelve cuando la pista ha llegado, para que no dé un salto
    function asentar() {
      if (bajado) return;
      clearTimeout(espera);
      pista.classList.remove('arrastrando');
    }
    pista.addEventListener('scrollend', asentar);
    pista.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      clearTimeout(espera);
      bajado = true; arrastrando = false;
      x0 = e.clientX; s0 = pista.scrollLeft; indice0 = activo;
    });
    window.addEventListener('pointermove', function (e) {
      if (!bajado) return;
      var dx = e.clientX - x0;
      if (!arrastrando && Math.abs(dx) < 6) return;
      arrastrando = true;
      pista.classList.add('arrastrando');
      pista.scrollLeft = s0 - dx;
    });
    function soltar(e) {
      if (!bajado) return;
      bajado = false;
      if (!arrastrando) return;
      var dx = e.clientX - x0;
      irA(Math.abs(dx) > 60 ? indice0 - Math.sign(dx) : indice0);
      espera = setTimeout(asentar, 1500);   // navegadores sin scrollend
    }
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
    pista.addEventListener('click', function (e) {
      if (arrastrando) { e.preventDefault(); arrastrando = false; }
    }, true);
  })();

  /* ---------- ficha ---------- */
  var CAMPOS = [
    { id: 'alias', nombre: 'Alias', max: 60, vacio: 'Sin alias todavía', pista: 'Ponle un alias' },
    { id: 'modelo', nombre: 'Modelo', max: 80, vacio: 'Sin modelo todavía', pista: 'Marca y modelo' },
    { id: 'chuches', nombre: 'Chuches', max: 600, vacio: 'Sin chuches todavía', pista: 'Extras y accesorios, separados por comas' },
    { id: 'descripcion', nombre: 'Descripción', max: 3000, vacio: 'Sin descripción todavía', pista: 'Cuenta la historia de tu coche', largo: true }
  ];
  var btnEditar = $('btnEditar'), btnCancelar = $('btnCancelar'), btnGuardar = $('btnGuardar');
  var btnAnadir = $('btnAnadirFallo'), mensajeFicha = $('mensajeFicha');
  var editando = false, guardando = false, borrador = null;

  function hayCambios() {
    return editando && JSON.stringify(borrador) !== JSON.stringify(Datos.ficha(cocheActual.id));
  }

  function pintarCampos(f) {
    $('campos').replaceChildren.apply($('campos'), CAMPOS.map(function (c) {
      var fila = crear('div', 'fila');
      var hueco = crear('div', 'campo-wrap');
      var clase = 'valor-' + (c.id === 'descripcion' ? 'desc' : c.id);
      var etiqueta = crear(editando ? 'label' : 'span', 'etiqueta', c.nombre);
      if (editando) {
        var inp = crear(c.largo ? 'textarea' : 'input', 'campo-edit ' + clase);
        if (!c.largo) inp.type = 'text';
        inp.id = 'campo-' + c.id;
        inp.maxLength = c.max;
        inp.placeholder = c.pista;
        inp.value = f[c.id];
        inp.addEventListener('input', function () { borrador[c.id] = inp.value; });
        etiqueta.htmlFor = inp.id;
        hueco.append(inp);
      } else {
        hueco.append(crear('span', 'valor ' + clase + (f[c.id] ? '' : ' es-ejemplo'), f[c.id] || c.vacio));
      }
      fila.append(etiqueta, hueco);
      return fila;
    }));
  }

  function filaFallo(fallo, i) {
    var fila = crear('div', 'fallo' + (fallo.pendiente ? ' pendiente' : ''));
    var hueco = crear('div', 'fallo-texto-wrap');
    fila.append(hueco);
    if (!editando) {
      hueco.append(crear('span', 'fallo-nombre', fallo.texto));
      fila.append(crear('span', 'estado' + (fallo.pendiente ? ' pendiente' : ''), fallo.pendiente ? 'Fallo todavía' : 'Arreglado'));
      return fila;
    }
    var inp = crear('input', 'fallo-input');
    inp.type = 'text';
    inp.maxLength = 200;
    inp.value = fallo.texto;
    inp.placeholder = 'Qué le falla';
    inp.setAttribute('aria-label', 'Fallo ' + (i + 1));
    inp.addEventListener('input', function () { fallo.texto = inp.value; });
    hueco.append(inp);

    var estado = crear('button', 'btn estado');
    estado.type = 'button';
    function pintar() {
      fila.classList.toggle('pendiente', fallo.pendiente);
      estado.classList.toggle('pendiente', fallo.pendiente);
      estado.textContent = fallo.pendiente ? 'Fallo todavía' : 'Arreglado';
      estado.setAttribute('aria-label', 'Fallo ' + (i + 1) + ': ' + estado.textContent + '. Pulsa para cambiarlo');
    }
    estado.addEventListener('click', function () { fallo.pendiente = !fallo.pendiente; pintar(); });
    pintar();

    var quitar = crear('button', 'btn btn-sutil', 'Quitar');
    quitar.type = 'button';
    quitar.setAttribute('aria-label', 'Quitar el fallo ' + (i + 1));
    quitar.addEventListener('click', function () {
      borrador.fallos.splice(i, 1);
      pintarFallos(borrador.fallos);
      btnAnadir.focus();
    });
    var botones = crear('div', 'fallo-botones');
    botones.append(estado, quitar);
    fila.append(botones);
    return fila;
  }

  function pintarFallos(fallos) {
    var filas = fallos.map(filaFallo);
    if (!filas.length) filas = [crear('p', 'sin-fallos', 'Sin fallos apuntados')];
    $('listaFallos').replaceChildren.apply($('listaFallos'), filas);
    btnAnadir.disabled = fallos.length >= 50;
  }

  function pintarFicha() {
    if (!cocheActual) return;
    var mio = Datos.esMio(cocheActual.id);
    if (editando && !mio) { editando = false; borrador = null; }   // se ha cerrado la sesión
    var f = editando ? borrador : Datos.ficha(cocheActual.id);
    btnEditar.hidden = !mio || editando;
    btnCancelar.hidden = btnGuardar.hidden = btnAnadir.hidden = !editando;
    $('permiso').textContent = editando ? '' :
      mio ? 'Este coche es tuyo.' :
      Datos.sesion() ? 'Solo lectura: este coche no es de tu cuenta.' :
      'Solo lectura. Para editarla, inicia sesión con la cuenta de este coche.';
    pintarCampos(f);
    pintarFallos(f.fallos);
  }

  btnEditar.addEventListener('click', function () {
    if (!Datos.esMio(cocheActual.id)) return;
    borrador = Datos.ficha(cocheActual.id);
    editando = true;
    mensajeFicha.textContent = '';
    pintarFicha();
    $('campo-alias').focus();
  });
  function terminarEdicion(mensaje) {
    editando = false;
    borrador = null;
    mensajeFicha.classList.remove('error');
    mensajeFicha.textContent = mensaje;
    pintarFicha();
    btnEditar.focus();
  }
  btnCancelar.addEventListener('click', function () {
    if (hayCambios() && !confirm('¿Descartar los cambios?')) return;
    terminarEdicion('');
  });
  btnAnadir.addEventListener('click', function () {
    borrador.fallos.push({ texto: '', pendiente: true });
    pintarFallos(borrador.fallos);
    $('listaFallos').lastElementChild.querySelector('input').focus();
  });
  $('formFicha').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!editando || guardando) return;
    var id = cocheActual.id;
    var limpio = JSON.parse(JSON.stringify(borrador));
    CAMPOS.forEach(function (c) { limpio[c.id] = limpio[c.id].trim(); });
    limpio.fallos = limpio.fallos
      .map(function (x) { return { texto: x.texto.trim(), pendiente: x.pendiente }; })
      .filter(function (x) { return x.texto; });
    guardando = true;
    btnGuardar.disabled = btnCancelar.disabled = true;
    btnGuardar.textContent = 'Guardando…';
    try {
      await Datos.guardar(id, limpio);
      pintarNombres();
      pintarTitulo();
      if (cocheActual && cocheActual.id === id) terminarEdicion('Cambios guardados.');
    } catch (err) {
      // Se queda en edición para no perder lo escrito
      mensajeFicha.classList.add('error');
      mensajeFicha.textContent = err.message;
    } finally {
      guardando = false;
      btnGuardar.disabled = btnCancelar.disabled = false;
      btnGuardar.textContent = 'Guardar';
    }
  });
  window.addEventListener('beforeunload', function (e) {
    if (hayCambios()) e.preventDefault();
  });

  /* ---------- pantallas ---------- */
  function rutaDe(coche) { return coche ? '#/coche/' + coche.id : '#/'; }
  function pintarTitulo() {
    document.title = (cocheActual ? nombreDe(cocheActual) + ' · ' : '') + 'Cars For You';
  }
  function navegar(alCargar) {
    if (location.hash === '#contenido') return;   // enlace de saltar al contenido
    var m = /^#\/coche\/([a-z0-9-]+)$/.exec(location.hash);
    var coche = m && catalogo.find(function (c) { return c.id === m[1]; }) || null;
    if (!alCargar && coche === cocheActual) return;
    if (hayCambios() && !confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?')) {
      history.replaceState(null, '', rutaDe(cocheActual));
      return;
    }
    var antes = cocheActual;
    cocheActual = coche;
    editando = false;
    borrador = null;
    mensajeFicha.textContent = '';
    $('vistaInicio').hidden = !!coche;
    $('vistaCoche').hidden = !coche;
    pintarTitulo();
    window.scrollTo(0, 0);
    if (coche) {
      $('tituloCoche').textContent = coche.modelo;
      pintarFicha();
      Visor.abrir(coche);
      if (!alCargar) $('tituloCoche').focus({ preventScroll: true });
    } else {
      Visor.cerrar();
      var i = antes ? catalogo.indexOf(antes) : 0;
      pista.scrollTo({ left: posicion(i), behavior: 'auto' });
      marcar(i, false);
      if (!alCargar) $('tituloInicio').focus({ preventScroll: true });
    }
  }
  window.addEventListener('hashchange', function () { navegar(false); });

  /* ---------- cuenta ---------- */
  var dlgCuenta = $('dlgCuenta'), dlgPerfil = $('dlgPerfil');
  var creando = false, ocupado = false;

  function ponerModo(crearCuenta) {
    creando = crearCuenta;
    $('tituloCuenta').textContent = $('btnEnviarCuenta').textContent = creando ? 'Crear cuenta' : 'Iniciar sesión';
    $('textoCuenta').textContent = Datos.modo === 'demo'
      ? 'Es una demostración: la cuenta se borra al recargar la página. No escribas una contraseña que uses de verdad.'
      : creando ? 'Con tu cuenta podrás editar la ficha de tu coche.' : 'Entra para editar la ficha de tu coche.';
    $('ayudaClave').hidden = !creando;
    $('cClave').autocomplete = creando ? 'new-password' : 'current-password';
    $('textoCambio').textContent = creando ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?';
    $('btnCambio').textContent = creando ? 'Inicia sesión' : 'Crear cuenta';
    decir('');
  }
  function decir(texto, bien) {
    $('mensajeCuenta').textContent = texto;
    $('mensajeCuenta').classList.toggle('error', !!texto && !bien);
  }
  function abrirCuenta() {
    ponerModo(false);
    if (Datos.problema()) decir(Datos.problema());
    dlgCuenta.showModal();
    $('cCorreo').focus();
  }
  $('btnCambio').addEventListener('click', function () { ponerModo(!creando); $('cCorreo').focus(); });
  $('formCuenta').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (ocupado) return;
    var correo = $('cCorreo').value.trim().toLowerCase(), clave = $('cClave').value;
    if (!correo || !$('cCorreo').checkValidity()) { decir('Escribe un correo válido.'); $('cCorreo').focus(); return; }
    if (!clave) { decir('Escribe la contraseña.'); $('cClave').focus(); return; }
    if (creando && clave.length < 8) { decir('La contraseña tiene que tener al menos 8 caracteres.'); $('cClave').focus(); return; }
    if (Datos.problema()) { decir(Datos.problema()); return; }
    ocupado = true;
    $('btnEnviarCuenta').disabled = true;
    decir('Un momento…', true);
    try {
      var r = creando ? await Datos.registrar(correo, clave) : await Datos.entrar(correo, clave);
      if (r === 'confirmar') {
        ponerModo(false);
        $('cClave').value = '';
        decir('Te hemos enviado un correo. Abre su enlace para activar la cuenta y después inicia sesión.', true);
      } else {
        dlgCuenta.close();
      }
    } catch (err) {
      decir(err.message);
      $('cClave').select();
    } finally {
      ocupado = false;
      $('btnEnviarCuenta').disabled = false;
    }
  });
  dlgCuenta.addEventListener('close', function () { $('formCuenta').reset(); decir(''); });

  async function salir() {
    if (hayCambios() && !confirm('Hay cambios sin guardar. ¿Cerrar sesión sin guardarlos?')) return;
    editando = false;
    borrador = null;
    mensajeFicha.textContent = '';
    if (dlgPerfil.open) dlgPerfil.close();
    try { await Datos.salir(); } catch (e) { /* la sesión local ya se ha quitado */ }
    $('btnSesion').focus();
  }
  $('btnSesion').addEventListener('click', function () { if (Datos.sesion()) salir(); else abrirCuenta(); });
  $('btnSalir').addEventListener('click', salir);
  $('btnPerfil').addEventListener('click', function () {
    if (!Datos.sesion()) { abrirCuenta(); return; }
    $('cCodigo').value = '';
    $('mensajeCodigo').textContent = '';
    dlgPerfil.showModal();
  });
  document.querySelectorAll('[data-cerrar]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });

  function pintarPerfil() {
    var s = Datos.sesion();
    $('btnSesion').textContent = s ? 'Cerrar sesión' : 'Iniciar sesión';
    $('correoPerfil').textContent = s ? s.correo : '';
    if (!s && dlgPerfil.open) dlgPerfil.close();
    var lista = catalogo.filter(function (c) { return Datos.esMio(c.id); }).map(function (c) {
      var li = crear('li'), a = crear('a', 'enlace', nombreDe(c));
      a.href = rutaDe(c);
      a.addEventListener('click', function () { dlgPerfil.close(); });
      li.append(a);
      return li;
    });
    if (!lista.length) lista = [crear('li', 'es-ejemplo', 'Todavía no tienes ningún coche')];
    $('misCoches').replaceChildren.apply($('misCoches'), lista);
  }
  $('formCodigo').addEventListener('submit', async function (e) {
    e.preventDefault();
    var codigo = $('cCodigo').value.trim(), m = $('mensajeCodigo');
    m.classList.add('error');
    if (!codigo) { m.textContent = 'Escribe el código.'; $('cCodigo').focus(); return; }
    var boton = e.submitter;
    if (boton) boton.disabled = true;
    try {
      var id = await Datos.afiliar(codigo);
      m.classList.remove('error');
      m.textContent = nombreDe(catalogo.find(function (c) { return c.id === id; })) + ' ya es de tu cuenta.';
      $('cCodigo').value = '';
    } catch (err) {
      m.textContent = err.message;
    } finally {
      if (boton) boton.disabled = false;
    }
  });

  function pintarAviso() {
    var texto = Datos.modo === 'demo'
      ? 'Demostración: las cuentas y los cambios se borran al recargar. Códigos de prueba: DEMO-NEGRO y DEMO-BLANCO.'
      : Datos.problema() ? 'No se han podido cargar las fichas ni las cuentas. ' + Datos.problema() : '';
    $('aviso').textContent = texto;
    $('aviso').hidden = !texto;
  }

  Datos.alCambiar(function () {
    pintarNombres();
    pintarTitulo();
    pintarPerfil();
    pintarAviso();
    // No se repinta si se está escribiendo, salvo que se haya perdido el permiso
    if (cocheActual && (!editando || !Datos.esMio(cocheActual.id))) pintarFicha();
  });
  pintarNombres();
  pintarPerfil();
  pintarAviso();
  navegar(true);
  Datos.iniciar();
})();
