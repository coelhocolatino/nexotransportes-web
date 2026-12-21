/* NEXO · Asistente zonas almacén GLS — motor de búsqueda.
   El mismo archivo funciona en la página (zonas-almacen.html), en Apps Script (Motor.js) y en node (tests). */
var ZonasMotor = (function () {
  var QUITAR = {
    // formas societarias
    sl: 1, sa: 1, slu: 1, sll: 1, scoop: 1, sau: 1,
    // tipos de vía
    rua: 1, calle: 1, c: 1, avda: 1, avenida: 1, av: 1, travesia: 1, trv: 1,
    camino: 1, estrada: 1, praza: 1, plaza: 1, lugar: 1
  };

  // El micrófono escribe los números con letras («Pepe y siete»): se pasan a cifras (castellano y gallego).
  var NUMEROS = { uno: 1, dos: 2, dous: 2, tres: 3, cuatro: 4, catro: 4, cinco: 5, seis: 6, siete: 7, sete: 7,
    ocho: 8, oito: 8, nueve: 9, nove: 9, diez: 10, dez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
    dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20 };

  function normaliza(texto) {
    var s = String(texto || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // tildes y ñ -> n
      .replace(/\bs\s*\.\s*(l|a)\s*\.?\s*(u\b)?/g, function (m, a, u) { return ' s' + a + (u ? 'u' : '') + ' '; }) // S.L. S.A. S.L.U.
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/[a-z]+/g, function (w) { return NUMEROS.hasOwnProperty(w) ? String(NUMEROS[w]) : w; })
      .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')   // «PPI7» = «PPI-7» = «ppi 7»
      .replace(/(^|\s)(?:rua|calle|c|r)\s+([a-z])(?=\s*$|\s+\d)/g, '$1calle$2');  // «Rúa A» no se queda vacía
    return s.split(' ').filter(function (p) { return p && !QUITAR[p]; }).join(' ');
  }

  function distancia(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length, prev = [], cur, i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  function tolerancia(len) { return len >= 9 ? 2 : (len >= 5 ? 1 : 0); }

  // Artículos y preposiciones: «O Casal» y «Casal», o «Rúa da Ribeira» y «A Ribeira», son el mismo nombre
  var ARTICULOS = { a: 1, o: 1, os: 1, as: 1, da: 1, do: 1, de: 1, dos: 1, das: 1, la: 1, el: 1, las: 1, los: 1, del: 1 };
  function clave(texto) {
    return normaliza(texto).split(' ').filter(function (p) { return p && !ARTICULOS[p]; }).join(' ');
  }

  function claves(fila) {
    var lista = [clave(fila.nombre)];
    String(fila.alias || '').split('|').forEach(function (a) { var k = clave(a); if (k) lista.push(k); });
    return lista;
  }

  // 1 exacto nombre, 2 alias exacto, 3 todas las palabras contenidas, 4 tolerante; 0 = no coincide
  function nivel(q, fila) {
    var ks = claves(fila), i;
    if (ks[0] === q) return 1;
    for (i = 1; i < ks.length; i++) if (ks[i] === q) return 2;
    var qp = q.split(' ');
    // Los números (portal, km…) son opcionales: «rua coruña 18» encuentra «Rúa Coruña»
    var qpLetras = qp.filter(function (p) { return !/^\d+$/.test(p); });
    for (i = 0; i < ks.length && qpLetras.length; i++) {
      var k = ks[i], kp = k.split(' ');
      var casa = function (p) { return kp.indexOf(p) >= 0 || (p.length >= 4 && k.indexOf(p) >= 0); };
      if (qpLetras.every(casa) && qp.every(function (p) { return !/^\d+$/.test(p) || casa(p) || !/\d/.test(k); })) return 3;
    }
    for (i = 0; i < ks.length; i++) {
      if (distancia(q, ks[i]) <= tolerancia(q.length)) return 4;
      var kp2 = ks[i].split(' ');
      var todas = qp.every(function (p) {
        return kp2.some(function (w) { var t = tolerancia(Math.min(p.length, w.length)); return t > 0 && distancia(p, w) <= t; });
      });
      if (todas) return 4;
    }
    return 0;
  }

  function busca(texto, filas, cp) {
    var q = clave(texto);
    if (q.replace(/ /g, '').length < 3) return { tipo: 'nada' };   // «o», «de», «rua a»… no dicen nada
    var mejor = 99, cand = [];
    (filas || []).forEach(function (f) {
      var nv = nivel(q, f);
      if (!nv) return;
      if (nv < mejor) { mejor = nv; cand = [f]; } else if (nv === mejor) cand.push(f);
    });
    if (!cand.length) return { tipo: 'nada' };
    // Agrupa por nombre sin artículos. Si coinciden nombres distintos, no se elige: se pregunta «¿Cuál?»
    var nombres = {};
    cand.forEach(function (f) { var k = clave(f.nombre); (nombres[k] = nombres[k] || []).push(f); });
    var lista = Object.keys(nombres).sort(function (a, b) { return a.length - b.length || (a < b ? -1 : 1); });
    if (lista.length > 1) {
      return { tipo: 'varios', nombres: lista.slice(0, 6).map(function (k) { return nombres[k][0].nombre; }) };
    }
    var grupo = nombres[lista[0]];
    if (cp) {
      var conCp = grupo.filter(function (f) { return String(f.cp) === String(cp); });
      if (conCp.length) grupo = conCp;
    }
    var cps = {};
    grupo.forEach(function (f) { cps[f.cp] = 1; });
    if (Object.keys(cps).length > 1) {
      return {
        tipo: 'elegirCP',
        fila: grupo[0],
        opciones: grupo.map(function (f) { return { cp: f.cp, parroquia: f.parroquia, zona: f.zona }; })
      };
    }
    var fila = grupo[0];
    return { tipo: fila.zona ? 'zona' : 'sinZona', fila: fila };
  }

  return { normaliza: normaliza, busca: busca, distancia: distancia };
})();
if (typeof module !== 'undefined') module.exports = ZonasMotor;
