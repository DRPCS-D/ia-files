/**
 * IA Files - Backend de datos (Google Apps Script sobre Google Sheets)
 *
 * Guarda usuarios, permisos por herramienta, límites de uso y el historial de uso.
 * La IA NO corre aquí: corre en las funciones de Vercel (carpeta /api), que llaman a
 * este script con un secreto de servidor (API_SECRET) para reservar y cerrar usos.
 *
 * Despliegue:
 *   Extensiones > Apps Script > pegar este archivo (y appsscript.json)
 *   > Implementar > Aplicación web
 *   > Ejecutar como: Yo | Quién tiene acceso: Cualquier usuario
 *
 * Primera vez: ejecuta la función `instalar` (botón Ejecutar en el editor, o menú
 * "IA Files" de la hoja tras recargarla). Crea las pestañas, los secretos
 * SESSION_SECRET y API_SECRET (Propiedades del script) y un admin inicial. La
 * contraseña del admin y los secretos se muestran en el registro de ejecución:
 * copia SESSION_SECRET y API_SECRET a las variables de entorno de Vercel.
 * Es seguro volver a ejecutarla. ¿Perdiste la contraseña del admin? Ejecuta
 * `resetearPasswordAdmin`.
 *
 * Pestañas (fila 1 = encabezados exactos):
 *   "Usuarios":  usuario | salt | hash | rol | activo | herramientas | limiteUsosMes | nombre
 *   "Historial": id | fecha | usuario | herramienta | archivo | paginas | llamadasIA |
 *                tokensEntrada | tokensSalida | costoEstimado | estado | detalle
 *
 * Contraseñas: nunca se guardan en claro; `hash` = SHA-256(salt + contraseña) en base64.
 * Sesión: `login` devuelve un token firmado con HMAC-SHA256 (SESSION_SECRET), válido 12 h.
 *         Vercel verifica el mismo token con el mismo secreto.
 *
 * Roles:
 *   admin    todo: todas las herramientas, sin límite, gestiona usuarios y ve todo el historial.
 *   usuario  solo las herramientas marcadas en "herramientas" y hasta "limiteUsosMes" usos por mes
 *            (vacío = sin límite).
 */

var SHEET_USUARIOS = 'Usuarios';
var SHEET_HISTORIAL = 'Historial';

var COL_USR = { usuario: 0, salt: 1, hash: 2, rol: 3, activo: 4, herramientas: 5, limiteUsosMes: 6, nombre: 7 };
var COL_HIS = { id: 0, fecha: 1, usuario: 2, herramienta: 3, archivo: 4, paginas: 5, llamadasIA: 6,
                tokensEntrada: 7, tokensSalida: 8, costoEstimado: 9, estado: 10, detalle: 11 };

var ROLES = ['admin', 'usuario'];
var ESTADOS_USO = ['en_proceso', 'ok', 'error'];
/** Debe coincidir con src/herramientas/ids.ts y api/_lib/herramientas.ts. */
var HERRAMIENTAS = ['pdf-excel', 'pdf-precios'];

/** Duración de la sesión. */
var SESION_SEG = 12 * 3600;
/** Páginas máximas por archivo (controla el costo de un solo uso). */
var MAX_PAGINAS_USO = 200;
/** Máximo de filas de historial que devuelve listHistorial. */
var MAX_HISTORIAL = 3000;
/** Intentos de login fallidos antes de bloquear el usuario unos minutos. */
var MAX_INTENTOS = 8;
var BLOQUEO_SEG = 600;

var ENCABEZADOS = {
  Usuarios: ['usuario', 'salt', 'hash', 'rol', 'activo', 'herramientas', 'limiteUsosMes', 'nombre'],
  Historial: ['id', 'fecha', 'usuario', 'herramienta', 'archivo', 'paginas', 'llamadasIA',
              'tokensEntrada', 'tokensSalida', 'costoEstimado', 'estado', 'detalle']
};

