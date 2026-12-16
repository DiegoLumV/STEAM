import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { google } from 'googleapis';
import { query } from '../db.js';
import { verifyToken } from '../middleware/auth.js';
import { registrarActividad } from '../actividad.js';
import { leerAjustes, MENSAJE_MANTENIMIENTO } from '../ajustesSistema.js';

const router = Router();
// El secreto de firma de JWT es obligatorio: no hay valor por defecto.
if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET no está en .env. El servidor no puede arrancar sin él.');
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.error(
    `FATAL: JWT_SECRET debe tener al menos 32 caracteres (tiene ${process.env.JWT_SECRET.length}). ` +
    `Genera uno con: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
  );
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET;

/* Ajustes de la plataforma (Configuración del admin · server/ajustesSistema.js) */
const REGISTRO_CERRADO = 'El registro de cuentas nuevas está cerrado. Pide a tu docente o al administrador que te cree una cuenta.';
const GOOGLE_DESACTIVADO = 'El acceso con Google está desactivado en esta plataforma. Entra con tu correo y contraseña.';
/** ¿La petición trae un token válido de administrador? (el admin puede crear usuarios aunque el registro esté cerrado) */
function pideUnAdmin(req) {
  const cabecera = req.headers.authorization || '';
  if (!cabecera.startsWith('Bearer ')) return false;
  try { return jwt.verify(cabecera.slice(7), JWT_SECRET)?.rol_nombre === 'admin'; } catch { return false; }
}
const SALT_ROUNDS = 10;

// Registro público: la validación vive en el SERVIDOR (el HTML solo es una ayuda para quien escribe).
// Desde el registro público nunca se crea un admin; los admins se dan de alta por el seed o por un admin.
const PASSWORD_MIN = 8;
const ROLES_REGISTRO_PUBLICO = ['alumno', 'maestro'];

// Client ID público de Google (se expone en el frontend de todas formas)
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'postmessage';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

/* ───────────────────────────────────────────
   Helper: Intercambiar authorization code por tokens y datos de People API
   Usa el flujo de Authorization Code de Google Identity Services.
   Retorna: { googleId, email, name, picture, birthday, gender }
   ─────────────────────────────────────────── */
async function obtenerDatosGoogleDesdeCode(code) {
  const oauth2Client = new OAuth2Client(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI
  );

  // Intercambiar el authorization code por tokens
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  // Datos básicos del ID token (siempre disponibles)
  const idToken = tokens.id_token;
  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: GOOGLE_CLIENT_ID,
  });
  const payload = ticket.getPayload();

  const resultado = {
    googleId: payload.sub,
    email: payload.email,
    name: payload.name || '',
    picture: payload.picture || null,
    birthday: null,       // { year, month, day } o null
    gender: null,         // string o null
    fechaNacimiento: null, // Date o null
    edad: null,           // integer o null
  };

  // Intentar obtener datos extendidos de Google People API
  // (requiere scopes: user.birthday.read, user.gender.read)
  try {
    const people = google.people({ version: 'v1', auth: oauth2Client });
    const profileResponse = await people.people.get({
      resourceName: 'people/me',
      personFields: 'birthdays,genders,photos',
    });

    const profile = profileResponse.data;

    // Foto de perfil (People API puede dar mejor resolución que el ID token)
    if (profile.photos && profile.photos.length > 0) {
      const primaryPhoto = profile.photos.find(p => p.metadata?.primary) || profile.photos[0];
      if (primaryPhoto && primaryPhoto.url && !primaryPhoto.default) {
        resultado.picture = primaryPhoto.url;
      }
    }

    // Fecha de nacimiento
    if (profile.birthdays && profile.birthdays.length > 0) {
      const primaryBirthday = profile.birthdays.find(b => b.metadata?.primary) || profile.birthdays[0];
      if (primaryBirthday && primaryBirthday.date) {
        const { year, month, day } = primaryBirthday.date;
        resultado.birthday = primaryBirthday.date;
        if (year && month && day) {
          resultado.fechaNacimiento = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          resultado.edad = calcularEdad(year, month, day);
        } else if (month && day) {
          // Google a veces devuelve solo mes y día sin año si el usuario ocultó el año
          resultado.birthday = { month, day };
        }
      }
    }

    // Género
    if (profile.genders && profile.genders.length > 0) {
      const primaryGender = profile.genders.find(g => g.metadata?.primary) || profile.genders[0];
      if (primaryGender && primaryGender.value) {
        // Traducir valores de Google a español para consistencia con la plataforma
        const mapaGenero = {
          'male': 'Masculino',
          'female': 'Femenino',
          'other': 'Otro',
          'unspecified': 'Prefiero no decir',
        };
        resultado.gender = mapaGenero[primaryGender.value.toLowerCase()] || primaryGender.formattedValue || primaryGender.value;
      }
    }
  } catch (peopleErr) {
    // Si falla la People API (permisos no concedidos, API no habilitada, etc.)
    // los datos básicos del ID token siguen disponibles — no bloquear el flujo.
    console.warn('People API: no se pudieron obtener datos extendidos:', peopleErr.message);
  }

  return resultado;
}

/* Helper: calcular edad a partir de año, mes y día de nacimiento */
function calcularEdad(year, month, day) {
  const hoy = new Date();
  let edad = hoy.getFullYear() - year;
  const mesActual = hoy.getMonth() + 1; // 1 - 12
  if (mesActual < month || (mesActual === month && hoy.getDate() < day)) {
    edad--;
  }
  return edad;
}

/* ───────────────────────────────────────────
   POST /api/auth/register
   Body: { nombre_completo, email, password, rol?, edad?, genero?, carrera? }   rol: 'alumno' (por defecto) | 'maestro'
   edad, genero y carrera son OPCIONALES (el formulario puede dejarlos vacíos); si vienen, se validan igual que al completar el registro con Google.
   ─────────────────────────────────────────── */
router.post('/register', async (req, res) => {
  try {
    const { nombre_completo, email, password, rol, edad, genero, carrera } = req.body || {};

    // Registro cerrado por el admin: solo un administrador (desde su panel) puede crear cuentas
    if (!(await leerAjustes()).registro_abierto && !pideUnAdmin(req)) {
      return res.status(403).json({ error: REGISTRO_CERRADO, registro_cerrado: true });
    }

    // Validaciones (en el servidor: no se confía en lo que valide o no el formulario)
    if (!nombre_completo || !email || !password) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios' });
    }
    if (typeof nombre_completo !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Datos de registro inválidos' });
    }
    if (password.length < PASSWORD_MIN) {
      return res.status(400).json({ error: `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres` });
    }

    // Datos opcionales del perfil (Bug 7): vacíos → NULL; inválidos → 400 antes de tocar la base.
    const edadOk = validarEdadManual(edad);
    if (edadOk.error) return res.status(400).json({ error: edadOk.error });
    const generoOk = validarGeneroManual(genero);
    if (generoOk.error) return res.status(400).json({ error: generoOk.error });
    const carreraOk = validarCarreraManual(carrera);
    if (carreraOk.error) return res.status(400).json({ error: carreraOk.error });

    // Rol pedido: solo alumno o maestro. Admin → 403; cualquier otra cosa → 400.
    let rolNombre = 'alumno';
    if (rol !== undefined && rol !== null) {
      if (typeof rol !== 'string') return res.status(400).json({ error: 'Rol inválido' });
      const pedido = rol.trim().toLowerCase();
      if (pedido === 'admin') {
        return res.status(403).json({ error: 'No se puede crear una cuenta de administrador desde el registro público' });
      }
      if (!ROLES_REGISTRO_PUBLICO.includes(pedido)) {
        return res.status(400).json({ error: 'Rol inválido: elige alumno o maestro' });
      }
      rolNombre = pedido;
    }

    // Verificar si ya existe
    const exists = await query('SELECT id FROM usuarios WHERE email = $1', [email.toLowerCase()]);
    if (exists.rows.length > 0) {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese correo' });
    }

    // Obtener el id del rol pedido
    const rolResult = await query('SELECT id FROM roles WHERE nombre = $1', [rolNombre]);
    if (rolResult.rows.length === 0) {
      return res.status(500).json({ error: `Rol ${rolNombre} no encontrado. Ejecuta seed primero.` });
    }
    const rolId = rolResult.rows[0].id;

    // Hash de contraseña
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Insertar usuario
    const insertResult = await query(
      `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id, creado_en, edad, genero, carrera)
       VALUES ($1, $2, $3, $4, NOW(), $5, $6, $7)
       RETURNING id, nombre_completo, email, rol_id`,
      [nombre_completo, email.toLowerCase(), passwordHash, rolId, edadOk.valor, generoOk.valor, carreraOk.valor]
    );

    const user = insertResult.rows[0];

    // Generar JWT (con rol_nombre, igual que el login)
    const token = jwt.sign(
      { id: user.id, nombre_completo: user.nombre_completo, email: user.email, rol_id: user.rol_id, rol_nombre: rolNombre },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.status(201).json({
      message: 'Cuenta creada exitosamente',
      token,
      user: {
        id: user.id,
        nombre_completo: user.nombre_completo,
        email: user.email,
        rol_id: user.rol_id,
        rol_nombre: rolNombre,
      },
    });
  } catch (err) {
    console.error('Error en register:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

/* ───────────────────────────────────────────
   POST /api/auth/login
   Body: { email, password }
   ─────────────────────────────────────────── */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Correo y contraseña son obligatorios' });
    }

    // Buscar usuario con su rol
    const result = await query(
      `SELECT u.id, u.nombre_completo, u.email, u.password_hash, u.rol_id, r.nombre AS rol_nombre
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       WHERE u.email = $1`,
      [email.toLowerCase()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
    }

    const user = result.rows[0];

    // Verificar contraseña (previniendo fallo de bcrypt si password_hash es nulo por ser cuenta de Google)
    const validPassword = user.password_hash ? await bcrypt.compare(password, user.password_hash) : false;
    if (!validPassword) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
    }

    // Modo mantenimiento: solo entran administradores
    const ajustes = await leerAjustes();
    if (ajustes.mantenimiento && user.rol_nombre !== 'admin') {
      return res.status(503).json({ error: ajustes.mensaje_mantenimiento || MENSAJE_MANTENIMIENTO, mantenimiento: true });
    }

    // Generar JWT
    const token = jwt.sign(
      {
        id: user.id,
        nombre_completo: user.nombre_completo,
        email: user.email,
        rol_id: user.rol_id,
        rol_nombre: user.rol_nombre,
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    registrarActividad(user.id, 'login', { rol: user.rol_nombre });

    res.json({
      message: 'Login exitoso',
      token,
      user: {
        id: user.id,
        nombre_completo: user.nombre_completo,
        email: user.email,
        rol_nombre: user.rol_nombre,
      },
    });
  } catch (err) {
    console.error('Error en login:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

/* ───────────────────────────────────────────
   POST /api/auth/google
   Body: { code }   ← Authorization Code de Google Identity Services
   Intercambia el código por tokens, obtiene datos del perfil vía People API:
     - Si existe el google_id → login directo
     - Si existe el email → vincula google_id y hace login
     - Si no existe → devuelve { status: 'needs_registration' }
       con todos los datos recuperados automáticamente de Google
       para que el usuario solo complete su carrera y consentimiento.
   ─────────────────────────────────────────── */
router.post('/google', async (req, res) => {
  try {
    const { code, credential } = req.body;

    const ajustes = await leerAjustes();
    if (!ajustes.google_habilitado) return res.status(403).json({ error: GOOGLE_DESACTIVADO, google_desactivado: true });

    // Soportar tanto authorization code (nuevo) como ID token (legacy/fallback)
    if (!code && !credential) {
      return res.status(400).json({ error: 'Se requiere el código de autorización de Google' });
    }
    if (!GOOGLE_CLIENT_ID) {
      return res.status(500).json({ error: 'Google no está configurado en el servidor (falta GOOGLE_CLIENT_ID)' });
    }

    let googleData;

    if (code) {
      // Flujo nuevo: Authorization Code → tokens → People API
      if (!GOOGLE_CLIENT_SECRET) {
        return res.status(500).json({ error: 'Google no está configurado en el servidor (falta GOOGLE_CLIENT_SECRET para el flujo de código)' });
      }
      try {
        googleData = await obtenerDatosGoogleDesdeCode(code);
      } catch (codeErr) {
        console.error('Error al intercambiar código de Google:', codeErr.message);
        return res.status(401).json({ error: 'Código de Google inválido o expirado' });
      }
    } else {
      // Fallback legacy: ID Token (por compatibilidad — no obtiene datos extendidos)
      let payload;
      try {
        const ticket = await googleClient.verifyIdToken({
          idToken: credential,
          audience: GOOGLE_CLIENT_ID,
        });
        payload = ticket.getPayload();
      } catch (verifyErr) {
        console.error('Token de Google inválido:', verifyErr.message);
        return res.status(401).json({ error: 'Token de Google inválido o expirado' });
      }
      googleData = {
        googleId: payload.sub,
        email: payload.email,
        name: payload.name || '',
        picture: payload.picture || null,
        birthday: null,
        gender: null,
        fechaNacimiento: null,
        edad: null,
      };
    }

    const { googleId, email } = googleData;
    if (!email) {
      return res.status(400).json({ error: 'Google no proporcionó un correo electrónico' });
    }

    // 1. Buscar por google_id (sesiones posteriores)
    let userResult = await query(
      `SELECT u.id, u.nombre_completo, u.email, u.rol_id, r.nombre AS rol_nombre,
              u.edad, u.genero, u.carrera, u.autoriza_compartir_datos,
              u.foto_perfil, u.fecha_nacimiento
         FROM usuarios u
         JOIN roles r ON r.id = u.rol_id
        WHERE u.google_id = $1`,
      [googleId]
    );

    if (userResult.rows.length === 0) {
      // 2. Buscar por email (cuenta tradicional que nunca usó Google antes)
      userResult = await query(
        `SELECT u.id, u.nombre_completo, u.email, u.rol_id, r.nombre AS rol_nombre,
                u.edad, u.genero, u.carrera, u.autoriza_compartir_datos,
                u.foto_perfil, u.fecha_nacimiento
           FROM usuarios u
           JOIN roles r ON r.id = u.rol_id
          WHERE u.email = $1`,
        [email.toLowerCase()]
      );

      if (userResult.rows.length > 0) {
        // Vincular google_id a la cuenta existente y actualizar foto si la hay
        const updateFields = ['google_id = $1'];
        const updateValues = [googleId];
        let paramIdx = 2;

        if (googleData.picture) {
          updateFields.push(`foto_perfil = COALESCE(foto_perfil, $${paramIdx})`);
          updateValues.push(googleData.picture);
          paramIdx++;
        }

        updateValues.push(userResult.rows[0].id);
        await query(
          `UPDATE usuarios SET ${updateFields.join(', ')} WHERE id = $${paramIdx}`,
          updateValues
        );
      } else {
        // 3. Usuario nuevo. Si el registro está cerrado o hay mantenimiento, no se le deja empezar el registro.
        if (ajustes.mantenimiento) return res.status(503).json({ error: ajustes.mensaje_mantenimiento || MENSAJE_MANTENIMIENTO, mantenimiento: true });
        if (!ajustes.registro_abierto) return res.status(403).json({ error: REGISTRO_CERRADO, registro_cerrado: true });
        // Generar token temporal firmado con los datos recuperados
        // automáticamente de Google para que el frontend solo pida carrera y consentimiento.
        const registroToken = jwt.sign(
          {
            type: 'google_registration',
            googleId,
            email: email.toLowerCase(),
            name: googleData.name || '',
            picture: googleData.picture || null,
            gender: googleData.gender || null,
            edad: googleData.edad ?? null,
            fechaNacimiento: googleData.fechaNacimiento || null,
          },
          JWT_SECRET,
          { expiresIn: '15m' }
        );

        return res.json({
          status: 'needs_registration',
          isNewUser: true,
          registroToken,
          // Datos obtenidos automáticamente de Google
          google: {
            googleId,
            email: email.toLowerCase(),
            name: googleData.name,
            picture: googleData.picture,
            gender: googleData.gender,
            edad: googleData.edad,
            fechaNacimiento: googleData.fechaNacimiento,
          },
        });
      }
    }

    // Login con cuenta existente (por google_id o por email vinculado)
    const user = userResult.rows[0];
    if (ajustes.mantenimiento && user.rol_nombre !== 'admin') {
      return res.status(503).json({ error: ajustes.mensaje_mantenimiento || MENSAJE_MANTENIMIENTO, mantenimiento: true });
    }

    // Actualizar foto de perfil si cambió en Google
    if (googleData.picture && googleData.picture !== user.foto_perfil) {
      await query('UPDATE usuarios SET foto_perfil = $1 WHERE id = $2', [googleData.picture, user.id]);
      user.foto_perfil = googleData.picture;
    }

    const token = jwt.sign(
      { id: user.id, nombre_completo: user.nombre_completo, email: user.email, rol_id: user.rol_id, rol_nombre: user.rol_nombre },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    registrarActividad(user.id, 'login_google', { rol: user.rol_nombre });

    res.json({
      status: 'login',
      message: 'Login con Google exitoso',
      token,
      user: {
        id: user.id,
        nombre_completo: user.nombre_completo,
        email: user.email,
        rol_nombre: user.rol_nombre,
        edad: user.edad,
        genero: user.genero,
        carrera: user.carrera,
        foto_perfil: user.foto_perfil,
        fecha_nacimiento: user.fecha_nacimiento,
        autoriza_compartir_datos: user.autoriza_compartir_datos,
      },
    });
  } catch (err) {
    console.error('Error en /auth/google:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// Edad y género que el alumno escribe a mano al completar el registro con Google (Google no los manda con permisos básicos).
const EDAD_MIN = 5;
const EDAD_MAX = 120;
const GENERO_MAX = 50;

/** Edad opcional: undefined/null/'' → { valor: null }; entero 5–120 (número o texto «21») → { valor }; otra cosa → { error }. */
function validarEdadManual(edad) {
  if (edad === undefined || edad === null || edad === '') return { valor: null };
  let n = NaN;
  if (typeof edad === 'number') n = edad;
  else if (typeof edad === 'string' && /^\d{1,3}$/.test(edad.trim())) n = Number(edad.trim());
  if (!Number.isInteger(n) || n < EDAD_MIN || n > EDAD_MAX) {
    return { error: `La edad debe ser un número entero entre ${EDAD_MIN} y ${EDAD_MAX}` };
  }
  return { valor: n };
}

/** Género opcional: texto de hasta 50 caracteres (se recortan espacios); vacío → null. */
function validarGeneroManual(genero) {
  if (genero === undefined || genero === null) return { valor: null };
  if (typeof genero !== 'string') return { error: 'El género debe ser un texto' };
  const limpio = genero.trim();
  if (limpio.length > GENERO_MAX) return { error: `El género no puede pasar de ${GENERO_MAX} caracteres` };
  return { valor: limpio || null };
}

/** Carrera opcional en el registro normal: texto de hasta 150 caracteres (columna VARCHAR(150)); vacío → null. */
const CARRERA_MAX = 150;
function validarCarreraManual(carrera) {
  if (carrera === undefined || carrera === null) return { valor: null };
  if (typeof carrera !== 'string') return { error: 'La carrera debe ser un texto' };
  const limpia = carrera.trim();
  if (limpia.length > CARRERA_MAX) return { error: `La carrera no puede pasar de ${CARRERA_MAX} caracteres` };
  return { valor: limpia || null };
}

/** Rol pedido al completar el registro con Google: mismas reglas que /register (alumno | maestro; admin → 403; otro → 400). */
function validarRolPublico(rol) {
  if (rol === undefined || rol === null || rol === '') return { rolNombre: 'alumno' };
  if (typeof rol !== 'string') return { status: 400, error: 'Rol inválido' };
  const pedido = rol.trim().toLowerCase();
  if (pedido === 'admin') return { status: 403, error: 'No se puede crear una cuenta de administrador desde el registro público' };
  if (!ROLES_REGISTRO_PUBLICO.includes(pedido)) return { status: 400, error: 'Rol inválido: elige alumno o maestro' };
  return { rolNombre: pedido };
}

/* ───────────────────────────────────────────
   POST /api/auth/google/completar-registro
   Body: { registroToken | code | credential, carrera, autoriza_compartir_datos, edad?, genero?, rol? }
   Crea el usuario en PostgreSQL asociando los datos automáticos de Google
   y los datos del formulario (carrera y consentimiento).
   ─────────────────────────────────────────── */
router.post('/google/completar-registro', async (req, res) => {
  try {
    const {
      registroToken,
      code,
      credential,
      carrera,
      autoriza_compartir_datos,
      edad,
      genero,
      rol,
    } = req.body;

    if (!registroToken && !code && !credential) {
      return res.status(400).json({ error: 'Se requiere el token de registro o credencial de Google' });
    }
    const ajustes = await leerAjustes();
    if (!ajustes.google_habilitado) return res.status(403).json({ error: GOOGLE_DESACTIVADO, google_desactivado: true });
    if (!ajustes.registro_abierto) return res.status(403).json({ error: REGISTRO_CERRADO, registro_cerrado: true });

    // Validar carrera (único campo manual)
    if (!carrera || typeof carrera !== 'string' || !carrera.trim()) {
      return res.status(400).json({ error: 'Debes indicar tu carrera o programa académico' });
    }

    // Validar consentimiento explícito (debe ser estrictamente boolean, no undefined ni null)
    if (typeof autoriza_compartir_datos !== 'boolean') {
      return res.status(400).json({
        error: 'Debes seleccionar explícitamente si autorizas o no la compartición de información'
      });
    }

    // Edad y género escritos a mano (opcionales) y rol elegido en el registro
    const edadManual = validarEdadManual(edad);
    if (edadManual.error) return res.status(400).json({ error: edadManual.error });
    const generoManual = validarGeneroManual(genero);
    if (generoManual.error) return res.status(400).json({ error: generoManual.error });
    const rolPedido = validarRolPublico(rol);
    if (rolPedido.error) return res.status(rolPedido.status).json({ error: rolPedido.error });

    // Obtener datos de Google
    let googleData;
    if (registroToken) {
      try {
        const decoded = jwt.verify(registroToken, JWT_SECRET);
        if (decoded.type !== 'google_registration') {
          return res.status(400).json({ error: 'Token de registro inválido' });
        }
        googleData = decoded;
      } catch (tErr) {
        return res.status(401).json({ error: 'La sesión de registro expiró. Por favor inicia sesión con Google nuevamente.' });
      }
    } else if (code) {
      if (!GOOGLE_CLIENT_ID) {
        return res.status(500).json({ error: 'Google no está configurado en el servidor' });
      }
      if (!GOOGLE_CLIENT_SECRET) {
        return res.status(500).json({ error: 'Google no está configurado en el servidor (falta GOOGLE_CLIENT_SECRET)' });
      }
      try {
        googleData = await obtenerDatosGoogleDesdeCode(code);
      } catch (codeErr) {
        console.error('Error al intercambiar código de Google:', codeErr.message);
        return res.status(401).json({ error: 'Código de Google inválido o expirado' });
      }
    } else {
      // Fallback legacy: ID Token
      if (!GOOGLE_CLIENT_ID) {
        return res.status(500).json({ error: 'Google no está configurado en el servidor' });
      }
      let payload;
      try {
        const ticket = await googleClient.verifyIdToken({
          idToken: credential,
          audience: GOOGLE_CLIENT_ID,
        });
        payload = ticket.getPayload();
      } catch (verifyErr) {
        console.error('Token de Google inválido:', verifyErr.message);
        return res.status(401).json({ error: 'Token de Google inválido o expirado' });
      }
      googleData = {
        googleId: payload.sub,
        email: payload.email,
        name: payload.name || '',
        picture: payload.picture || null,
        birthday: null,
        gender: null,
        fechaNacimiento: null,
        edad: null,
      };
    }

    const { googleId, email } = googleData;
    if (!email) {
      return res.status(400).json({ error: 'Google no proporcionó un correo electrónico' });
    }

    // Nombre: obtenido de Google automáticamente
    const nombreCompleto = googleData.name || email.split('@')[0];

    // Verificar si ya existe por google_id o email
    const existing = await query(
      'SELECT id, rol_id FROM usuarios WHERE google_id = $1 OR email = $2',
      [googleId, email.toLowerCase()]
    );

    // Alcance descriptivo del consentimiento según la decisión tomada
    const alcanceConsentimiento = autoriza_compartir_datos
      ? 'Consentimiento explícito otorgado: Uso interno en plataforma STEAM y compartición con docentes/institución para seguimiento y analíticas académicas.'
      : 'Consentimiento denegado: Solo uso operativo esencial en plataforma STEAM. Prohibida la compartición con terceros o analíticas externas.';

    if (existing.rows.length > 0) {
      // Si ya existía, actualizar los datos (incluidos los automáticos de Google)
      const existingId = existing.rows[0].id;

      await query(
        `UPDATE usuarios
            SET google_id = COALESCE(google_id, $1),
                nombre_completo = $2,
                carrera = $3,
                autoriza_compartir_datos = $4,
                fecha_consentimiento = NOW(),
                alcance_consentimiento = $5,
                foto_perfil = COALESCE($6, foto_perfil),
                edad = COALESCE($7, edad),
                genero = COALESCE($8, genero),
                fecha_nacimiento = COALESCE($9, fecha_nacimiento)
          WHERE id = $10`,
        [
          googleId,
          nombreCompleto.trim(),
          carrera.trim(),
          autoriza_compartir_datos,
          alcanceConsentimiento,
          googleData.picture ?? null,
          edadManual.valor ?? googleData.edad ?? null,
          generoManual.valor ?? googleData.gender ?? null,
          googleData.fechaNacimiento ?? null,
          existingId,
        ]
      );

      const userFull = await query(
        `SELECT u.id, u.nombre_completo, u.email, u.rol_id, r.nombre AS rol_nombre,
                u.edad, u.genero, u.carrera, u.autoriza_compartir_datos,
                u.foto_perfil, u.fecha_nacimiento
           FROM usuarios u
           JOIN roles r ON r.id = u.rol_id
          WHERE u.id = $1`,
        [existingId]
      );
      const user = userFull.rows[0];

      const token = jwt.sign(
        { id: user.id, nombre_completo: user.nombre_completo, email: user.email, rol_id: user.rol_id, rol_nombre: user.rol_nombre },
        JWT_SECRET,
        { expiresIn: '24h' }
      );

      return res.json({
        message: 'Registro completado exitosamente',
        token,
        user,
      });
    }

    // Rol del usuario nuevo: el elegido en el registro (alumno por defecto)
    const rolResult = await query('SELECT id, nombre FROM roles WHERE nombre = $1', [rolPedido.rolNombre]);
    if (rolResult.rows.length === 0) {
      return res.status(500).json({ error: `Rol ${rolPedido.rolNombre} no encontrado. Ejecuta seed primero.` });
    }
    const rolId = rolResult.rows[0].id;
    const rolNombre = rolResult.rows[0].nombre;

    // Insertar nuevo usuario con datos automáticos + carrera manual
    const insertResult = await query(
      `INSERT INTO usuarios (
         nombre_completo,
         email,
         password_hash,
         rol_id,
         google_id,
         edad,
         genero,
         carrera,
         foto_perfil,
         fecha_nacimiento,
         autoriza_compartir_datos,
         fecha_consentimiento,
         alcance_consentimiento,
         creado_en
       )
       VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), $11, NOW())
       RETURNING id, nombre_completo, email, rol_id, edad, genero, carrera,
                 foto_perfil, fecha_nacimiento,
                 autoriza_compartir_datos, fecha_consentimiento, alcance_consentimiento`,
      [
        nombreCompleto.trim(),
        email.toLowerCase(),
        rolId,
        googleId,
        edadManual.valor ?? googleData.edad ?? null,       // lo escrito a mano; si no, lo de Google; si no, null
        generoManual.valor ?? googleData.gender ?? null,   // ídem
        carrera.trim(),
        googleData.picture ?? null,       // null si no hay foto
        googleData.fechaNacimiento ?? null, // null si Google no lo proporcionó
        autoriza_compartir_datos,
        alcanceConsentimiento,
      ]
    );

    const nuevoUser = {
      ...insertResult.rows[0],
      rol_nombre: rolNombre,
    };

    const token = jwt.sign(
      {
        id: nuevoUser.id,
        nombre_completo: nuevoUser.nombre_completo,
        email: nuevoUser.email,
        rol_id: nuevoUser.rol_id,
        rol_nombre: nuevoUser.rol_nombre,
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    registrarActividad(nuevoUser.id, 'registro_google', {
      email: nuevoUser.email,
      edad: nuevoUser.edad,
      genero: nuevoUser.genero,
      carrera: nuevoUser.carrera,
      foto_perfil: nuevoUser.foto_perfil ? '(presente)' : null,
      fecha_nacimiento: nuevoUser.fecha_nacimiento,
      autoriza_compartir_datos: nuevoUser.autoriza_compartir_datos,
      datos_auto: 'People API',
    });

    return res.status(201).json({
      message: 'Cuenta creada con Google exitosamente',
      token,
      user: {
        id: nuevoUser.id,
        nombre_completo: nuevoUser.nombre_completo,
        email: nuevoUser.email,
        rol_nombre: nuevoUser.rol_nombre,
        edad: nuevoUser.edad,
        genero: nuevoUser.genero,
        carrera: nuevoUser.carrera,
        foto_perfil: nuevoUser.foto_perfil,
        fecha_nacimiento: nuevoUser.fecha_nacimiento,
        autoriza_compartir_datos: nuevoUser.autoriza_compartir_datos,
      },
    });
  } catch (err) {
    console.error('Error en /auth/google/completar-registro:', err);
    res.status(500).json({ error: 'Error interno del servidor al completar registro' });
  }
});

/* ───────────────────────────────────────────
   GET /api/auth/me
   Header: Authorization: Bearer <token>
   ─────────────────────────────────────────── */
router.get('/me', verifyToken, async (req, res) => {
  try {
    const result = await query(
      `SELECT u.id, u.nombre_completo, u.email, u.rol_id, r.nombre AS rol_nombre,
              u.edad, u.genero, u.carrera, u.autoriza_compartir_datos,
              u.fecha_consentimiento, u.alcance_consentimiento,
              u.foto_perfil, u.fecha_nacimiento, u.creado_en
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       WHERE u.id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error('Error en /me:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

/* ───────────────────────────────────────────
   PUT /api/auth/me   (Ajustes del perfil · Bug 12)
   Body (todos opcionales, pero al menos uno): { nombre_completo, edad, genero, carrera, autoriza_compartir_datos }
   · Solo se toca lo que viene en el cuerpo. edad/genero/carrera se pueden borrar ('' o null → NULL); el nombre no.
   · Correo, rol, id, contraseña y google_id NO se pueden cambiar por aquí (se ignoran aunque se manden).
   · Si cambia la decisión de consentimiento se guarda también la fecha y el alcance (igual que en el registro con Google).
   · Responde con el usuario y un token NUEVO (el nombre viaja dentro del JWT y las pantallas lo leen de ahí).
   Los errores de validación son 400, nunca 401: el cliente interpreta 401 como «sesión vencida».
   ─────────────────────────────────────────── */
const NOMBRE_MAX = 150;
function validarNombrePerfil(nombre) {
  if (typeof nombre !== 'string') return { error: 'El nombre debe ser un texto' };
  const limpio = nombre.trim();
  if (!limpio) return { error: 'El nombre no puede quedar vacío' };
  if (limpio.length > NOMBRE_MAX) return { error: `El nombre no puede pasar de ${NOMBRE_MAX} caracteres` };
  return { valor: limpio };
}

const ALCANCE_CONSENTIMIENTO_SI = 'Consentimiento explícito otorgado: Uso interno en plataforma STEAM y compartición con docentes/institución para seguimiento y analíticas académicas.';
const ALCANCE_CONSENTIMIENTO_NO = 'Consentimiento denegado: Solo uso operativo esencial en plataforma STEAM. Prohibida la compartición con terceros o analíticas externas.';

router.put('/me', verifyToken, async (req, res) => {
  try {
    const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
    const campos = ['nombre_completo', 'edad', 'genero', 'carrera', 'autoriza_compartir_datos'].filter(c => Object.prototype.hasOwnProperty.call(cuerpo, c));
    if (campos.length === 0) {
      return res.status(400).json({ error: 'No hay nada que actualizar: manda nombre, edad, género, carrera o consentimiento' });
    }

    // Se valida TODO antes de escribir: si algo viene mal no se guarda nada.
    const cambios = {};
    if (campos.includes('nombre_completo')) {
      const v = validarNombrePerfil(cuerpo.nombre_completo);
      if (v.error) return res.status(400).json({ error: v.error });
      cambios.nombre_completo = v.valor;
    }
    if (campos.includes('edad')) {
      const v = validarEdadManual(cuerpo.edad);
      if (v.error) return res.status(400).json({ error: v.error });
      cambios.edad = v.valor;
    }
    if (campos.includes('genero')) {
      const v = validarGeneroManual(cuerpo.genero);
      if (v.error) return res.status(400).json({ error: v.error });
      cambios.genero = v.valor;
    }
    if (campos.includes('carrera')) {
      const v = validarCarreraManual(cuerpo.carrera);
      if (v.error) return res.status(400).json({ error: v.error });
      cambios.carrera = v.valor;
    }
    if (campos.includes('autoriza_compartir_datos') && typeof cuerpo.autoriza_compartir_datos !== 'boolean') {
      return res.status(400).json({ error: 'El consentimiento para compartir datos debe ser verdadero o falso' });
    }

    const actual = await query('SELECT autoriza_compartir_datos FROM usuarios WHERE id = $1', [req.user.id]);
    if (actual.rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });

    const sets = [];
    const valores = [];
    for (const [col, valor] of Object.entries(cambios)) {
      valores.push(valor);
      sets.push(`${col} = $${valores.length}`);
    }
    if (campos.includes('autoriza_compartir_datos') && cuerpo.autoriza_compartir_datos !== actual.rows[0].autoriza_compartir_datos) {
      valores.push(cuerpo.autoriza_compartir_datos);
      sets.push(`autoriza_compartir_datos = $${valores.length}`);
      sets.push('fecha_consentimiento = NOW()');
      valores.push(cuerpo.autoriza_compartir_datos ? ALCANCE_CONSENTIMIENTO_SI : ALCANCE_CONSENTIMIENTO_NO);
      sets.push(`alcance_consentimiento = $${valores.length}`);
    }
    if (sets.length > 0) {
      valores.push(req.user.id);
      await query(`UPDATE usuarios SET ${sets.join(', ')} WHERE id = $${valores.length}`, valores);
    }

    const result = await query(
      `SELECT u.id, u.nombre_completo, u.email, u.rol_id, r.nombre AS rol_nombre,
              u.edad, u.genero, u.carrera, u.autoriza_compartir_datos,
              u.fecha_consentimiento, u.alcance_consentimiento,
              u.foto_perfil, u.fecha_nacimiento, u.creado_en
         FROM usuarios u
         JOIN roles r ON r.id = u.rol_id
        WHERE u.id = $1`,
      [req.user.id]
    );
    const user = result.rows[0];
    const token = jwt.sign(
      { id: user.id, nombre_completo: user.nombre_completo, email: user.email, rol_id: user.rol_id, rol_nombre: user.rol_nombre },
      JWT_SECRET,
      { expiresIn: '24h' }
    );
    res.json({ message: 'Perfil actualizado', token, user });
  } catch (err) {
    console.error('Error en PUT /me:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

/* ───────────────────────────────────────────
   PUT /api/auth/password   (Ajustes del perfil · Bug 12)
   Body: { password_actual, password_nuevo }
   · Pide la contraseña actual: un token robado solo no basta para dejarse la cuenta.
   · Contraseña actual incorrecta → 400 (NO 401). Tras 5 fallos seguidos → 429 durante 15 minutos.
   · Una cuenta creada solo con Google no tiene contraseña: mensaje claro (400).
   ─────────────────────────────────────────── */
const PASSWORD_MAX = 200;
const INTENTOS_PASSWORD_MAX = 5;
const BLOQUEO_PASSWORD_MS = 15 * 60 * 1000;
const intentosPassword = new Map();   // id de usuario → { fallos, desde }   (en memoria: se reinicia con el servidor)

router.put('/password', verifyToken, async (req, res) => {
  try {
    const registro = intentosPassword.get(req.user.id);
    if (registro && Date.now() - registro.desde > BLOQUEO_PASSWORD_MS) intentosPassword.delete(req.user.id);
    if ((intentosPassword.get(req.user.id)?.fallos || 0) >= INTENTOS_PASSWORD_MAX) {
      return res.status(429).json({ error: 'Demasiados intentos fallidos. Inténtalo de nuevo en unos minutos.' });
    }

    const { password_actual, password_nuevo } = req.body || {};
    if (password_actual === undefined || password_actual === null || password_actual === '' ||
        password_nuevo === undefined || password_nuevo === null || password_nuevo === '') {
      return res.status(400).json({ error: 'La contraseña actual y la nueva son obligatorias' });
    }
    if (typeof password_actual !== 'string' || typeof password_nuevo !== 'string') {
      return res.status(400).json({ error: 'Datos de contraseña inválidos' });
    }
    if (password_nuevo.length < PASSWORD_MIN) {
      return res.status(400).json({ error: `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres` });
    }
    if (password_nuevo.length > PASSWORD_MAX) {
      return res.status(400).json({ error: `La contraseña nueva es demasiado larga (máximo ${PASSWORD_MAX} caracteres)` });
    }
    if (password_nuevo === password_actual) {
      return res.status(400).json({ error: 'La contraseña nueva debe ser distinta de la actual' });
    }

    const r = await query('SELECT password_hash FROM usuarios WHERE id = $1', [req.user.id]);
    if (r.rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (!r.rows[0].password_hash) {
      return res.status(400).json({ error: 'Tu cuenta entra con Google y no tiene una contraseña propia: usa el inicio de sesión con Google' });
    }

    const coincide = await bcrypt.compare(password_actual, r.rows[0].password_hash);
    if (!coincide) {
      const previo = intentosPassword.get(req.user.id);
      intentosPassword.set(req.user.id, { fallos: (previo?.fallos || 0) + 1, desde: previo?.desde || Date.now() });
      return res.status(400).json({ error: 'La contraseña actual no es correcta' });
    }

    const nuevoHash = await bcrypt.hash(password_nuevo, SALT_ROUNDS);
    await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [nuevoHash, req.user.id]);
    intentosPassword.delete(req.user.id);
    res.json({ message: 'Contraseña actualizada' });
  } catch (err) {
    console.error('Error en PUT /password:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

/* ───────────────────────────────────────────
   PUT /api/auth/email   (Ajustes de la cuenta: alumno, maestro y admin)
   Body: { nuevo_email }
   · Cambio DIRECTO, sin verificación por correo (limitación conocida: no se comprueba que el correo nuevo sea de quien lo pide).
   · Valida el formato y que ningún otro usuario lo tenga: ya en uso → 400 «Email ya registrado» (NO 401: el cliente lo leería como sesión vencida).
   · Responde con el usuario y un token NUEVO (el correo viaja dentro del JWT, igual que en PUT /me).
   · Una cuenta ya vinculada a Google sigue entrando con Google: ese acceso se busca por google_id, no por correo.
   ─────────────────────────────────────────── */
const EMAIL_MAX = 254;
const FORMATO_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.put('/email', verifyToken, async (req, res) => {
  try {
    const bruto = req.body?.nuevo_email;
    if (typeof bruto !== 'string' || !bruto.trim()) return res.status(400).json({ error: 'Escribe el correo nuevo' });
    const nuevo = bruto.trim().toLowerCase();
    if (nuevo.length > EMAIL_MAX || !FORMATO_EMAIL.test(nuevo)) {
      return res.status(400).json({ error: 'El correo no tiene un formato válido' });
    }

    const actual = await query('SELECT email FROM usuarios WHERE id = $1', [req.user.id]);
    if (actual.rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (actual.rows[0].email?.toLowerCase() === nuevo) {
      return res.status(400).json({ error: 'Ese ya es tu correo actual' });
    }

    const enUso = await query('SELECT 1 FROM usuarios WHERE LOWER(email) = $1 AND id <> $2', [nuevo, req.user.id]);
    if (enUso.rows.length > 0) return res.status(400).json({ error: 'Email ya registrado' });

    try {
      await query('UPDATE usuarios SET email = $1 WHERE id = $2', [nuevo, req.user.id]);
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'Email ya registrado' });   // otro usuario lo tomó justo ahora
      throw e;
    }

    const result = await query(
      `SELECT u.id, u.nombre_completo, u.email, u.rol_id, r.nombre AS rol_nombre,
              u.edad, u.genero, u.carrera, u.autoriza_compartir_datos,
              u.fecha_consentimiento, u.alcance_consentimiento,
              u.foto_perfil, u.fecha_nacimiento, u.creado_en
         FROM usuarios u
         JOIN roles r ON r.id = u.rol_id
        WHERE u.id = $1`,
      [req.user.id]
    );
    const user = result.rows[0];
    const token = jwt.sign(
      { id: user.id, nombre_completo: user.nombre_completo, email: user.email, rol_id: user.rol_id, rol_nombre: user.rol_nombre },
      JWT_SECRET,
      { expiresIn: '24h' }
    );
    res.json({ message: 'Correo actualizado', token, user });
  } catch (err) {
    console.error('Error en PUT /email:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

/* ───────────────────────────────────────────
   PUT /api/auth/foto · DELETE /api/auth/foto   (foto de perfil: alumno, maestro y admin)
   Body: { foto_base64 }  data URL de imagen ("data:image/jpeg;base64,..."). Se guarda tal cual en usuarios.foto_perfil (TEXT),
   la misma columna que ya usa la foto de Google (allí es una URL https; aquí, una data URL).
   · Solo jpeg, png o webp; hasta 1 MB ya decodificado; los primeros bytes deben ser de una imagen de ese tipo.
   · El navegador la redimensiona a 200×200 antes de mandarla (scripts/ajustes.js); el servidor valida igual por si no.
   · Errores de validación: 400, nunca 401.
   ─────────────────────────────────────────── */
const FOTO_MAX_BYTES = 1024 * 1024;
const PREFIJO_FOTO = /^data:image\/(jpeg|png|webp);base64,/;
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

function validarFotoBase64(foto) {
  if (typeof foto !== 'string' || !foto) return { error: 'Falta la foto' };
  const prefijo = PREFIJO_FOTO.exec(foto);
  if (!prefijo) return { error: 'Formato de foto no permitido: usa JPG, PNG o WebP' };
  const datos = foto.slice(prefijo[0].length);
  if (Math.floor(datos.length * 3 / 4) > FOTO_MAX_BYTES + 3) return { error: 'La foto es demasiado grande (máximo 1 MB)' };
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(datos)) return { error: 'La foto no es una imagen válida' };
  const bytes = Buffer.from(datos, 'base64');
  if (bytes.length > FOTO_MAX_BYTES) return { error: 'La foto es demasiado grande (máximo 1 MB)' };
  const tipo = prefijo[1];
  const firmaOk = tipo === 'jpeg' ? bytes.length > 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF
    : tipo === 'png' ? bytes.length > 8 && bytes.subarray(0, 8).equals(FIRMA_PNG)
    : bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
  if (!firmaOk) return { error: 'La foto no es una imagen válida' };
  return { valor: foto };
}

router.put('/foto', verifyToken, async (req, res) => {
  try {
    const v = validarFotoBase64(req.body?.foto_base64);
    if (v.error) return res.status(400).json({ error: v.error });
    const r = await query('UPDATE usuarios SET foto_perfil = $1 WHERE id = $2', [v.valor, req.user.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ message: 'Foto actualizada' });
  } catch (err) {
    console.error('Error en PUT /foto:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

router.delete('/foto', verifyToken, async (req, res) => {
  try {
    const r = await query('UPDATE usuarios SET foto_perfil = NULL WHERE id = $1', [req.user.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ message: 'Foto eliminada' });
  } catch (err) {
    console.error('Error en DELETE /foto:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

export default router;
