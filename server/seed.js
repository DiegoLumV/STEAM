/**
 * Seed script – Inserta roles iniciales y el usuario admin definido en .env.
 * Requiere ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 12 caracteres); ADMIN_NOMBRE es opcional.
 * Si el admin ya existe, actualiza su contraseña con el valor actual de .env.
 * Ejecutar con: npm run seed
 */
import dotenv from 'dotenv';
dotenv.config();

import bcrypt from 'bcryptjs';
import { query } from './db.js';
import pool from './db.js';

const ROLES = [
  { nombre: 'admin', descripcion: 'Administrador del sistema' },
  { nombre: 'maestro', descripcion: 'Maestro que gestiona alumnos, revisa progreso y calificaciones' },
  { nombre: 'alumno', descripcion: 'Estudiante que sigue las rutas' },
];

const PASSWORD_MIN = 12;

/**
 * Lee el admin inicial desde las variables de entorno (.env).
 * No hay valores por defecto: si faltan datos obligatorios, lanza un error claro.
 */
function leerAdminDeEntorno() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const nombre = (process.env.ADMIN_NOMBRE || '').trim() || 'Administrador';

  const faltantes = [];
  if (!email) faltantes.push('ADMIN_EMAIL');
  if (!password) faltantes.push('ADMIN_PASSWORD');
  if (faltantes.length > 0) {
    throw new Error(
      `Falta ${faltantes.join(' y ')} en .env. Copia .env.example a .env y rellena los valores.`
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('ADMIN_EMAIL no parece un correo válido. Revisa el valor en .env.');
  }
  if (password.length < PASSWORD_MIN) {
    throw new Error(
      `ADMIN_PASSWORD debe tener al menos ${PASSWORD_MIN} caracteres (ahora tiene ${password.length}). Cámbiala en .env.`
    );
  }
  return { nombre_completo: nombre, email, password };
}

async function seed() {
  let admin;
  try {
    admin = leerAdminDeEntorno();
  } catch (err) {
    console.error(`\n ${err.message}\n`);
    process.exitCode = 1;
    await pool.end();
    return;
  }

  console.log('🌱 Iniciando seed de la base de datos...\n');

  try {
    // 1. Insertar roles
    for (const rol of ROLES) {
      const exists = await query('SELECT id FROM roles WHERE nombre = $1', [rol.nombre]);
      if (exists.rows.length === 0) {
        await query(
          'INSERT INTO roles (nombre, descripcion) VALUES ($1, $2)',
          [rol.nombre, rol.descripcion]
        );
        console.log(`Rol "${rol.nombre}" creado`);
      } else {
        console.log(`Rol "${rol.nombre}" ya existe`);
      }
    }

    // 2. Crear o actualizar el usuario admin (datos tomados de .env)
    const existente = await query(
      `SELECT u.id, r.nombre AS rol
         FROM usuarios u
         LEFT JOIN roles r ON r.id = u.rol_id
        WHERE u.email = $1`,
      [admin.email]
    );
    const passwordHash = await bcrypt.hash(admin.password, 10);

    if (existente.rows.length === 0) {
      const rolAdmin = await query("SELECT id FROM roles WHERE nombre = 'admin'");
      await query(
        `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id, creado_en)
         VALUES ($1, $2, $3, $4, NOW())`,
        [admin.nombre_completo, admin.email, passwordHash, rolAdmin.rows[0].id]
      );
      console.log(`\n Usuario admin creado: ${admin.email}`);
    } else if (existente.rows[0].rol !== 'admin') {
      throw new Error(`El correo ${admin.email} ya existe con otro rol. Usa otro ADMIN_EMAIL.`);
    } else {
      await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [
        passwordHash,
        existente.rows[0].id,
      ]);
      console.log(`\n Usuario admin ya existía: contraseña actualizada con el valor de .env (${admin.email})`);
    }

    // 3. Avisar si hay otras cuentas admin (por ejemplo, de una instalación anterior)
    const otros = await query(
      `SELECT u.email
         FROM usuarios u
         JOIN roles r ON r.id = u.rol_id
        WHERE r.nombre = 'admin' AND u.email <> $1
        ORDER BY u.id`,
      [admin.email]
    );
    if (otros.rows.length > 0) {
      console.log('\n Aviso: hay otras cuentas de administrador en la base de datos:');
      otros.rows.forEach((r) => console.log(`      - ${r.email}`));
      console.log('      Revísalas y elimínalas o cámbiales la contraseña si ya no se usan.');
    }

    console.log('\n Seed completado exitosamente!\n');
  } catch (err) {
    console.error('\n Error en seed:', err.message);
    console.error(err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();