function doGet() {
  return jsonOut_({ ok: true, service: 'ia-files' });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonOut_({ ok: false, error: 'Solicitud inválida' });
  }

  try {
    switch (body.action) {
      case 'login':             return handleLogin_(body);
      case 'getRevisions':      return handleGetRevisions_(body);
      case 'miConsumo':         return handleMiConsumo_(body);
      case 'cambiarMiPassword': return handleCambiarMiPassword_(body);
      case 'listUsuarios':      return handleListUsuarios_(body);
      case 'createUsuario':     return handleCreateUsuario_(body);
      case 'updateUsuario':     return handleUpdateUsuario_(body);
      case 'deleteUsuario':     return handleDeleteUsuario_(body);
      case 'listHistorial':     return handleListHistorial_(body);
      // Solo servidor (Vercel), con API_SECRET:
      case 'iniciarUso':        return handleIniciarUso_(body);
      case 'consumirLlamada':   return handleConsumirLlamada_(body);
      case 'sumarTokens':       return handleSumarTokens_(body);
      case 'finalizarUso':      return handleFinalizarUso_(body);
      default:                  return jsonOut_({ ok: false, error: 'Acción desconocida' });
    }
  } catch (err) {
    // "codigo" deja que el frontend distinga una sesión caída (SESION) o un límite (LIMITE) de otro error.
    return jsonOut_({
      ok: false,
      error: err.message || ('Error del servidor: ' + err),
      codigo: err.codigo || ''
    });
  }
}

function errorCodigo_(mensaje, codigo) {
  var e = new Error(mensaje);
  e.codigo = codigo;
  return e;
}

// ---------- Secretos ----------

function secreto_(nombre) {
  var valor = PropertiesService.getScriptProperties().getProperty(nombre);
  if (!valor) throw new Error('El backend no está configurado: falta ' + nombre + '. Ejecuta "instalar".');
  return valor;
}

function secretoAleatorio_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

// ---------- Contraseñas ----------

function hashPassword_(salt, password) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + password, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

function nuevoSalt_() {
  return Utilities.getUuid().replace(/-/g, '');
}

