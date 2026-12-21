/* NEXO · Zonas almacén GLS — página del asistente.
   El directorio se guarda en el móvil: buscar no gasta datos. Solo se llama al servidor para
   entrar, comprobar si hay versión nueva del directorio y buscar en internet. */
(function () {
  'use strict';

  // URL /exec del Apps Script «NEXO · Asistente GLS» (se pone al desplegar).
  var URL_SERVIDOR = 'https://script.google.com/macros/s/AKfycbxMgAyzPB9l2bFEpmaqTIpO-EW9lKbRkH-Sd4yGmeTnLDrF4j6OCEE8o2B8YEuw8kQT/exec';

  var $ = function (id) { return document.getElementById(id); };
  var formEntrada = $('formEntrada'), principal = $('principal'), salir = $('salir');
  var q = $('q'), tarjeta = $('tarjeta'), micro = $('micro');
  var dir = leeJSON('za_dir') || { version: '', zonas: [], filas: [] };
  var zonasPorCodigo = {};
  var ultimoTexto = '';

  function leeJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function pase() {
    var p = localStorage.getItem('za_pase'), c = Number(localStorage.getItem('za_caduca') || 0);
    return p && c > Date.now() ? p : '';
  }
  function indexaZonas() {
    zonasPorCodigo = {};
    (dir.zonas || []).forEach(function (z) { zonasPorCodigo[z.codigo] = z; });
  }

  function llama(datos) {
    if (window.ZA_SIMULADOR) return window.ZA_SIMULADOR(datos);
    // text/plain = petición simple, sin preflight CORS (Apps Script no lo admite)
    return fetch(URL_SERVIDOR, { method: 'POST', body: JSON.stringify(datos), redirect: 'follow' })
      .then(function (r) { return r.json(); });
  }

  /* ---------- Entrada ---------- */
  function muestraEntrada(mensaje) {
    localStorage.removeItem('za_pase');
    localStorage.removeItem('za_caduca');
    principal.hidden = true; salir.hidden = true; formEntrada.hidden = false;
    $('avisoEntrada').textContent = mensaje || '';
    $('usuario').focus();
  }

  formEntrada.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var boton = $('entrar');
    boton.disabled = true; $('avisoEntrada').textContent = '';
    llama({ accion: 'login', usuario: $('usuario').value, clave: $('clave').value })
      .then(function (r) {
        if (r && r.ok) {
          localStorage.setItem('za_pase', r.pase);
          localStorage.setItem('za_caduca', String(r.caduca));
          $('clave').value = '';
          muestraPrincipal();
        } else if (r && r.error === 'bloqueado') {
          $('avisoEntrada').textContent = 'Demasiados intentos, prueba en una hora.';
        } else {
          $('avisoEntrada').textContent = 'Usuario o contraseña incorrectos.';
        }
      })
      .catch(function () { $('avisoEntrada').textContent = 'Sin conexión. Inténtalo otra vez.'; })
      .then(function () { boton.disabled = false; });
  });

  salir.addEventListener('click', function () { muestraEntrada(''); });

  /* ---------- Principal ---------- */
  function muestraPrincipal() {
    formEntrada.hidden = true; principal.hidden = false; salir.hidden = false;
    indexaZonas();
    q.focus();
    actualizaDirectorio();
  }

  // Siempre a la vista cuántas calles/empresas tiene el móvil: con la lista vacía no encuentra nada.
  function estadoLista(texto, mal) {
    var e = $('estadoLista');
    e.textContent = texto;
    e.className = mal ? 'lista mal' : 'lista';
  }
  function cuentaLista() { return (dir.filas || []).length; }

  function actualizaDirectorio() {
    estadoLista(cuentaLista() ? 'Lista: ' + cuentaLista() + ' calles y empresas · comprobando…' : 'Descargando la lista…', false);
    llama({ accion: 'directorio', pase: pase(), version: cuentaLista() ? dir.version : '' })
      .then(function (r) {
        if (r && r.ok && !r.igual && Array.isArray(r.filas)) {
          dir = { version: r.version, zonas: r.zonas, filas: r.filas };
          try { localStorage.setItem('za_dir', JSON.stringify(dir)); } catch (e) { /* sin espacio: se usa en memoria */ }
          indexaZonas();
          if (q.value.trim()) busca(q.value, false);
          estadoLista('Lista: ' + cuentaLista() + ' calles y empresas', false);
        } else if (r && r.ok) {
          estadoLista('Lista: ' + cuentaLista() + ' calles y empresas', !cuentaLista());
        } else if (r && r.error === 'pase') {
          muestraEntrada('La sesión ha caducado. Entra otra vez.');
        } else {
          estadoLista('No se pudo descargar la lista (' + ((r && (r.detalle || r.error)) || 'error') + '). Toca aquí para reintentar.', true);
        }
      })
      .catch(function (e) {
        estadoLista((cuentaLista() ? 'Sin conexión: uso la lista guardada (' + cuentaLista() + ').' : 'No se pudo descargar la lista.') + ' Toca aquí para reintentar.', !cuentaLista());
      });
  }
  $('estadoLista').addEventListener('click', actualizaDirectorio);

  var espera = null;
  q.addEventListener('input', function () {
    clearTimeout(espera);
    espera = setTimeout(function () { busca(q.value, false); }, 250);
  });
  q.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { clearTimeout(espera); busca(q.value, false); q.blur(); }
  });

  function busca(texto, hablar, cp) {
    ultimoTexto = texto;
    // Con 1-2 letras todavía no hay nada que buscar (ni en la lista ni en internet)
    if (ZonasMotor.normaliza(texto).replace(/ /g, '').length < 3) { vacia(); return; }
    var r = ZonasMotor.busca(texto, dir.filas, cp);
    pinta(r, texto);
    if (hablar) dice(r);
  }

  /* ---------- Tarjeta de respuesta ---------- */
  function el(tag, clase, texto) {
    var e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function vacia() {
    tarjeta.className = 'tarjeta vacia';
    tarjeta.style.background = '';
    tarjeta.textContent = 'Escribe o di el nombre de la empresa o la calle.';
  }
  function detalle(f) {
    var p = el('p', 'detalle', f.nombre);
    var extra = [f.cp, f.parroquia].filter(Boolean).join(' · ');
    if (extra) p.appendChild(el('small', '', extra));
    return p;
  }
  function nombreZona(codigo) { return (zonasPorCodigo[codigo] || {}).nombre || codigo; }

  function pinta(r, texto) {
    tarjeta.textContent = '';
    tarjeta.style.background = '';
    tarjeta.className = 'tarjeta';
    if (r.tipo === 'zona') {
      var z = zonasPorCodigo[r.fila.zona] || { nombre: r.fila.zona, bloque: '', color: '' };
      if (z.color) tarjeta.style.background = z.color;
      if (r.fila.estado === 'pendiente') { tarjeta.classList.add('pendiente'); tarjeta.appendChild(el('span', 'sello', 'Sin confirmar')); }
      if (z.bloque) tarjeta.appendChild(el('p', 'bloque', z.bloque));
      tarjeta.appendChild(el('p', 'zona', z.nombre));
      tarjeta.appendChild(detalle(r.fila));
    } else if (r.tipo === 'sinZona') {
      tarjeta.classList.add('sinzona');
      if (r.fila.estado === 'pendiente') { tarjeta.classList.add('pendiente'); tarjeta.appendChild(el('span', 'sello', 'Sin confirmar')); }
      tarjeta.appendChild(el('p', 'zona', 'Zona sin asignar'));
      tarjeta.appendChild(detalle(r.fila));
    } else if (r.tipo === 'elegirCP') {
      tarjeta.appendChild(el('p', 'detalle', '«' + r.fila.nombre + '» está en varios sitios. ¿Qué código postal?'));
      var ops = el('div', 'opciones');
      r.opciones.forEach(function (o) {
        var b = el('button');
        b.type = 'button';
        b.appendChild(el('b', '', o.cp));
        b.appendChild(document.createTextNode(o.parroquia + (o.zona ? ' → ' + nombreZona(o.zona) : '')));
        b.addEventListener('click', function () { busca(texto, true, o.cp); });
        ops.appendChild(b);
      });
      tarjeta.appendChild(ops);
    } else if (r.tipo === 'varios') {
      tarjeta.appendChild(el('p', 'detalle', '¿Cuál?'));
      var lista = el('div', 'opciones');
      r.nombres.forEach(function (n) {
        var b = el('button', '', n);
        b.type = 'button';
        b.addEventListener('click', function () { q.value = n; busca(n, true); });
        lista.appendChild(b);
      });
      tarjeta.appendChild(lista);
    } else {
      tarjeta.appendChild(el('p', 'detalle', 'No está en la lista.'));
      var bi = el('button', 'secundario', 'Buscar en internet');
      bi.type = 'button';
      bi.addEventListener('click', function () { buscaInternet(texto, bi); });
      tarjeta.appendChild(bi);
    }
  }

  function buscaInternet(texto, boton) {
    boton.disabled = true; boton.textContent = 'Buscando…';
    llama({ accion: 'buscar', pase: pase(), texto: texto })
      .then(function (r) {
        if (texto !== ultimoTexto) return;           // ya se está buscando otra cosa
        if (r && r.ok) {
          dir.filas.push(r.fila);
          localStorage.setItem('za_dir', JSON.stringify(dir));
          pinta(r.resultado, texto);
          dice(r.resultado);
        } else if (r && r.error === 'pase') {
          muestraEntrada('La sesión ha caducado. Entra otra vez.');
        } else if (r && r.error === 'limite') {
          noEncontrado('Se acabaron las búsquedas en internet por hoy. Apúntalo para Wanderson.');
        } else {
          noEncontrado();
        }
      })
      .catch(function () { noEncontrado('Sin conexión. Apúntalo para Wanderson.'); });
  }

  function noEncontrado(mensaje) {
    tarjeta.className = 'tarjeta sinzona';
    tarjeta.style.background = '';
    tarjeta.textContent = '';
    tarjeta.appendChild(el('p', 'detalle', mensaje || 'No lo encuentro. Apúntalo para Wanderson.'));
  }

  /* ---------- Voz (la del propio móvil) ---------- */
  function dice(r) {
    if (!('speechSynthesis' in window)) return;
    var frase = r.tipo === 'zona' ? nombreZona(r.fila.zona)
      : r.tipo === 'sinZona' ? 'Zona sin asignar'
      : r.tipo === 'elegirCP' ? '¿Qué código postal?'
      : r.tipo === 'varios' ? '¿Cuál?'
      : 'No está en la lista';
    var u = new SpeechSynthesisUtterance(frase);
    u.lang = 'es-ES';
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  var Reconocimiento = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Reconocimiento) {
    micro.hidden = false;
    var rec = null;
    micro.addEventListener('click', function () {
      if (rec) { rec.stop(); return; }
      rec = new Reconocimiento();
      rec.lang = 'es-ES';
      rec.interimResults = false;
      rec.maxAlternatives = 5;
      rec.onresult = function (ev) {
        // El micrófono da varias lecturas («Pepe y siete», «PPI 7»…): vale la primera que esté en la lista.
        var lecturas = [], res = ev.results[0];
        for (var i = 0; i < res.length; i++) lecturas.push(res[i].transcript);
        var t = lecturas[0];
        for (var j = 0; j < lecturas.length; j++) {
          if (ZonasMotor.busca(lecturas[j], dir.filas).tipo !== 'nada') { t = lecturas[j]; break; }
        }
        q.value = t;
        busca(t, true);
      };
      rec.onend = function () { rec = null; micro.classList.remove('escucha'); };
      rec.onerror = rec.onend;
      micro.classList.add('escucha');
      rec.start();
    });
  }

  /* ---------- Arranque ---------- */
  if (pase()) muestraPrincipal(); else muestraEntrada('');
})();