function passwordValida_(password) {
  if (String(password || '').length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
}

// ---------- Token de sesión (HMAC-SHA256, compatible con api/_lib/token.ts) ----------

function b64url_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function desdeB64url_(texto) {
  var s = String(texto);
  while (s.length % 4) s += '=';
  return Utilities.newBlob(Utilities.base64DecodeWebSafe(s, Utilities.Charset.UTF_8)).getDataAsString('UTF-8');
}

function hmac_(texto) {
  return Utilities.computeHmacSha256Signature(texto, secreto_('SESSION_SECRET'), Utilities.Charset.UTF_8);
}

function firmar_(datos) {
  var cuerpo = Utilities.base64EncodeWebSafe(JSON.stringify(datos), Utilities.Charset.UTF_8).replace(/=+$/, '');
  var firma = b64url_(hmac_(cuerpo));
  return cuerpo + '.' + firma;
}

/** Devuelve el payload si la firma es válida y no venció; si no, null. */
function verificarToken_(token) {
  var partes = String(token || '').split('.');
  if (partes.length !== 2) return null;
  var esperada = b64url_(hmac_(partes[0]));
  if (!igualesSeguro_(esperada, partes[1])) return null;
  try {
    var datos = JSON.parse(desdeB64url_(partes[0]));
    if (!datos || datos.t !== 'sesion' || !datos.u || !(datos.exp > Date.now() / 1000)) return null;
    return datos;
  } catch (e) {
    return null;
  }
}

function igualesSeguro_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var dif = 0;
  for (var i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

// ---------- Autenticación ----------

function handleLogin_(body) {
  var nombre = String(body.usuario || '').trim().toUpperCase();
  var password = String(body.password || '');
  if (!nombre || !password) throw new Error('Usuario o contraseña incorrectos');

  var cache = CacheService.getScriptCache();
  var claveIntentos = 'intentos_' + nombre;
  var intentos = Number(cache.get(claveIntentos)) || 0;
  if (intentos >= MAX_INTENTOS) throw new Error('Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.');

  var encontrada = usuarioPorNombre_(getSheet_(SHEET_USUARIOS), nombre);
  var ok = encontrada &&
    esActivo_(encontrada.valores[COL_USR.activo]) &&
    String(encontrada.valores[COL_USR.hash]) !== '' &&
    igualesSeguro_(hashPassword_(String(encontrada.valores[COL_USR.salt]), password), String(encontrada.valores[COL_USR.hash]));

  if (!ok) {
    cache.put(claveIntentos, String(intentos + 1), BLOQUEO_SEG);
    throw new Error('Usuario o contraseña incorrectos');
  }
  cache.remove(claveIntentos);

  var user = filaAUsuario_(encontrada.valores);
  var exp = Math.floor(Date.now() / 1000) + SESION_SEG;
  var token = firmar_({ t: 'sesion', u: user.usuario, r: user.rol, h: user.herramientas, exp: exp });
  return jsonOut_({
    ok: true,
    token: token,
    exp: exp,
    usuario: user.usuario,
    nombre: user.nombre,
    rol: user.rol,
    herramientas: user.herramientas,
    consumo: consumoMes_(user)
  });
}

/**
 * Valida el token y vuelve a leer el usuario (cacheado 5 min) para que desactivar a alguien o
 * cambiarle permisos tenga efecto sin esperar a que venza su token.
 */
function requireAuth_(body) {
  var datos = verificarToken_(body.token);
  var user = datos ? usuarioVigente_(datos.u) : null;
  if (!user) throw errorCodigo_('Sesión no válida. Vuelve a iniciar sesión.', 'SESION');
  return user;
}

function requireAdmin_(body) {
  var user = requireAuth_(body);
  if (user.rol !== 'admin') throw new Error('No autorizado para esta acción.');
  return user;
}

/** Acciones que solo llama el servidor de Vercel. */
function requireServidor_(body) {
  if (!igualesSeguro_(String(body.apiSecret || ''), secreto_('API_SECRET'))) {
    throw new Error('No autorizado.');
  }
}

var CACHE_USR_SEG = 300;

/** Usuario activo por nombre (con caché que se invalida al cambiar usuarios), o null. */
function usuarioVigente_(nombre) {
  var clave = 'usr_' + String(nombre).toUpperCase();
  var cache = null, version = '';
  try {
    cache = CacheService.getScriptCache();
    var guardado = cache.getAll([clave, 'usr_version']);
    version = guardado['usr_version'] || '';
    if (!version) {
      version = Utilities.getUuid();
      cache.put('usr_version', version, 21600);
    } else if (guardado[clave]) {
      var c = JSON.parse(guardado[clave]);
      if (c.v === version) return c.u;
    }
  } catch (e) {
    cache = null;
  }
  var encontrada = usuarioPorNombre_(getSheet_(SHEET_USUARIOS), nombre);
  var user = encontrada && esActivo_(encontrada.valores[COL_USR.activo]) ? filaAUsuario_(encontrada.valores) : null;
  if (cache && user) { try { cache.put(clave, JSON.stringify({ v: version, u: user }), CACHE_USR_SEG); } catch (e) {} }
  return user;
}

function invalidarUsuarios_() {
  try { CacheService.getScriptCache().put('usr_version', Utilities.getUuid(), 21600); } catch (e) {}
}

function filaAUsuario_(row) {
  var rol = normalizarRol_(row[COL_USR.rol]);
  return {
    usuario: String(row[COL_USR.usuario]).trim(),
    nombre: String(row[COL_USR.nombre] || '').trim(),
    rol: rol,
    activo: esActivo_(row[COL_USR.activo]),
    herramientas: rol === 'admin' ? HERRAMIENTAS.slice() : parseLista_(row[COL_USR.herramientas]).filter(esHerramienta_),
    limiteUsosMes: rol === 'admin' ? null : limite_(row[COL_USR.limiteUsosMes])
  };
}

function esHerramienta_(id) {
  return HERRAMIENTAS.indexOf(id) !== -1;
}

/** '' → null (sin límite); número entero ≥ 0. */
function limite_(valor) {
  if (valor === '' || valor === null || valor === undefined) return null;
  var n = Math.floor(Number(valor));
  return isFinite(n) && n >= 0 ? n : null;
}

// ---------- Revisiones (caché del frontend) ----------

var REVISIONES_PENDIENTES_ = [];
var PROPS_RECIENTES_ = null;

function bumpRevision_(key) {
  if (REVISIONES_PENDIENTES_.indexOf(key) === -1) REVISIONES_PENDIENTES_.push(key);
}

function aplicarRevisiones_() {
  var claves = REVISIONES_PENDIENTES_;
  REVISIONES_PENDIENTES_ = [];
  if (!claves.length) return;
  var props = PropertiesService.getScriptProperties();
  var todas = props.getProperties();
  var nuevas = {};
  claves.forEach(function (k) { nuevas['rev_' + k] = String((Number(todas['rev_' + k]) || 0) + 1); });
  props.setProperties(nuevas);
  Object.keys(nuevas).forEach(function (k) { todas[k] = nuevas[k]; });
  PROPS_RECIENTES_ = todas;
  if (claves.indexOf('usuarios') !== -1) invalidarUsuarios_();
}

function liberar_(lock) {
  try {
    aplicarRevisiones_();
  } finally {
    lock.releaseLock();
  }
}

function handleGetRevisions_(body) {
  requireAuth_(body);
  return jsonOut_({ ok: true, revisiones: revisionesActuales_() });
}

function revisionesActuales_() {
  var props = PROPS_RECIENTES_ || PropertiesService.getScriptProperties().getProperties();
  var revisiones = {};
  ['usuarios', 'historial'].forEach(function (k) {
    revisiones[k] = Number(props['rev_' + k]) || 0;
  });
  return revisiones;
}

/** Ejecuta `fn` con el lock del script tomado y los contadores subidos al final. */
function conLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var resultado = fn();
    SpreadsheetApp.flush();
    return resultado;
  } finally {
    liberar_(lock);
  }
}

// ---------- Consumo y límites ----------

function mesActual_() {
  return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
}

/** Usos del mes en curso que cuentan para el límite (en proceso u ok; los de error no cuentan). */
function usosDelMes_(nombreUsuario) {
  var mes = mesActual_();
  var buscado = String(nombreUsuario).toUpperCase();
  var rows = getSheet_(SHEET_HISTORIAL).getDataRange().getValues();
  var total = 0;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][COL_HIS.usuario]).toUpperCase() !== buscado) continue;
    if (normalizarFecha_(rows[i][COL_HIS.fecha]).slice(0, 7) !== mes) continue;
    if (String(rows[i][COL_HIS.estado]) === 'error') continue;
    total++;
  }
  return total;
}

function consumoMes_(user) {
  return { mes: mesActual_(), usados: usosDelMes_(user.usuario), limite: user.limiteUsosMes };
}

function handleMiConsumo_(body) {
  var user = requireAuth_(body);
  return jsonOut_({ ok: true, consumo: consumoMes_(user), herramientas: user.herramientas, rol: user.rol });
}

/**
 * Reserva un uso: comprueba usuario activo, permiso a la herramienta y límite mensual, y agrega
 * la fila "en_proceso". Llamado por /api/iniciar-uso.
 */
function handleIniciarUso_(body) {
  requireServidor_(body);
  var user = usuarioVigente_(body.usuario);
  if (!user) throw errorCodigo_('Sesión no válida. Vuelve a iniciar sesión.', 'SESION');
  var herramienta = String(body.herramienta || '');
  if (!esHerramienta_(herramienta)) throw new Error('Herramienta desconocida.');
  if (user.herramientas.indexOf(herramienta) === -1) throw errorCodigo_('No tienes acceso a esta herramienta.', 'PERMISO');

  var paginas = Math.floor(Number(body.paginas) || 0);
  if (paginas < 1) throw new Error('El archivo no tiene páginas.');
  if (paginas > MAX_PAGINAS_USO) throw new Error('El archivo supera el máximo de ' + MAX_PAGINAS_USO + ' páginas por uso.');
  var archivo = String(body.archivo || '').slice(0, 200);

  return conLock_(function () {
    var usados = usosDelMes_(user.usuario);
    if (user.limiteUsosMes !== null && usados >= user.limiteUsosMes) {
      throw errorCodigo_('Alcanzaste tu límite de ' + user.limiteUsosMes + ' usos este mes.', 'LIMITE');
    }
    var id = nuevoId_();
    var sheet = getSheet_(SHEET_HISTORIAL);
    sheet.appendRow([id, ahoraLocal_(), user.usuario, herramienta, archivo, paginas, 0, 0, 0, 0, 'en_proceso', '']);
    bumpRevision_('historial');
    return jsonOut_({
      ok: true,
      usoId: id,
      usuario: user.usuario,
      consumo: { mes: mesActual_(), usados: usados + 1, limite: user.limiteUsosMes }
    });
  });
}

/** Máximo de llamadas a la IA dentro de un uso (frena que un uso se estire sin fin). */
function maxLlamadas_(herramienta, paginas) {
  return herramienta === 'pdf-excel' ? paginas * 2 + 2 : 3;
}

function filaUso_(sheet, usoId, usuario) {
  var encontrada = filaPorId_(sheet, COL_HIS.id, usoId);
  if (!encontrada || String(encontrada.valores[COL_HIS.usuario]).toUpperCase() !== String(usuario).toUpperCase()) {
    throw new Error('El uso no existe.');
  }
  return encontrada;
}

/** Cuenta una llamada a la IA antes de hacerla. Rechaza si el uso ya está cerrado o se pasó del máximo. */
function handleConsumirLlamada_(body) {
  requireServidor_(body);
  return conLock_(function () {
    var sheet = getSheet_(SHEET_HISTORIAL);
    var f = filaUso_(sheet, body.usoId, body.usuario);
    if (String(f.valores[COL_HIS.estado]) !== 'en_proceso') throw errorCodigo_('Este uso ya terminó. Inicia uno nuevo.', 'USO');
    var llamadas = (Number(f.valores[COL_HIS.llamadasIA]) || 0) + 1;
    var max = maxLlamadas_(String(f.valores[COL_HIS.herramienta]), Number(f.valores[COL_HIS.paginas]) || 1);
    if (llamadas > max) throw errorCodigo_('Se alcanzó el máximo de llamadas a la IA para este archivo.', 'USO');
    sheet.getRange(f.indice, COL_HIS.llamadasIA + 1).setValue(llamadas);
    return jsonOut_({ ok: true, llamadas: llamadas });
  });
}

function handleSumarTokens_(body) {
  requireServidor_(body);
  var entrada = Math.max(0, Math.floor(Number(body.tokensEntrada) || 0));
  var salida = Math.max(0, Math.floor(Number(body.tokensSalida) || 0));
  var costo = Math.max(0, Number(body.costo) || 0);
  return conLock_(function () {
    var sheet = getSheet_(SHEET_HISTORIAL);
    var f = filaUso_(sheet, body.usoId, body.usuario);
    var v = f.valores;
    sheet.getRange(f.indice, COL_HIS.tokensEntrada + 1, 1, 3).setValues([[
      (Number(v[COL_HIS.tokensEntrada]) || 0) + entrada,
      (Number(v[COL_HIS.tokensSalida]) || 0) + salida,
      Math.round(((Number(v[COL_HIS.costoEstimado]) || 0) + costo) * 1e6) / 1e6
    ]]);
    bumpRevision_('historial');
    return jsonOut_({ ok: true });
  });
}

function handleFinalizarUso_(body) {
  requireServidor_(body);
  var estado = body.estado === 'ok' ? 'ok' : 'error';
  var detalle = String(body.detalle || '').slice(0, 500);
  return conLock_(function () {
    var sheet = getSheet_(SHEET_HISTORIAL);
    var f = filaUso_(sheet, body.usoId, body.usuario);
    // Solo se cierra una vez: así un "ok" no se puede convertir luego en "error" para recuperar el uso.
    if (String(f.valores[COL_HIS.estado]) === 'en_proceso') {
      sheet.getRange(f.indice, COL_HIS.estado + 1, 1, 2).setValues([[estado, detalle]]);
      bumpRevision_('historial');
    }
    return jsonOut_({ ok: true });
  });
}

// ---------- Historial ----------

function handleListHistorial_(body) {
  var user = requireAuth_(body);
  var todos = user.rol === 'admin';
  var buscado = user.usuario.toUpperCase();
  var rows = getSheet_(SHEET_HISTORIAL).getDataRange().getValues();
  var lista = [];
  for (var i = rows.length - 1; i >= 1 && lista.length < MAX_HISTORIAL; i--) {
    var r = rows[i];
    if (!String(r[COL_HIS.id]).trim()) continue;
    if (!todos && String(r[COL_HIS.usuario]).toUpperCase() !== buscado) continue;
    lista.push({
      id: String(r[COL_HIS.id]),
      fecha: normalizarFecha_(r[COL_HIS.fecha]),
      usuario: String(r[COL_HIS.usuario]),
      herramienta: String(r[COL_HIS.herramienta]),
      archivo: String(r[COL_HIS.archivo]),
      paginas: Number(r[COL_HIS.paginas]) || 0,
      llamadasIA: Number(r[COL_HIS.llamadasIA]) || 0,
      tokensEntrada: Number(r[COL_HIS.tokensEntrada]) || 0,
      tokensSalida: Number(r[COL_HIS.tokensSalida]) || 0,
      costoEstimado: Number(r[COL_HIS.costoEstimado]) || 0,
      estado: ESTADOS_USO.indexOf(String(r[COL_HIS.estado])) === -1 ? 'error' : String(r[COL_HIS.estado]),
      detalle: String(r[COL_HIS.detalle] || '')
    });
  }
  return jsonOut_({ ok: true, historial: lista });
}

// ---------- Usuarios ----------

function handleListUsuarios_(body) {
  requireAdmin_(body);
  var rows = getSheet_(SHEET_USUARIOS).getDataRange().getValues();
  var mes = mesActual_();
  // Usos del mes por usuario, en una sola lectura del historial.
  var usos = {};
  var hist = getSheet_(SHEET_HISTORIAL).getDataRange().getValues();
  for (var j = 1; j < hist.length; j++) {
    if (String(hist[j][COL_HIS.estado]) === 'error') continue;
    if (normalizarFecha_(hist[j][COL_HIS.fecha]).slice(0, 7) !== mes) continue;
    var k = String(hist[j][COL_HIS.usuario]).toUpperCase();
    usos[k] = (usos[k] || 0) + 1;
  }
  var usuarios = [];
  for (var i = 1; i < rows.length; i++) {
    if (!String(rows[i][COL_USR.usuario]).trim()) continue;
    var u = filaAUsuario_(rows[i]);
    u.usosMes = usos[u.usuario.toUpperCase()] || 0;
    usuarios.push(u);
  }
  return jsonOut_({ ok: true, usuarios: usuarios });
}

function leerHerramientas_(valor) {
  var lista = Array.isArray(valor) ? valor.map(function (s) { return String(s).trim(); }) : parseLista_(valor);
  return lista.filter(esHerramienta_);
}

function handleCreateUsuario_(body) {
  requireAdmin_(body);
  var nombre = String(body.nuevoUsuario || '').trim().toUpperCase();
  var password = String(body.nuevaPassword || '');
  var rol = normalizarRol_(body.rol);
  var activo = body.activo !== false;
  var nombreCompleto = String(body.nombre || '').trim().slice(0, 80);
  var herramientas = rol === 'admin' ? [] : leerHerramientas_(body.herramientas);
  var limite = rol === 'admin' ? null : limite_(body.limiteUsosMes);

  if (!nombre) throw new Error('El nombre de usuario es obligatorio.');
  passwordValida_(password);

  conLock_(function () {
    var sheet = getSheet_(SHEET_USUARIOS);
    if (usuarioPorNombre_(sheet, nombre)) throw new Error('Ya existe un usuario con ese nombre.');
    var salt = nuevoSalt_();
    sheet.appendRow([nombre, salt, hashPassword_(salt, password), rol, activo, herramientas.join(','),
                     limite === null ? '' : limite, nombreCompleto]);
    bumpRevision_('usuarios');
  });
  return jsonOut_({ ok: true });
}

function handleUpdateUsuario_(body) {
  requireAdmin_(body);
  var nombre = String(body.targetUsuario || '').trim();
  if (!nombre) throw new Error('Falta el usuario a editar.');
  var rol = normalizarRol_(body.rol);
  var activo = body.activo !== false;
  var nombreCompleto = String(body.nombre || '').trim().slice(0, 80);
  var nuevaPassword = String(body.nuevaPassword || '');
  var nuevoNombre = String(body.nuevoUsuario || '').trim().toUpperCase();
  var herramientas = rol === 'admin' ? [] : leerHerramientas_(body.herramientas);
  var limite = rol === 'admin' ? null : limite_(body.limiteUsosMes);
  if (nuevaPassword) passwordValida_(nuevaPassword);

  var seRenombra = !!nuevoNombre && nuevoNombre !== nombre.toUpperCase();

  conLock_(function () {
    var sheet = getSheet_(SHEET_USUARIOS);
    var encontrada = usuarioPorNombre_(sheet, nombre);
    if (!encontrada) throw new Error('El usuario ya no existe.');

    var eraAdminActivo = normalizarRol_(encontrada.valores[COL_USR.rol]) === 'admin' && esActivo_(encontrada.valores[COL_USR.activo]);
    if (eraAdminActivo && !(rol === 'admin' && activo) && contarAdminsActivos_(sheet) <= 1) {
      throw new Error('No puedes quitar el último Admin activo.');
    }
    if (seRenombra && usuarioPorNombre_(sheet, nuevoNombre)) throw new Error('Ya existe un usuario con ese nombre.');

    var fila = encontrada.valores.slice();
    while (fila.length < ENCABEZADOS.Usuarios.length) fila.push('');
    if (seRenombra) fila[COL_USR.usuario] = nuevoNombre;
    fila[COL_USR.rol] = rol;
    fila[COL_USR.activo] = activo;
    fila[COL_USR.herramientas] = herramientas.join(',');
    fila[COL_USR.limiteUsosMes] = limite === null ? '' : limite;
    fila[COL_USR.nombre] = nombreCompleto;
    if (nuevaPassword) {
      fila[COL_USR.salt] = nuevoSalt_();
      fila[COL_USR.hash] = hashPassword_(fila[COL_USR.salt], nuevaPassword);
    }
    sheet.getRange(encontrada.indice, 1, 1, fila.length).setValues([fila]);
    bumpRevision_('usuarios');
  });
  return jsonOut_({ ok: true, usuario: seRenombra ? nuevoNombre : nombre.toUpperCase() });
}

function handleDeleteUsuario_(body) {
  var actual = requireAdmin_(body);
  var nombre = String(body.targetUsuario || '').trim();
  if (!nombre) throw new Error('Falta el usuario a borrar.');
  if (nombre.toUpperCase() === actual.usuario.toUpperCase()) throw new Error('No puedes borrarte a ti mismo.');

  conLock_(function () {
    var sheet = getSheet_(SHEET_USUARIOS);
    var encontrada = usuarioPorNombre_(sheet, nombre);
    if (!encontrada) throw new Error('El usuario ya no existe.');
    var esAdminActivo = normalizarRol_(encontrada.valores[COL_USR.rol]) === 'admin' && esActivo_(encontrada.valores[COL_USR.activo]);
    if (esAdminActivo && contarAdminsActivos_(sheet) <= 1) throw new Error('No puedes borrar el último Admin activo.');
    borrarFila_(sheet, encontrada.indice);
    bumpRevision_('usuarios');
  });
  return jsonOut_({ ok: true });
}

/** Cualquier usuario autenticado cambia su propia contraseña (pide la actual). */
function handleCambiarMiPassword_(body) {
  var user = requireAuth_(body);
  var actual = String(body.passwordActual || '');
  var nueva = String(body.nuevaPassword || '');
  passwordValida_(nueva);
  conLock_(function () {
    var sheet = getSheet_(SHEET_USUARIOS);
    var encontrada = usuarioPorNombre_(sheet, user.usuario);
    if (!encontrada) throw new Error('El usuario ya no existe.');
    var v = encontrada.valores;
    if (!igualesSeguro_(hashPassword_(String(v[COL_USR.salt]), actual), String(v[COL_USR.hash]))) {
      throw new Error('La contraseña actual no es correcta.');
    }
    var salt = nuevoSalt_();
    sheet.getRange(encontrada.indice, COL_USR.salt + 1, 1, 2).setValues([[salt, hashPassword_(salt, nueva)]]);
  });
  return jsonOut_({ ok: true });
}

// ---------- Instalación ----------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('IA Files')
    .addItem('Instalar / reparar hoja', 'instalar')
    .addItem('Resetear contraseña de ADMIN', 'resetearPasswordAdmin')
    .addToUi();
}

/**
 * Crea las pestañas y encabezados que falten, los secretos y un admin inicial. Idempotente.
 */
function instalar() {
  var ss = getSpreadsheet_(true);
  var creadas = [];

  Object.keys(ENCABEZADOS).forEach(function (nombre) {
    var sheet = ss.getSheetByName(nombre);
    if (!sheet) {
      var primera = ss.getSheets()[0];
      var vacia = ss.getSheets().length === 1 && primera.getLastRow() === 0 && primera.getName() !== nombre;
      sheet = vacia ? primera.setName(nombre) : ss.insertSheet(nombre);
      creadas.push(nombre);
    }
    var cols = ENCABEZADOS[nombre];
    sheet.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8eaf6');
    sheet.setFrozenRows(1);
  });

  aplicarValidaciones_(ss);
  // La fecha del historial se guarda como texto: si no, Sheets la convierte en fecha.
  var his = ss.getSheetByName(SHEET_HISTORIAL);
  his.getRange(1, COL_HIS.fecha + 1, his.getMaxRows(), 1).setNumberFormat('@');

  var mensaje = creadas.length ? 'Pestañas creadas: ' + creadas.join(', ') + '. ' : 'Las pestañas ya existían. ';

  var props = PropertiesService.getScriptProperties();
  ['SESSION_SECRET', 'API_SECRET'].forEach(function (nombre) {
    if (!props.getProperty(nombre)) {
      props.setProperty(nombre, secretoAleatorio_());
      mensaje += nombre + ' generado. ';
    }
  });
  mensaje += 'Copia a Vercel -> SESSION_SECRET=' + props.getProperty('SESSION_SECRET') +
             ' | API_SECRET=' + props.getProperty('API_SECRET') + ' . ';

  var usuarios = ss.getSheetByName(SHEET_USUARIOS);
  if (contarAdminsActivos_(usuarios) === 0) {
    var password = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    var salt = nuevoSalt_();
    usuarios.appendRow(['ADMIN', salt, hashPassword_(salt, password), 'admin', true, '', '', 'Administrador']);
    mensaje += 'Admin inicial: usuario ADMIN, contraseña ' + password + ' (cámbiala al entrar; no se guarda en la hoja). ';
  }

  mensaje += 'Hoja: ' + ss.getUrl();
  Logger.log(mensaje);
  try { ss.toast('Instalación lista. Revisa el registro de ejecución para ver secretos y contraseña.', 'IA Files', 15); } catch (e) {}
  return mensaje;
}

/** Pone una contraseña nueva al usuario ADMIN (y lo reactiva). La muestra en el registro. */
function resetearPasswordAdmin() {
  var sheet = getSheet_(SHEET_USUARIOS);
  var encontrada = usuarioPorNombre_(sheet, 'ADMIN');
  var password = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  var salt = nuevoSalt_();
  if (encontrada) {
    sheet.getRange(encontrada.indice, COL_USR.salt + 1, 1, 4).setValues([[salt, hashPassword_(salt, password), 'admin', true]]);
  } else {
    sheet.appendRow(['ADMIN', salt, hashPassword_(salt, password), 'admin', true, '', '', 'Administrador']);
  }
  invalidarUsuarios_();
  Logger.log('Nueva contraseña de ADMIN: ' + password);
  return password;
}

function aplicarValidaciones_(ss) {
  var lista = function (valores) {
    return SpreadsheetApp.newDataValidation().requireValueInList(valores, true).setAllowInvalid(false).build();
  };
  var casilla = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  var filas = 1000;
  var usr = ss.getSheetByName(SHEET_USUARIOS);
  usr.getRange(2, COL_USR.rol + 1, filas, 1).setDataValidation(lista(ROLES));
  usr.getRange(2, COL_USR.activo + 1, filas, 1).setDataValidation(casilla);
  ss.getSheetByName(SHEET_HISTORIAL).getRange(2, COL_HIS.estado + 1, filas, 1).setDataValidation(lista(ESTADOS_USO));
}

// ---------- Helpers de hoja ----------

var SS_ = null;
var HOJAS_ = {};

function getSpreadsheet_(crear) {
  if (!SS_) SS_ = abrirSpreadsheet_(crear);
  return SS_;
}

function abrirSpreadsheet_(crear) {
  var activa = SpreadsheetApp.getActiveSpreadsheet();
  if (activa) return activa;

  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SPREADSHEET_ID');
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (e) {
      throw new Error('No se pudo abrir la hoja (SPREADSHEET_ID). Revisa el ID y los permisos.');
    }
  }
  if (!crear) throw new Error('El backend no está configurado: ejecuta la función "instalar" una vez.');
  var ss = SpreadsheetApp.create('IA Files');
  props.setProperty('SPREADSHEET_ID', ss.getId());
  Logger.log('Hoja creada: ' + ss.getUrl());
  return ss;
}

function getSheet_(name) {
  if (HOJAS_[name]) return HOJAS_[name];
  var sheet = getSpreadsheet_(false).getSheetByName(name);
  if (!sheet) throw new Error('No existe la pestaña "' + name + '" en la hoja de cálculo.');
  HOJAS_[name] = sheet;
  return sheet;
}

function borrarFila_(sheet, fila) {
  if (sheet.getMaxRows() - sheet.getFrozenRows() <= 1) sheet.insertRowAfter(sheet.getMaxRows());
  sheet.deleteRow(fila);
}

/** Devuelve { indice (1-based), valores } de la fila cuyo valor en `col` es `id`, o null. */
function filaPorId_(sheet, col, id) {
  var buscado = String(id || '').trim();
  if (!buscado) return null;
  var rows = sheet.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][col]).trim() === buscado) return { indice: i + 1, valores: rows[i] };
  }
  return null;
}

function usuarioPorNombre_(sheet, nombre) {
  var buscado = String(nombre).trim().toUpperCase();
  if (!buscado) return null;
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][COL_USR.usuario]).trim().toUpperCase() === buscado) return { indice: i + 1, valores: rows[i] };
  }
  return null;
}

function contarAdminsActivos_(sheet) {
  var rows = sheet.getDataRange().getValues();
  var total = 0;
  for (var i = 1; i < rows.length; i++) {
    if (normalizarRol_(rows[i][COL_USR.rol]) === 'admin' && esActivo_(rows[i][COL_USR.activo])) total++;
  }
  return total;
}

function nuevoId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }

function normalizarRol_(valor) {
  var r = String(valor || '').trim().toLowerCase();
  return ROLES.indexOf(r) === -1 ? 'usuario' : r;
}

/** "a1, b2" → ['a1', 'b2'] */
function parseLista_(valor) {
  return String(valor || '').split(',').map(function (s) { return s.trim(); }).filter(String);
}

/** Acepta TRUE, SI, SÍ o X (casilla de verificación) como "activo". */
function esActivo_(valor) {
  if (valor === true) return true;
  if (valor === false) return false;
  var texto = String(valor).trim().toUpperCase().replace('Í', 'I');
  return texto === 'TRUE' || texto === 'SI' || texto === 'X' || texto === '1';
}

function tz_() { return Session.getScriptTimeZone(); }

function ahoraLocal_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'); }

/** Normaliza una marca de tiempo a texto; Sheets puede convertir la celda a Date. */
function normalizarFecha_(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, tz_(), 'yyyy-MM-dd HH:mm');
  return String(valor || '').trim();
}

function jsonOut_(obj) {
  if (PROPS_RECIENTES_ && obj && obj.ok === true && !obj.revisiones) obj.revisiones = revisionesActuales_();
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
