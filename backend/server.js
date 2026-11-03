const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const fs = require('fs');
const https = require('https');
const nodemailer = require('nodemailer');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const app = express();
const PORT = 3000;
const session = require('express-session');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const multer = require('multer');
// =====================================================
// CONFIGURACIÓN
// =====================================================
const hostLan = (process.env.HOST_LAN || '192.168.1.78').trim();
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) {
      return callback(null, true);
    }
    try {
      const url = new URL(origin);
      const hostsPermitidos = [
        'localhost',
        '127.0.0.1',
        hostLan
      ];
      const protocoloPermitido =
        url.protocol === 'http:' || url.protocol === 'https:';
      const puertoPermitido = url.port === '4200';
      const hostPermitido = hostsPermitidos.includes(url.hostname);
      if (protocoloPermitido && puertoPermitido && hostPermitido) {
        return callback(null, origin);
      }
    } catch (error) {
      return callback(new Error('Origen inválido'));
    }
    return callback(new Error('Origen no permitido por CORS'));
  },
  credentials: true
}));
function obtenerHostServidor() {
  return (process.env.HOST_LAN || '192.168.1.78').trim();
}
app.use(express.json());
app.use(session({
  name: 'itsc.sid',
  secret: process.env.SESSION_SECRET || 'CAMBIA_ESTA_CLAVE_EN_EL_ARCHIVO_ENV',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000
  }
}));
// =====================================================
// CONEXIÓN MYSQL
// =====================================================
const db = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? 'MyNewPass1',
  database: process.env.DB_NAME || 'sistema_itsc',
  port: Number(process.env.DB_PORT || 3306),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});


async function registrarAuditoria(req, datos = {}) {
  try {
    const usuarioSesion = req.session?.usuario || {};

    const usuario = String(
      datos.usuario ??
      usuarioSesion.usuario ??
      'ANONIMO'
    ).substring(0, 100);

    const idUsuario = datos.id_usuario ??
      usuarioSesion.id_usuario ??
      null;

    const rol = datos.rol ??
      usuarioSesion.rol ??
      null;

    const ip = String(
      req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
      req.ip ||
      ''
    ).substring(0, 45);

    const navegador = String(
      req.headers['user-agent'] || ''
    ).substring(0, 1000);

    await db.query(
      `INSERT INTO auditoria (
        id_usuario,
        usuario,
        rol,
        accion,
        modulo,
        descripcion,
        registro_id,
        metodo_http,
        ruta,
        resultado,
        direccion_ip,
        navegador
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idUsuario,
        usuario,
        rol,
        datos.accion,
        datos.modulo,
        datos.descripcion,
        datos.registro_id ?? null,
        req.method,
        req.originalUrl,
        datos.resultado || 'EXITOSO',
        ip,
        navegador
      ]
    );
  } catch (error) {
    console.error('Error al registrar auditoría:', error);
  }
}




// =====================================================
// AUTENTICACIÓN DEL SISTEMA ITSC
// =====================================================
app.post('/api/auth/login', async (req, res) => {
  try {
    const usuario = String(req.body.usuario || '').trim();
    const password = String(req.body.password || '');
    if (!usuario || !password) {
      return res.status(400).json({
        mensaje: 'Escribe tu usuario y contraseña.'
      });
    }
    const [usuarios] = await db.query(
      `SELECT
        id_usuario,
        nombre,
        apellidos,
        correo,
        usuario,
        password,
        rol,
        estado
       FROM usuarios
       WHERE usuario = ?
       LIMIT 1`,
      [usuario]
    );
    if (usuarios.length === 0) {
      await registrarAuditoria(req, {
        usuario, accion: 'LOGIN_FALLIDO', modulo: 'AUTENTICACION',
        descripcion: 'Intento de inicio de sesión con usuario inexistente.',
        resultado: 'FALLIDO'
      });
      return res.status(401).json({
        mensaje: 'Usuario o contraseña incorrectos.'
      });
    }
    const cuenta = usuarios[0];
    if (Number(cuenta.estado) !== 1) {
      await registrarAuditoria(req, {
        usuario: cuenta.usuario, id_usuario: cuenta.id_usuario, rol: cuenta.rol,
        accion: 'LOGIN_FALLIDO', modulo: 'AUTENTICACION',
        descripcion: 'Intento de inicio de sesión con cuenta desactivada.',
        resultado: 'FALLIDO'
      });
      return res.status(403).json({
        mensaje: 'Esta cuenta se encuentra desactivada.'
      });
    }
    const passwordValida = await bcrypt.compare(
      password,
      cuenta.password
    );
    if (!passwordValida) {
      await registrarAuditoria(req, {
        usuario: cuenta.usuario, id_usuario: cuenta.id_usuario, rol: cuenta.rol,
        accion: 'LOGIN_FALLIDO', modulo: 'AUTENTICACION',
        descripcion: 'Contraseña incorrecta en intento de inicio de sesión.',
        resultado: 'FALLIDO'
      });
      return res.status(401).json({
        mensaje: 'Usuario o contraseña incorrectos.'
      });
    }
    req.session.regenerate((error) => {
      if (error) {
        console.error('Error al iniciar sesión:', error);
        return res.status(500).json({
          mensaje: 'No se pudo iniciar la sesión.'
        });
      }
      req.session.usuario = {
        id_usuario: cuenta.id_usuario,
        nombre: cuenta.nombre,
        apellidos: cuenta.apellidos,
        correo: cuenta.correo,
        usuario: cuenta.usuario,
        rol: cuenta.rol
      };
      req.session.save(async (errorGuardar) => {
        if (errorGuardar) {
          console.error('Error al guardar la sesión:', errorGuardar);
          return res.status(500).json({
            mensaje: 'No se pudo guardar la sesión.'
          });
        }
        await registrarAuditoria(req, {
          accion: 'LOGIN', modulo: 'AUTENTICACION',
          descripcion: 'Inicio de sesión exitoso.'
        });
        return res.json({
          mensaje: 'Inicio de sesión correcto.',
          usuario: req.session.usuario
        });
      });
    });
  } catch (error) {
    console.error('Error de autenticación:', error);
    res.status(500).json({
      mensaje: 'Ocurrió un error al iniciar sesión.'
    });
  }
});
app.get('/api/auth/me', (req, res) => {
  if (!req.session.usuario) {
    return res.status(401).json({
      autenticado: false,
      mensaje: 'Debes iniciar sesión.'
    });
  }
  res.json({
    autenticado: true,
    usuario: req.session.usuario
  });
});
app.post('/api/auth/logout', async (req, res) => {
  await registrarAuditoria(req, {
    accion: 'LOGOUT', modulo: 'AUTENTICACION',
    descripcion: 'Cierre de sesión.'
  });
  req.session.destroy((error) => {
    if (error) {
      console.error('Error al cerrar sesión:', error);
      return res.status(500).json({
        mensaje: 'No se pudo cerrar la sesión.'
      });
    }
    res.clearCookie('itsc.sid', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax'
    });
    res.json({
      mensaje: 'Sesión cerrada correctamente.'
    });
  });
});
// =====================================================
// SEGURIDAD Y PERMISOS POR ROL
// =====================================================
app.use('/api', (req, res, next) => {
  const usuario = req.session?.usuario;
  if (!usuario) {
    return res.status(401).json({
      mensaje: 'Debes iniciar sesión para acceder al sistema.',
      codigo: 'SESION_REQUERIDA'
    });
  }
  const rol = String(usuario.rol || '').toUpperCase();
  const metodo = req.method.toUpperCase();
  const ruta = req.path;
  const rolesPermitidos = [
    'ADMINISTRADOR',
    'RECEPCION',
    'CONSULTA'
  ];
  if (!rolesPermitidos.includes(rol)) {
    return res.status(403).json({
      mensaje: 'Tu cuenta no tiene un rol autorizado.',
      codigo: 'ROL_NO_VALIDO'
    });
  }
  if (rol === 'ADMINISTRADOR') {
    return next();
  }
  if (rol === 'CONSULTA') {
    const metodosLectura = ['GET', 'HEAD', 'OPTIONS'];
    if (!metodosLectura.includes(metodo)) {
      return res.status(403).json({
        mensaje: 'El rol CONSULTA solamente puede visualizar información.',
        codigo: 'PERMISO_DENEGADO'
      });
    }
    if (ruta.startsWith('/administracion/')) {
      return res.status(403).json({
        mensaje: 'No tienes permiso para acceder a la administración.',
        codigo: 'PERMISO_DENEGADO'
      });
    }
    const rutasConsulta = [
      '/reportes/',
      '/movimientos',
      '/estadisticas/',
      '/personas-dentro',
      '/alumnos-hoy'
    ];
    const permitida = rutasConsulta.some((prefijo) =>
      ruta.startsWith(prefijo)
    );
    if (!permitida) {
      return res.status(403).json({
        mensaje: 'No tienes permiso para consultar esta sección.',
        codigo: 'PERMISO_DENEGADO'
      });
    }
    return next();
  }
  if (rol === 'RECEPCION') {
    if (ruta.startsWith('/administracion/')) {
      return res.status(403).json({
        mensaje: 'Recepción no tiene permisos de administración.',
        codigo: 'PERMISO_DENEGADO'
      });
    }
    if (metodo === 'POST' && (
      ruta === '/movimientos' ||
      ruta === '/visitantes'
    )) {
      return next();
    }
    if (['GET', 'HEAD', 'OPTIONS'].includes(metodo)) {
      return next();
    }
    return res.status(403).json({
      mensaje: 'Recepción no tiene permiso para realizar esta operación.',
      codigo: 'PERMISO_DENEGADO'
    });
  }
  return res.status(403).json({
    mensaje: 'No tienes permiso para realizar esta operación.',
    codigo: 'PERMISO_DENEGADO'
  });
});
// =====================================================
// CONFIGURACIÓN DE CORREO PARA TUTORES
// =====================================================
async function enviarNotificacionTutor(alumno, movimiento) {
  try {
    if (
      !alumno ||
      !alumno.tutor_correo ||
      Number(alumno.tutor_notificaciones) !== 1
    ) {
      return {
        enviado: false,
        motivo: 'El alumno no tiene notificaciones activadas o correo de tutor.'
      };
    }
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
      console.error('No se configuraron las credenciales de Gmail.');
      return {
        enviado: false,
        motivo: 'No se configuró el servicio de correo.'
      };
    }
    const fecha = new Date().toLocaleString('es-MX', {
      dateStyle: 'long',
      timeStyle: 'short'
    });
    const tipo = String(movimiento || '').toUpperCase();
    const textoMovimiento =
      tipo === 'ENTRADA' ? 'ingresó a la institución' :
      tipo === 'SALIDA' ? 'salió de la institución' :
      'registró un movimiento';
    await transporter.sendMail({
      from: `"Sistema ITSC" <${process.env.GMAIL_USER}>`,
      to: alumno.tutor_correo,
      subject: `Aviso de ${tipo.toLowerCase()} - Sistema ITSC`,
      html: `
        <div style="font-family:Arial,sans-serif;color:#1f2937;max-width:600px;margin:auto">
          <h2 style="color:#075985">Notificación del Sistema ITSC</h2>
          <p>Estimado(a) tutor(a):</p>
          <p>Le informamos que el alumno
          <strong>${alumno.nombre} ${alumno.apellidos}</strong>
          ${textoMovimiento}.</p>
          <p><strong>Número de control:</strong> ${alumno.numero_control}</p>
          <p><strong>Movimiento:</strong> ${tipo}</p>
          <p><strong>Fecha y hora:</strong> ${fecha}</p>
          <hr>
          <p style="font-size:12px;color:#64748b">
            Mensaje automático del Sistema de Control de Acceso del
            Instituto Tecnológico Superior de Cintalapa.
          </p>
        </div>
      `
    });
    return { enviado: true };
  } catch (error) {
    console.error('No se pudo enviar el correo al tutor:', error);
    return {
      enviado: false,
      motivo: error.message
    };
  }
}
// =====================================================
// FUNCIONES AUXILIARES
// =====================================================
function normalizarTexto(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}
function textoSeguro(valor) {
  return String(valor ?? '').trim();
}
function numeroValido(valor) {
  if (valor === null || valor === undefined || valor === '') {
    return null;
  }
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}
 // =====================================================
// CONFIGURACIÓN DE CORREO CON GMAIL
// Las credenciales se guardan en backend/.env
// =====================================================
 const correoConfigurado = Boolean(
  process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD
);
 const transporter = correoConfigurado
  ? nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD
      }
    })
  : null;
 async function enviarNotificacionAlumno(idMovimiento) {
  if (!transporter) {
    console.warn('Notificación no enviada: faltan credenciales de Gmail en el archivo .env.');
    return { enviada: false, motivo: 'GMAIL_NO_CONFIGURADO' };
  }
   try {
    const [rows] = await db.query(
      `SELECT
         a.nombre,
         a.apellidos,
         a.numero_control,
         a.tutor_nombre,
         a.tutor_correo,
         a.tutor_notificaciones,
         m.tipo_movimiento,
         DATE_FORMAT(m.fecha_hora, '%d/%m/%Y') AS fecha,
         DATE_FORMAT(m.fecha_hora, '%H:%i:%s') AS hora
       FROM movimientos m
       INNER JOIN alumnos a
         ON m.tipo_persona = 'ESTUDIANTE'
        AND a.id_alumno = m.id_persona
       WHERE m.id_movimiento = ?
       LIMIT 1`,
      [idMovimiento]
    );
     if (rows.length === 0) {
      return { enviada: false, motivo: 'MOVIMIENTO_NO_ENCONTRADO' };
    }
     const alumno = rows[0];
     if (Number(alumno.tutor_notificaciones) !== 1) {
      return { enviada: false, motivo: 'NOTIFICACIONES_DESACTIVADAS' };
    }
     if (!alumno.tutor_correo) {
      console.warn(`Notificación omitida para ${alumno.numero_control}: el tutor no tiene correo registrado.`);
      return { enviada: false, motivo: 'TUTOR_SIN_CORREO' };
    }
     const nombreAlumno = `${alumno.nombre} ${alumno.apellidos}`.trim();
    const nombreTutor = alumno.tutor_nombre || 'tutor(a)';
    const movimiento = String(alumno.tipo_movimiento).toUpperCase();
    const movimientoTexto = movimiento === 'ENTRADA' ? 'su entrada' : 'su salida';
     const texto = [
      `Estimado(a) ${nombreTutor}:`,
      '',
      `Le informamos que el estudiante ${nombreAlumno} ha registrado ${movimientoTexto} al Instituto Tecnológico Superior de Cintalapa.`,
      '',
      `Número de control: ${alumno.numero_control}`,
      `Movimiento: ${movimiento}`,
      `Fecha: ${alumno.fecha}`,
      `Hora: ${alumno.hora}`,
      '',
      'Este mensaje fue generado automáticamente por el Sistema de Control de Acceso ITSC.'
    ].join('\n');
     await transporter.sendMail({
      from: {
        name: process.env.GMAIL_FROM_NAME || 'Sistema de Control de Acceso ITSC',
        address: process.env.GMAIL_USER
      },
      to: alumno.tutor_correo,
      subject: `Notificación de ${movimiento.toLowerCase()} al ITSC - ${nombreAlumno}`,
      text: texto
    });
     console.log(`Notificación de ${movimiento.toLowerCase()} enviada a ${alumno.tutor_correo}.`);
    return { enviada: true };
  } catch (error) {
    // Un fallo de correo nunca debe deshacer el movimiento guardado en MySQL.
    console.error('No se pudo enviar la notificación de Gmail:', error.message);
    return { enviada: false, motivo: 'ERROR_ENVIO_CORREO' };
  }
}
 /* =====================================================
    OBTENER CARRERAS PARA EL REGISTRO DE ESTUDIANTES
    ===================================================== */
 app.get('/api/carreras', async (req, res) => {
   try {
     const [carreras] = await db.query(`
       SELECT
         id_carrera,
         nombre,
         clave
       FROM carreras
       ORDER BY nombre ASC
     `);
     res.json(carreras);
   } catch (error) {
     console.error('Error al consultar carreras:', error);
     res.status(500).json({
       mensaje: 'No se pudieron consultar las carreras.',
       error: error.message
     });
   }
 });
 /* =====================================================
    REGISTRAR ESTUDIANTE MANUALMENTE
    Incluye datos y autorización del tutor
    ===================================================== */
 app.post('/api/administracion/alumnos', async (req, res) => {
   try {
     const {
       numero_control,
       nombre,
       apellidos,
       id_carrera,
       semestre,
       edad,
       grupo,
       correo,
       telefono,
       tutor_nombre,
       tutor_telefono,
      tutor_correo,
       tutor_notificaciones
     } = req.body;
     if (
       !numero_control ||
       !nombre ||
       !apellidos ||
       !id_carrera
     ) {
       return res.status(400).json({
         mensaje:
           'El número de control, nombre, apellidos y carrera son obligatorios.'
       });
     }
     const numero = String(numero_control).trim();
     const nombres = String(nombre).trim();
     const apellidosTexto = String(apellidos).trim();
     const carreraId = Number(id_carrera);
     if (!numero || !nombres || !apellidosTexto) {
       return res.status(400).json({
         mensaje: 'Completa los datos obligatorios del estudiante.'
       });
     }
     if (!Number.isInteger(carreraId) || carreraId <= 0) {
       return res.status(400).json({
         mensaje: 'La carrera seleccionada no es válida.'
       });
     }
     const nombreTutor = String(tutor_nombre || '').trim() || null;
     const telefonoTutor = String(tutor_telefono || '').trim() || null;
    const correoTutor = String(tutor_correo || '').trim().toLowerCase() || null;
     const notificacionesTutor =
       Number(tutor_notificaciones) === 1 ? 1 : 0;
     if (
       notificacionesTutor === 1 &&
       (!nombreTutor || !correoTutor)
     ) {
       return res.status(400).json({
         mensaje:
           'Para activar las notificaciones por correo, captura el nombre y el correo electrónico del tutor.'
       });
     }
     if (
      notificacionesTutor === 1 &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoTutor)
    ) {
      return res.status(400).json({
        mensaje: 'El correo electrónico del tutor no tiene un formato válido.'
      });
    }
     if (
       telefonoTutor && !/^\+?[0-9\s()-]{10,20}$/.test(telefonoTutor)
     ) {
             return res.status(400).json({
         mensaje:
           'El teléfono del tutor no tiene un formato válido. Incluye la clave del país, por ejemplo +52.'
       });
     }
     const [carreras] = await db.query(
       `SELECT id_carrera
        FROM carreras
        WHERE id_carrera = ?
        LIMIT 1`,
       [carreraId]
     );
     if (carreras.length === 0) {
       return res.status(400).json({
         mensaje: 'La carrera seleccionada no existe.'
       });
     }
     const [resultado] = await db.query(
       `INSERT INTO alumnos (
         numero_control,
         nombre,
         apellidos,
         id_carrera,
         semestre,
         edad,
         grupo,
         correo,
         telefono,
         tutor_nombre,
         tutor_telefono,
        tutor_correo,
        tutor_notificaciones
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
       [
         numero,
         nombres,
         apellidosTexto,
         carreraId,
         semestre === '' || semestre == null ? null : Number(semestre),
         edad === '' || edad == null ? null : Number(edad),
         String(grupo || '').trim() || null,
         String(correo || '').trim() || null,
         String(telefono || '').trim() || null,
         nombreTutor,
         telefonoTutor,
        correoTutor,
        notificacionesTutor
       ]
     );
     await registrarAuditoria(req, {
       accion: 'ALTA', modulo: 'ALUMNOS',
       descripcion: `Registro de estudiante ${numero}.`,
       registro_id: resultado.insertId
     });
     res.status(201).json({
       mensaje: 'Estudiante registrado correctamente.',
       id_alumno: resultado.insertId
     });
   } catch (error) {
     console.error('Error al registrar estudiante:', error);
     if (error.code === 'ER_DUP_ENTRY') {
       return res.status(409).json({
         mensaje:
           'Ya existe un estudiante con ese número de control.'
       });
     }
     res.status(500).json({
       mensaje: 'No se pudo registrar el estudiante.',
       error: error.message
     });
   }
 });
 // =====================================================
 // INICIO
 // =====================================================
 app.get('/', (req, res) => {
   res.json({
     mensaje: 'Backend del Sistema ITSC funcionando'
   });
 });
 // =====================================================
 // PRUEBA MYSQL
 // =====================================================
 app.get('/api/prueba-db', async (req, res) => {
   try {
     const [rows] = await db.query(
       'SELECT 1 AS conectado'
     );
     res.json({
       mensaje: 'Conexión con MySQL exitosa',
       resultado: rows
     });
   } catch (error) {
     console.error(
       'Error de conexión:',
       error
     );
     res.status(500).json({
       mensaje: 'Error al conectar con MySQL',
       error: error.message
     });
   }
 });
 // =====================================================
 // =====================================================
 //                     ALUMNOS
 // =====================================================
 // =====================================================
 // =====================================================
 // BUSCAR ALUMNO POR NÚMERO DE CONTROL
 // =====================================================
 // =====================================================
 //                    ALUMNOS HOY
 // =====================================================
 // =====================================================
 app.get('/api/alumnos/hoy', async (req, res) => {
   try {
     const [rows] = await db.query(
       `SELECT
         m.id_movimiento,
         m.tipo_movimiento,
         m.fecha_hora,
         a.id_alumno,
         a.numero_control,
         a.nombre,
         a.apellidos,
         c.nombre AS carrera,
         a.semestre,
         a.grupo
       FROM movimientos m
       INNER JOIN alumnos a
         ON m.id_persona = a.id_alumno
       INNER JOIN carreras c
         ON a.id_carrera = c.id_carrera
       WHERE
         m.tipo_persona = 'ESTUDIANTE'
         AND DATE(m.fecha_hora) = CURDATE()
       ORDER BY m.fecha_hora DESC`
     );
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar alumnos del día:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar los alumnos del día',
       error:
         error.message
     });
   }
 });
 // =====================================================
 app.get('/api/alumnos/:numero_control', async (req, res) => {
   try {
     const numero_control =
       String(req.params.numero_control || '').trim();
     if (!numero_control) {
       return res.status(400).json({
         mensaje:
           'Debes proporcionar un número de control'
       });
     }
     const [rows] = await db.query(
       `SELECT
         a.id_alumno,
         a.numero_control,
         a.nombre,
         a.apellidos,
         c.nombre AS carrera,
         c.clave AS clave_carrera,
         a.semestre,
         a.edad,
         a.grupo,
         a.correo,
         a.telefono,
         a.estado,
         a.tutor_nombre,
         a.tutor_telefono,
         a.tutor_correo,
        a.tutor_notificaciones
       FROM alumnos a
       INNER JOIN carreras c
         ON a.id_carrera = c.id_carrera
       WHERE a.numero_control = ?
       LIMIT 1`,
       [
         numero_control
       ]
     );
     if (rows.length === 0) {
       return res.status(404).json({
         mensaje:
           'Alumno no encontrado'
       });
     }
     if (rows[0].estado !== 1) {
       return res.status(403).json({
         mensaje:
           'El alumno se encuentra inactivo'
       });
     }
     res.json(rows[0]);
   } catch (error) {
     console.error(
       'Error al buscar alumno:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar el alumno',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // LISTAR TODOS LOS ALUMNOS
 // =====================================================
 app.get('/api/administracion/alumnos', async (req, res) => {
   try {
     const [rows] = await db.query(
       `SELECT
         a.id_alumno,
         a.numero_control,
         a.nombre,
         a.apellidos,
         a.id_carrera,
         c.nombre AS carrera,
         c.clave AS clave_carrera,
         a.semestre,
         a.edad,
         a.grupo,
         a.correo,
         a.telefono,
         a.estado,
         a.tutor_nombre,
         a.tutor_telefono,
         a.tutor_correo,
        a.tutor_notificaciones
       FROM alumnos a
       LEFT JOIN carreras c
         ON a.id_carrera = c.id_carrera
       ORDER BY
         a.apellidos ASC,
         a.nombre ASC`
     );
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar alumnos:',
       error
     );
          res.status(500).json({
       mensaje:
         'Error al consultar los alumnos',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // EDITAR ALUMNO
 // =====================================================
 app.put('/api/administracion/alumnos/:id', async (req, res) => {
   try {
     const id =
       Number(req.params.id);
     if (!id || id <= 0) {
       return res.status(400).json({
         mensaje:
           'ID de alumno no válido'
       });
     }
     const {
       numero_control,
       nombre,
       apellidos,
       id_carrera,
       semestre,
       edad,
       grupo,
       correo,
       telefono,
       estado,
       tutor_nombre,
       tutor_telefono,
      tutor_correo,
       tutor_notificaciones
     } = req.body;
     if (
       !numero_control ||
       !nombre ||
       !apellidos
     ) {
       return res.status(400).json({
         mensaje:
           'Número de control, nombre y apellidos son obligatorios'
       });
     }
     const estadoFinal =
       Number(estado) === 1 ? 1 : 0;
     const notificacionesFinal =
      Number(tutor_notificaciones) === 1 ? 1 : 0;
     const nombreTutorEdicion = String(tutor_nombre || '').trim();
    const correoTutorEdicion = String(tutor_correo || '').trim().toLowerCase();
     if (
      notificacionesFinal === 1 &&
      (!nombreTutorEdicion || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoTutorEdicion))
    ) {
      return res.status(400).json({
        mensaje: 'Para activar las notificaciones, captura el nombre y un correo válido del tutor.'
      });
    }
     const [resultado] = await db.query(
       `UPDATE alumnos
       SET
         numero_control = ?,
         nombre = ?,
         apellidos = ?,
         id_carrera = ?,
         semestre = ?,
         edad = ?,
         grupo = ?,
         correo = ?,
         telefono = ?,
         estado = ?,
         tutor_nombre = ?,
         tutor_telefono = ?,
        tutor_correo = ?,
        tutor_notificaciones = ?
       WHERE id_alumno = ?`,
       [
         String(numero_control).trim(),
         String(nombre).trim(),
         String(apellidos).trim(),
         id_carrera || null,
         semestre || null,
         edad || null,
         grupo || null,
         correo || null,
         telefono || null,
         estadoFinal,
         tutor_nombre || null,
         tutor_telefono || null,
        tutor_correo || null,
        notificacionesFinal,
         id
       ]
     );
     if (resultado.affectedRows === 0) {
       return res.status(404).json({
         mensaje:
           'Alumno no encontrado'
       });
     }
     await registrarAuditoria(req, {
       accion: 'EDICION', modulo: 'ALUMNOS',
       descripcion: `Actualización de estudiante ID ${id}.`,
       registro_id: id
     });
     res.json({
       mensaje:
         'Alumno actualizado correctamente'
     });
   } catch (error) {
     console.error(
       'Error al actualizar alumno:',
       error
     );
     if (error.code === 'ER_DUP_ENTRY') {
       return res.status(409).json({
         mensaje:
           'El número de control ya está registrado'
       });
     }
     res.status(500).json({
       mensaje:
         'Error al actualizar el alumno',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // =====================================================
 //                    DOCENTES
 // =====================================================
 // =====================================================
 // =====================================================
 // LISTAR DOCENTES
 // =====================================================
 app.get('/api/administracion/docentes', async (req, res) => {
   try {
     const [rows] = await db.query(
       `SELECT
         id_docente,
         numero_empleado,
         nombre,
         apellidos,
         departamento,
         correo,
         telefono,
         estado
       FROM docentes
       ORDER BY
         apellidos ASC,
         nombre ASC`
     );
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar docentes:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar los docentes',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // BUSCAR DOCENTE POR NÚMERO DE EMPLEADO
 // =====================================================
 /* =====================================================
    BUSCAR DOCENTES POR NÚMERO, NOMBRE O CORREO
    ===================================================== */
 app.get('/api/docentes/buscar', async (req, res) => {
   try {
     const busqueda = String(req.query.busqueda || '').trim();
     if (!busqueda) {
       return res.status(400).json({
         mensaje: 'Escribe un número de empleado, nombre o correo.'
       });
     }
     const texto = `%${busqueda}%`;
     const [docentes] = await db.query(
       `SELECT
         id_docente,
         numero_empleado,
         nombre,
         apellidos,
         correo,
         telefono,
         estado
       FROM docentes
       WHERE
         numero_empleado LIKE ?
         OR nombre LIKE ?
         OR apellidos LIKE ?
         OR correo LIKE ?
         OR CONCAT(nombre, ' ', apellidos) LIKE ?
       ORDER BY nombre ASC, apellidos ASC
       LIMIT 20`,
       [texto, texto, texto, texto, texto]
     );
     res.json(docentes);
   } catch (error) {
     console.error('Error al buscar docentes:', error);
     res.status(500).json({
       mensaje: 'Error al buscar docentes.',
       error: error.message
     });
   }
 });
 // =====================================================
 // EDITAR DOCENTE
 // =====================================================
 app.put('/api/administracion/docentes/:id', async (req, res) => {
   try {
     const id =
       Number(req.params.id);
     if (!id || id <= 0) {
       return res.status(400).json({
         mensaje:
           'ID de docente no válido'
       });
     }
     const {
       numero_empleado,
       nombre,
       apellidos,
       departamento,
       correo,
       telefono,
       estado
     } = req.body;
     if (
       !nombre ||
       !apellidos
     ) {
       return res.status(400).json({
         mensaje:
           'Nombre y apellidos son obligatorios'
       });
     }
     const estadoFinal =
       Number(estado) === 1 ? 1 : 0;
     const [resultado] = await db.query(
       `UPDATE docentes
       SET
         numero_empleado = ?,
         nombre = ?,
         apellidos = ?,
         departamento = ?,
         correo = ?,
                  telefono = ?,
         estado = ?
       WHERE id_docente = ?`,
       [
         numero_empleado || null,
         String(nombre).trim(),
         String(apellidos).trim(),
         departamento || null,
         correo || null,
         telefono || null,
         estadoFinal,
         id
       ]
     );
     if (resultado.affectedRows === 0) {
       return res.status(404).json({
         mensaje:
           'Docente no encontrado'
       });
     }
     await registrarAuditoria(req, {
       accion: 'EDICION', modulo: 'DOCENTES',
       descripcion: `Actualización de docente ID ${id}.`,
       registro_id: id
     });
     res.json({
       mensaje:
         'Docente actualizado correctamente'
     });
   } catch (error) {
     console.error(
       'Error al actualizar docente:',
       error
     );
     if (error.code === 'ER_DUP_ENTRY') {
       return res.status(409).json({
         mensaje:
           'El número de empleado ya está registrado'
       });
     }
     res.status(500).json({
       mensaje:
         'Error al actualizar el docente',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // =====================================================
 //                 ADMINISTRATIVOS
 // =====================================================
 // =====================================================
 // =====================================================
 // LISTAR ADMINISTRATIVOS
 // =====================================================
 app.post('/api/administrativos', async (req, res) => {
  try {
    const numero_empleado = String(req.body?.numero_empleado || '').trim();
    const nombre = String(req.body?.nombre || '').trim();
    const apellidos = String(req.body?.apellidos || '').trim();
    const departamento = String(req.body?.departamento || '').trim();
    const puesto = String(req.body?.puesto || '').trim();
    const correo = String(req.body?.correo || '').trim();
    const telefono = String(req.body?.telefono || '').trim();
    if (!numero_empleado || !nombre || !apellidos) {
      return res.status(400).json({
        mensaje: 'El número de empleado, nombre y apellidos son obligatorios.'
      });
    }
    const [resultado] = await db.query(
      `INSERT INTO administrativos
        (numero_empleado, nombre, apellidos, departamento, puesto, correo, telefono, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [numero_empleado, nombre, apellidos, departamento || null, puesto || null, correo || null, telefono || null]
    );
    await registrarAuditoria(req, {
      accion: 'ALTA', modulo: 'ADMINISTRATIVOS',
      descripcion: `Registro de administrativo ${numero_empleado}.`,
      registro_id: resultado.insertId
    });
    return res.status(201).json({
      mensaje: 'Administrativo registrado correctamente.',
      id_administrativo: resultado.insertId
    });
  } catch (error) {
    console.error('Error al registrar administrativo:', error.message || error);
    return res.status(500).json({
      mensaje: 'No se pudo registrar el administrativo.',
      error: error.message
    });
  }
});
/* =====================================================
   BUSCAR PERSONAL ADMINISTRATIVO
   Por número de empleado, nombre, apellidos o correo
   ===================================================== */
app.get('/api/administrativos/buscar', async (req, res) => {
  try {
    const busqueda = String(req.query.busqueda || '').trim();
    if (!busqueda) {
      return res.json([]);
    }
    const termino = `%${busqueda}%`;
    const [rows] = await db.query(
      `SELECT
        id_administrativo,
        numero_empleado,
        nombre,
        apellidos,
        departamento,
        puesto,
        correo,
        telefono,
        estado
      FROM administrativos
      WHERE
        numero_empleado LIKE ?
        OR nombre LIKE ?
        OR apellidos LIKE ?
        OR CONCAT(nombre, ' ', apellidos) LIKE ?
        OR correo LIKE ?
      ORDER BY apellidos ASC, nombre ASC
      LIMIT 50`,
      [termino, termino, termino, termino, termino]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error al buscar administrativos:', error);
    return res.status(500).json({
      mensaje: 'Error al buscar personal administrativo.',
      error: error.message
    });
  }
});
app.get('/api/administracion/administrativos', async (req, res) => {
   try {
     const [rows] = await db.query(
       `SELECT
         id_administrativo,
         numero_empleado,
         nombre,
         apellidos,
         departamento,
         puesto,
         correo,
         telefono,
         estado
       FROM administrativos
       ORDER BY
         apellidos ASC,
         nombre ASC`
     );
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar administrativos:',
       error.message || error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar los administrativos',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // BUSCAR ADMINISTRATIVO
 // =====================================================
 app.get('/api/administracion/administrativos/buscar/:numero_empleado', async (req, res) => {
   try {
     const numero_empleado =
       String(req.params.numero_empleado || '').trim();
     if (!numero_empleado) {
       return res.status(400).json({
         mensaje:
           'Debes proporcionar un número de empleado'
       });
     }
     const [rows] = await db.query(
       `SELECT
         id_administrativo,
         numero_empleado,
         nombre,
         apellidos,
         departamento,
         puesto,
         correo,
         telefono,
         estado
       FROM administrativos
       WHERE numero_empleado = ?
       LIMIT 1`,
       [
         numero_empleado
       ]
     );
     if (rows.length === 0) {
       return res.status(404).json({
         mensaje:
           'Administrativo no encontrado'
       });
     }
     res.json(rows[0]);
   } catch (error) {
     console.error(
       'Error al buscar administrativo:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al buscar el administrativo',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // EDITAR ADMINISTRATIVO
 // =====================================================
 app.put('/api/administracion/administrativos/:id', async (req, res) => {
   try {
     const id =
       Number(req.params.id);
     if (!id || id <= 0) {
       return res.status(400).json({
         mensaje:
           'ID de administrativo no válido'
       });
     }
     const {
       numero_empleado,
       nombre,
       apellidos,
       departamento,
       puesto,
       correo,
       telefono,
       estado
     } = req.body;
     if (
       !nombre ||
       !apellidos
     ) {
       return res.status(400).json({
         mensaje:
           'Nombre y apellidos son obligatorios'
       });
     }
     const estadoFinal =
       Number(estado) === 1 ? 1 : 0;
     const [resultado] = await db.query(
       `UPDATE administrativos
       SET
         numero_empleado = ?,
         nombre = ?,
         apellidos = ?,
         departamento = ?,
         puesto = ?,
         correo = ?,
         telefono = ?,
         estado = ?
       WHERE id_administrativo = ?`,
       [
         numero_empleado || null,
         String(nombre).trim(),
         String(apellidos).trim(),
         departamento || null,
                  puesto || null,
         correo || null,
         telefono || null,
         estadoFinal,
         id
       ]
     );
     if (resultado.affectedRows === 0) {
       return res.status(404).json({
         mensaje:
           'Administrativo no encontrado'
       });
     }
     res.json({
       mensaje:
         'Administrativo actualizado correctamente'
     });
   } catch (error) {
     console.error(
       'Error al actualizar administrativo:',
       error
     );
     if (error.code === 'ER_DUP_ENTRY') {
       return res.status(409).json({
         mensaje:
           'El número de empleado ya está registrado'
       });
     }
     res.status(500).json({
       mensaje:
         'Error al actualizar el administrativo',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // =====================================================
 //                    VISITANTES
 // =====================================================
 // =====================================================
 // =====================================================
 // LISTAR VISITANTES
 // =====================================================
 app.post('/api/visitantes', async (req, res) => {
  try {
    const nombre = String(req.body?.nombre || '').trim();
    const apellidos = String(req.body?.apellidos || '').trim();
    const departamento_visitar = String(req.body?.departamento_visitar || '').trim();
    const persona_visitar = String(req.body?.persona_visitar || '').trim();
    const asunto = String(req.body?.asunto || '').trim();
    const telefono = String(req.body?.telefono || '').trim();
    const institucion_procedencia = String(req.body?.institucion_procedencia || '').trim();
    if (!nombre || !apellidos || !departamento_visitar || !persona_visitar || !asunto) {
      return res.status(400).json({
        mensaje: 'Completa nombre, apellidos, departamento a visitar, persona a visitar y asunto.'
      });
    }
    const [resultado] = await db.query(
      `INSERT INTO visitantes
        (nombre, apellidos, departamento_visitar, persona_visitar, asunto, telefono, institucion_procedencia)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [nombre, apellidos, departamento_visitar, persona_visitar, asunto, telefono || null, institucion_procedencia || null]
    );
    await registrarAuditoria(req, {
      accion: 'ALTA', modulo: 'VISITANTES',
      descripcion: `Registro de visitante ${nombre} ${apellidos}.`,
      registro_id: resultado.insertId
    });
    return res.status(201).json({
      mensaje: 'Visitante registrado correctamente.',
      id_visitante: resultado.insertId
    });
  } catch (error) {
    console.error('Error al registrar visitante:', error.message || error);
    return res.status(500).json({
      mensaje: 'No se pudo registrar el visitante.',
      error: error.message
    });
  }
});
app.get('/api/administracion/visitantes', async (req, res) => {
   try {
     const [rows] = await db.query(
       `SELECT
         id_visitante,
         nombre,
         apellidos,
         departamento_visitar,
         persona_visitar,
         asunto,
         telefono,
         institucion_procedencia
       FROM visitantes
       ORDER BY
         apellidos ASC,
         nombre ASC`
     );
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar visitantes:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar los visitantes',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // BUSCAR VISITANTE POR ID
 // =====================================================
app.get('/api/visitantes/buscar', async (req, res) => {
  try {
    const busqueda = String(req.query.busqueda || '').trim();
    if (!busqueda) {
      return res.json([]);
    }
    const termino = `%${busqueda}%`;
    const [visitantes] = await db.query(
      `SELECT
        id_visitante,
        nombre,
        apellidos,
        departamento_visitar,
        persona_visitar,
        asunto,
        telefono,
        institucion_procedencia
      FROM visitantes
      WHERE
        nombre LIKE ?
        OR apellidos LIKE ?
        OR CONCAT(nombre, ' ', apellidos) LIKE ?
        OR telefono LIKE ?
        OR institucion_procedencia LIKE ?
      ORDER BY id_visitante DESC
      LIMIT 50`,
      [termino, termino, termino, termino, termino]
    );
    return res.json(visitantes);
  } catch (error) {
    console.error('Error al buscar visitantes:', error);
    return res.status(500).json({
      mensaje: 'Error al buscar visitantes.',
      detalle: error.message
    });
  }
});
 app.get('/api/administracion/visitantes/buscar/:id', async (req, res) => {
   try {
     const id =
       Number(req.params.id);
     if (!id || id <= 0) {
       return res.status(400).json({
         mensaje:
           'ID de visitante no válido'
       });
     }
     const [rows] = await db.query(
       `SELECT
         id_visitante,
         nombre,
         apellidos,
         departamento_visitar,
         persona_visitar,
         asunto,
         telefono,
         institucion_procedencia
       FROM visitantes
       WHERE id_visitante = ?
       LIMIT 1`,
       [
         id
       ]
     );
     if (rows.length === 0) {
       return res.status(404).json({
         mensaje:
           'Visitante no encontrado'
       });
     }
     res.json(rows[0]);
   } catch (error) {
     console.error(
       'Error al buscar visitante:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al buscar el visitante',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // EDITAR VISITANTE
 // =====================================================
 app.put('/api/administracion/visitantes/:id', async (req, res) => {
   try {
     const id =
       Number(req.params.id);
     if (!id || id <= 0) {
       return res.status(400).json({
         mensaje:
           'ID de visitante no válido'
       });
     }
     const {
       nombre,
       apellidos,
       departamento_visitar,
       persona_visitar,
       asunto,
       telefono,
       institucion_procedencia
     } = req.body;
     if (
       !nombre ||
       !apellidos
     ) {
       return res.status(400).json({
         mensaje:
           'Nombre y apellidos son obligatorios'
       });
     }
     const [resultado] = await db.query(
       `UPDATE visitantes
       SET
         nombre = ?,
         apellidos = ?,
         departamento_visitar = ?,
         persona_visitar = ?,
         asunto = ?,
         telefono = ?,
         institucion_procedencia = ?
       WHERE id_visitante = ?`,
       [
         String(nombre).trim(),
         String(apellidos).trim(),
         departamento_visitar || null,
         persona_visitar || null,
         asunto || null,
         telefono || null,
         institucion_procedencia || null,
         id
       ]
     );
     if (resultado.affectedRows === 0) {
       return res.status(404).json({
         mensaje:
           'Visitante no encontrado'
       });
     }
     res.json({
       mensaje:
         'Visitante actualizado correctamente'
     });
   } catch (error) {
     console.error(
       'Error al actualizar visitante:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al actualizar el visitante',
         error:
         error.message
     });
   }
 });
 // =====================================================
 // =====================================================
 //                    MOVIMIENTOS
 // =====================================================
 // =====================================================
 // =====================================================
 // OBTENER ÚLTIMO MOVIMIENTO
 // =====================================================
 async function obtenerUltimoMovimiento(
   tipo_persona,
     id_persona
 ) {
   const [rows] = await db.query(
     `SELECT
       id_movimiento,
       tipo_persona,
       id_persona,
       tipo_movimiento,
       fecha_hora
     FROM movimientos
     WHERE
       tipo_persona = ?
       AND id_persona = ?
     ORDER BY
       fecha_hora DESC,
       id_movimiento DESC
     LIMIT 1`,
     [
       tipo_persona,
       id_persona
     ]
   );
   return rows.length > 0
     ? rows[0]
     : null;
 }
 // =====================================================
 // REGISTRAR MOVIMIENTO
 // =====================================================
 
app.post('/api/movimientos', async (req, res) => {
  try {
    const {
      tipo_persona,
      id_persona,
      tipo_movimiento
    } = req.body;

    if (
      !tipo_persona ||
      !id_persona ||
      !tipo_movimiento
    ) {
      return res.status(400).json({
        mensaje: 'Faltan datos para registrar el movimiento'
      });
    }

    const tiposPersona = [
      'ESTUDIANTE',
      'DOCENTE',
      'ADMINISTRATIVO',
      'VISITANTE'
    ];

    const tiposMovimiento = [
      'ENTRADA',
      'SALIDA'
    ];

    if (!tiposPersona.includes(tipo_persona)) {
      return res.status(400).json({
        mensaje: 'Tipo de persona no válido'
      });
    }

    if (!tiposMovimiento.includes(tipo_movimiento)) {
      return res.status(400).json({
        mensaje: 'Tipo de movimiento no válido'
      });
    }

    const ultimoMovimiento =
      await obtenerUltimoMovimiento(
        tipo_persona,
        id_persona
      );

    // NO PERMITIR DOS ENTRADAS O DOS SALIDAS SEGUIDAS
    if (
      ultimoMovimiento &&
      ultimoMovimiento.tipo_movimiento === tipo_movimiento
    ) {
      return res.status(409).json({
        mensaje:
          `No se puede registrar ${tipo_movimiento.toLowerCase()} porque el último movimiento también fue ${tipo_movimiento.toLowerCase()}.`,
        ultimo_movimiento: ultimoMovimiento
      });
    }

    // INSERTAR MOVIMIENTO
    const [resultado] = await db.query(
      `INSERT INTO movimientos
      (
        tipo_persona,
        id_persona,
        tipo_movimiento
      )
      VALUES (?, ?, ?)`,
      [
        tipo_persona,
        id_persona,
        tipo_movimiento
      ]
    );

    // AUDITORÍA DEL MOVIMIENTO
    await registrarAuditoria(req, {
      accion: tipo_movimiento,
      modulo: 'MOVIMIENTOS',
      descripcion:
        `Registro de ${tipo_movimiento.toLowerCase()} de ${tipo_persona.toLowerCase()}.`,
      registro_id: resultado.insertId,
      resultado: 'EXITOSO'
    });

    // NOTIFICACIÓN AL TUTOR
    const notificacion =
      tipo_persona === 'ESTUDIANTE'
        ? await enviarNotificacionAlumno(resultado.insertId)
        : {
            enviada: false,
            motivo: 'TIPO_PERSONA_NO_NOTIFICABLE'
          };

    res.status(201).json({
      mensaje:
        `${tipo_movimiento} registrada correctamente`,
      notificacion,
      id_movimiento: resultado.insertId,
      tipo_persona,
      id_persona,
      tipo_movimiento,
      fecha_hora: new Date()
    });

  } catch (error) {
    console.error(
      'Error al registrar movimiento:',
      error
    );

    res.status(500).json({
      mensaje: 'Error al registrar el movimiento',
      error: error.message
    });
  }
});

 // =====================================================
 // =====================================================
 //              MOVIMIENTOS DEL DÍA
 // =====================================================
 // =====================================================
 // =====================================================
 // TODOS LOS MOVIMIENTOS DEL DÍA
 // =====================================================
 app.get('/api/movimientos/hoy', async (req, res) => {
   try {
     const [rows] = await db.query(
       `SELECT
         id_movimiento,
         tipo_persona,
         id_persona,
         tipo_movimiento,
         fecha_hora
       FROM movimientos
       WHERE DATE(fecha_hora) = CURDATE()
       ORDER BY fecha_hora DESC`
     );
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar movimientos del día:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar los movimientos del día',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // MOVIMIENTOS DE UN TIPO DE PERSONA
 // =====================================================
 app.get('/api/movimientos/hoy/:tipo_persona', async (req, res) => {
   try {
     const tipo_persona =
       String(req.params.tipo_persona || '')
         .trim()
         .toUpperCase();
     const tiposPermitidos = [
       'ESTUDIANTE',
       'DOCENTE',
       'ADMINISTRATIVO',
       'VISITANTE'
     ];
     if (!tiposPermitidos.includes(tipo_persona)) {
       return res.status(400).json({
         mensaje:
           'Tipo de persona no válido'
       });
     }
     const [rows] = await db.query(
       `SELECT
         id_movimiento,
         tipo_persona,
         id_persona,
         tipo_movimiento,
         fecha_hora
       FROM movimientos
       WHERE
         tipo_persona = ?
         AND DATE(fecha_hora) = CURDATE()
       ORDER BY fecha_hora DESC`,
       [
         tipo_persona
       ]
     );
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar movimientos:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar movimientos',
       error:
         error.message
     });
   }
 });
 // =====================================================
 // =====================================================
 //            PERSONAS ACTUALMENTE DENTRO
 // =====================================================
 // =====================================================
 app.get('/api/personas-dentro', async (req, res) => {
   try {
     const [rows] = await db.query(`
       /* =====================================================
          ESTUDIANTES
          ===================================================== */
       SELECT
         m.id_movimiento,
         m.tipo_persona,
         m.id_persona,
         m.tipo_movimiento,
         m.fecha_hora,
         CONCAT(
           a.nombre,
           ' ',
           a.apellidos
         ) AS nombre
       FROM movimientos m
       INNER JOIN alumnos a
         ON a.id_alumno = m.id_persona
       WHERE
         m.tipo_persona = 'ESTUDIANTE'
                  AND m.tipo_movimiento = 'ENTRADA'
         AND NOT EXISTS (
           SELECT 1
           FROM movimientos s
           WHERE
             s.tipo_persona = m.tipo_persona
             AND s.id_persona = m.id_persona
             AND s.tipo_movimiento = 'SALIDA'
             AND (
               s.fecha_hora > m.fecha_hora
               OR (
                 s.fecha_hora = m.fecha_hora
                 AND s.id_movimiento > m.id_movimiento
               )
             )
         )
       UNION ALL
       /* =====================================================
          DOCENTES
          ===================================================== */
       SELECT
         m.id_movimiento,
         m.tipo_persona,
         m.id_persona,
         m.tipo_movimiento,
         m.fecha_hora,
         CONCAT(
           d.nombre,
           ' ',
           d.apellidos
         ) AS nombre
       FROM movimientos m
       INNER JOIN docentes d
         ON d.id_docente = m.id_persona
       WHERE
         m.tipo_persona = 'DOCENTE'
         AND m.tipo_movimiento = 'ENTRADA'
         AND NOT EXISTS (
           SELECT 1
           FROM movimientos s
           WHERE
             s.tipo_persona = m.tipo_persona
             AND s.id_persona = m.id_persona
             AND s.tipo_movimiento = 'SALIDA'
             AND (
               s.fecha_hora > m.fecha_hora
               OR (
                 s.fecha_hora = m.fecha_hora
                 AND s.id_movimiento > m.id_movimiento
               )
             )
         )
       UNION ALL
       /* =====================================================
          ADMINISTRATIVOS
          ===================================================== */
       SELECT
         m.id_movimiento,
         m.tipo_persona,
         m.id_persona,
         m.tipo_movimiento,
         m.fecha_hora,
         CONCAT(
           ad.nombre,
           ' ',
           ad.apellidos
         ) AS nombre
       FROM movimientos m
       INNER JOIN administrativos ad
         ON ad.id_administrativo = m.id_persona
       WHERE
         m.tipo_persona = 'ADMINISTRATIVO'
         AND m.tipo_movimiento = 'ENTRADA'
         AND NOT EXISTS (
           SELECT 1
           FROM movimientos s
           WHERE
             s.tipo_persona = m.tipo_persona
             AND s.id_persona = m.id_persona
             AND s.tipo_movimiento = 'SALIDA'
             AND (
               s.fecha_hora > m.fecha_hora
               OR (
                 s.fecha_hora = m.fecha_hora
                 AND s.id_movimiento > m.id_movimiento
               )
             )
         )
       UNION ALL
       /* =====================================================
          VISITANTES
          ===================================================== */
       SELECT
         m.id_movimiento,
         m.tipo_persona,
         m.id_persona,
         m.tipo_movimiento,
         m.fecha_hora,
         CONCAT(
           v.nombre,
           ' ',
           v.apellidos
         ) AS nombre
       FROM movimientos m
       INNER JOIN visitantes v
         ON v.id_visitante = m.id_persona
       WHERE
         m.tipo_persona = 'VISITANTE'
         AND m.tipo_movimiento = 'ENTRADA'
         AND NOT EXISTS (
           SELECT 1
           FROM movimientos s
           WHERE
             s.tipo_persona = m.tipo_persona
             AND s.id_persona = m.id_persona
             AND s.tipo_movimiento = 'SALIDA'
             AND (
               s.fecha_hora > m.fecha_hora
               OR (
                 s.fecha_hora = m.fecha_hora
                 AND s.id_movimiento > m.id_movimiento
               )
             )
         )
       ORDER BY fecha_hora DESC
     `);
     res.json(rows);
   } catch (error) {
     console.error(
       'Error al consultar personas dentro:',
       error
     );
     res.status(500).json({
       mensaje:
         'Error al consultar las personas dentro del ITSC',
       error:
         error.message
     });
   }
 });
 // =====================================================
// CONSULTAS Y REPORTES DE MOVIMIENTOS
// GET /api/reportes/movimientos
// =====================================================
 app.get('/api/reportes/movimientos', async (req, res) => {
  try {
    const {
      periodo: periodoOriginal = 'DIA',
      fecha,
      mes,
      anio,
      semestre,
      desde,
      hasta,
      tipo_persona: tipoPersonaOriginal = 'TODOS',
      tipo_movimiento: tipoMovimientoOriginal = 'TODOS',
      carrera: carreraOriginal = 'TODAS',
      semestre_alumno: semestreAlumnoOriginal = 'TODOS',
      hora_desde: horaDesdeOriginal = '',
      hora_hasta: horaHastaOriginal = '',
      busqueda = ''
    } = req.query;
     // Normalizar valores enviados por Angular.
    const normalizar = valor =>
      String(valor ?? '')
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase();
     const periodoTexto = normalizar(periodoOriginal);
     const equivalenciasPeriodo = {
      DIA: 'DIA',
      DIARIO: 'DIA',
      DAY: 'DIA',
      MES: 'MES',
      MENSUAL: 'MES',
      MONTH: 'MES',
      SEMESTRE: 'SEMESTRE',
      SEMESTRAL: 'SEMESTRE',
      RANGO: 'RANGO',
      RANGO_FECHAS: 'RANGO',
      PERSONALIZADO: 'RANGO'
    };
     const periodo = equivalenciasPeriodo[periodoTexto];
     if (!periodo) {
      return res.status(400).json({
        mensaje: 'El periodo seleccionado no es válido.',
        periodo_recibido: periodoOriginal,
        periodos_permitidos: [
          'DIA',
          'MES',
          'SEMESTRE',
          'RANGO'
        ]
      });
    }
     // Validar fechas reales en formato YYYY-MM-DD.
    const fechaValida = valor => {
      if (
        typeof valor !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(valor)
      ) {
        return false;
      }
       const [year, month, day] = valor.split('-').map(Number);
      const fechaUTC = new Date(Date.UTC(year, month - 1, day));
       return (
        fechaUTC.getUTCFullYear() === year &&
        fechaUTC.getUTCMonth() === month - 1 &&
        fechaUTC.getUTCDate() === day
      );
    };
     const siguienteDia = valor => {
      const [year, month, day] = valor.split('-').map(Number);
      const fechaUTC = new Date(
        Date.UTC(year, month - 1, day + 1)
      );
       return [
        fechaUTC.getUTCFullYear(),
        String(fechaUTC.getUTCMonth() + 1).padStart(2, '0'),
        String(fechaUTC.getUTCDate()).padStart(2, '0')
      ].join('-');
    };
     let fechaDesde;
    let fechaHasta;
     if (periodo === 'DIA') {
      if (!fechaValida(fecha)) {
        return res.status(400).json({
          mensaje: 'Selecciona una fecha válida para el reporte diario.',
          fecha_recibida: fecha ?? null
        });
      }
       fechaDesde = fecha;
      fechaHasta = siguienteDia(fecha);
     } else if (periodo === 'MES') {
      if (
        typeof mes !== 'string' ||
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)
      ) {
        return res.status(400).json({
          mensaje: 'Selecciona un mes válido.'
        });
      }
       const [year, month] = mes.split('-').map(Number);
       fechaDesde = `${mes}-01`;
       fechaHasta = [
        month === 12 ? year + 1 : year,
        String(month === 12 ? 1 : month + 1).padStart(2, '0'),
        '01'
      ].join('-');
          } else if (periodo === 'SEMESTRE') {
      const year = Number(anio);
      const sem = String(semestre);
       if (
        !Number.isInteger(year) ||
        year < 2000 ||
        year > 2100 ||
        !['1', '2'].includes(sem)
      ) {
        return res.status(400).json({
          mensaje: 'Selecciona un año y semestre válidos.'
        });
      }
       fechaDesde = sem === '1'
        ? `${year}-01-01`
        : `${year}-07-01`;
       fechaHasta = sem === '1'
        ? `${year}-07-01`
        : `${year + 1}-01-01`;
     } else {
      if (
        !fechaValida(desde) ||
        !fechaValida(hasta) ||
        desde > hasta
      ) {
        return res.status(400).json({
          mensaje: 'Selecciona un rango de fechas válido.'
        });
      }
       fechaDesde = desde;
      fechaHasta = siguienteDia(hasta);
    }
     const condiciones = [
      'm.fecha_hora >= ? AND m.fecha_hora < ?'
    ];
     const valores = [
      `${fechaDesde} 00:00:00`,
      `${fechaHasta} 00:00:00`
    ];
     // Filtro por tipo de persona.
    const tipoPersona = normalizar(tipoPersonaOriginal);
     const tiposPermitidos = [
      'ESTUDIANTE',
      'DOCENTE',
      'ADMINISTRATIVO',
      'VISITANTE'
    ];
     if (tipoPersona !== 'TODOS') {
      if (!tiposPermitidos.includes(tipoPersona)) {
        return res.status(400).json({
          mensaje: 'Tipo de persona no válido.',
          tipo_persona_recibido: tipoPersonaOriginal
        });
      }
       condiciones.push('m.tipo_persona = ?');
      valores.push(tipoPersona);
    }
     // Filtro por entrada o salida.
    const tipoMovimiento = normalizar(tipoMovimientoOriginal);
     if (tipoMovimiento !== 'TODOS') {
      if (!['ENTRADA', 'SALIDA'].includes(tipoMovimiento)) {
        return res.status(400).json({
          mensaje: 'Tipo de movimiento no válido.'
        });
      }
       condiciones.push('m.tipo_movimiento = ?');
      valores.push(tipoMovimiento);
    }
     // Filtro por carrera.
    const carrera = String(carreraOriginal ?? '').trim();
     if (normalizar(carrera) !== 'TODAS') {
      condiciones.push(`
        m.tipo_persona = 'ESTUDIANTE'
        AND (c.clave = ? OR c.nombre = ?)
      `);
       valores.push(carrera, carrera);
    }
     // Filtro opcional por semestre cursado del estudiante (1 a 12).
    const semestreAlumno = String(semestreAlumnoOriginal ?? 'TODOS').trim().toUpperCase();
    if (semestreAlumno !== 'TODOS' && semestreAlumno !== '') {
      const semestreNumero = Number(semestreAlumno);
      if (!Number.isInteger(semestreNumero) || semestreNumero < 1 || semestreNumero > 12) {
        return res.status(400).json({ mensaje: 'Selecciona un semestre de estudiante válido (1 a 12).' });
      }
      condiciones.push("m.tipo_persona = 'ESTUDIANTE' AND a.semestre = ?");
      valores.push(semestreNumero);
    }
    // Filtro opcional por hora local del movimiento.
    const horaDesde = String(horaDesdeOriginal ?? '').trim();
    const horaHasta = String(horaHastaOriginal ?? '').trim();
    const horaValida = valor => /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
    if (horaDesde && !horaValida(horaDesde)) {
      return res.status(400).json({ mensaje: 'La hora inicial debe tener formato HH:MM.' });
    }
    if (horaHasta && !horaValida(horaHasta)) {
      return res.status(400).json({ mensaje: 'La hora final debe tener formato HH:MM.' });
    }
    if (horaDesde && horaHasta && horaDesde > horaHasta) {
      return res.status(400).json({ mensaje: 'La hora inicial no puede ser posterior a la hora final.' });
    }
    if (horaDesde) {
      condiciones.push('TIME(m.fecha_hora) >= ?');
      valores.push(`${horaDesde}:00`);
    }
    if (horaHasta) {
      condiciones.push('TIME(m.fecha_hora) <= ?');
      valores.push(`${horaHasta}:59`);
    }
    // Búsqueda por nombre, número de control,
    // número de empleado o ID de visitante.
    const termino = String(busqueda ?? '').trim();
     if (termino) {
      const like = `%${termino}%`;
       condiciones.push(`(
        CONCAT_WS(' ', a.nombre, a.apellidos) LIKE ?
        OR a.numero_control LIKE ?
        OR CONCAT_WS(' ', d.nombre, d.apellidos) LIKE ?
        OR d.numero_empleado LIKE ?
        OR CONCAT_WS(' ', ad.nombre, ad.apellidos) LIKE ?
        OR ad.numero_empleado LIKE ?
        OR CONCAT_WS(' ', v.nombre, v.apellidos) LIKE ?
        OR CAST(v.id_visitante AS CHAR) LIKE ?
      )`);
       valores.push(
        like, like, like, like,
        like, like, like, like
      );
    }
     const where = `WHERE ${condiciones.join(' AND ')}`;
     const joins = `
      FROM movimientos m
       LEFT JOIN alumnos a
        ON m.tipo_persona = 'ESTUDIANTE'
        AND a.id_alumno = m.id_persona
       LEFT JOIN carreras c
        ON a.id_carrera = c.id_carrera
       LEFT JOIN docentes d
        ON m.tipo_persona = 'DOCENTE'
        AND d.id_docente = m.id_persona
       LEFT JOIN administrativos ad
        ON m.tipo_persona = 'ADMINISTRATIVO'
        AND ad.id_administrativo = m.id_persona
       LEFT JOIN visitantes v
        ON m.tipo_persona = 'VISITANTE'
        AND v.id_visitante = m.id_persona
    `;
     // Total real de coincidencias, aunque se devuelvan
    // como máximo 1000 filas por consulta.
    const [countRows] = await db.query(
      `SELECT COUNT(*) AS total ${joins} ${where}`,
      valores
    );
     const [registros] = await db.query(`
      SELECT
        m.id_movimiento,
        m.tipo_persona,
        m.tipo_movimiento,
        m.fecha_hora,
         COALESCE(
          CASE m.tipo_persona
            WHEN 'ESTUDIANTE'
              THEN CONCAT_WS(' ', a.nombre, a.apellidos)
            WHEN 'DOCENTE'
              THEN CONCAT_WS(' ', d.nombre, d.apellidos)
            WHEN 'ADMINISTRATIVO'
              THEN CONCAT_WS(' ', ad.nombre, ad.apellidos)
            WHEN 'VISITANTE'
              THEN CONCAT_WS(' ', v.nombre, v.apellidos)
          END,
          CONCAT('Persona no disponible (ID ', m.id_persona, ')')
        ) AS nombre_completo,
         CASE m.tipo_persona
          WHEN 'ESTUDIANTE' THEN a.numero_control
          WHEN 'DOCENTE' THEN d.numero_empleado
          WHEN 'ADMINISTRATIVO' THEN ad.numero_empleado
          WHEN 'VISITANTE' THEN CAST(v.id_visitante AS CHAR)
        END AS identificador,
         c.nombre AS carrera,
        a.semestre,
        a.grupo
       ${joins}
      ${where}
       ORDER BY m.fecha_hora DESC, m.id_movimiento DESC
      LIMIT 1000
    `, valores);
     res.json({
      total: Number(countRows[0]?.total || 0),
      limite: 1000,
      registros,
      filtros: {
        periodo,
        fecha_desde: fechaDesde,
        fecha_hasta: siguienteDia(fechaHasta) === fechaHasta
          ? fechaHasta
          : siguienteDia(fechaHasta),
        tipo_persona: tipoPersona,
        tipo_movimiento: tipoMovimiento,
        carrera,
        busqueda: termino
      }
    });
   } catch (error) {
    console.error('Error en consultas y reportes:', error);
     res.status(500).json({
      mensaje: 'No se pudieron consultar los reportes.',
      error: error.message
    });
  }
});
 // =====================================================
// ESTADISTICAS E HISTORIAL DE ACCESOS
// GET /api/estadisticas/accesos
// =====================================================
 app.get('/api/estadisticas/accesos', async (req, res) => {
  try {
    const [resumenRows] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN tipo_movimiento = 'ENTRADA' THEN 1 ELSE 0 END), 0) AS entradasHoy,
        COALESCE(SUM(CASE WHEN tipo_movimiento = 'SALIDA' THEN 1 ELSE 0 END), 0) AS salidasHoy,
        COUNT(*) AS movimientosHoy
      FROM movimientos
      WHERE fecha_hora >= CURDATE()
        AND fecha_hora < CURDATE() + INTERVAL 1 DAY
    `);
     const [dentroRows] = await db.query(`
      SELECT COUNT(*) AS personasDentro
      FROM movimientos m
      WHERE m.tipo_movimiento = 'ENTRADA'
        AND NOT EXISTS (
          SELECT 1
          FROM movimientos posterior
          WHERE posterior.tipo_persona = m.tipo_persona
            AND posterior.id_persona = m.id_persona
            AND (
              posterior.fecha_hora > m.fecha_hora
              OR (
                posterior.fecha_hora = m.fecha_hora
                AND posterior.id_movimiento > m.id_movimiento
              )
            )
        )
    `);
     const [horasRows] = await db.query(`
      SELECT
        HOUR(fecha_hora) AS hora,
        SUM(CASE WHEN tipo_movimiento = 'ENTRADA' THEN 1 ELSE 0 END) AS entradas,
        SUM(CASE WHEN tipo_movimiento = 'SALIDA' THEN 1 ELSE 0 END) AS salidas
      FROM movimientos
      WHERE fecha_hora >= CURDATE()
        AND fecha_hora < CURDATE() + INTERVAL 1 DAY
      GROUP BY HOUR(fecha_hora)
      ORDER BY hora
    `);
     const [tiposRows] = await db.query(`
      SELECT tipo_persona, COUNT(*) AS cantidad
      FROM movimientos
      WHERE fecha_hora >= CURDATE()
        AND fecha_hora < CURDATE() + INTERVAL 1 DAY
      GROUP BY tipo_persona
      ORDER BY tipo_persona
    `);
     const [recientes] = await db.query(`
      SELECT
        m.id_movimiento,
                 m.tipo_persona,
        m.tipo_movimiento,
        m.fecha_hora,
        COALESCE(
          CASE m.tipo_persona
            WHEN 'ESTUDIANTE' THEN CONCAT_WS(' ', a.nombre, a.apellidos)
            WHEN 'DOCENTE' THEN CONCAT_WS(' ', d.nombre, d.apellidos)
            WHEN 'ADMINISTRATIVO' THEN CONCAT_WS(' ', ad.nombre, ad.apellidos)
            WHEN 'VISITANTE' THEN CONCAT_WS(' ', v.nombre, v.apellidos)
          END,
          CONCAT('Persona no disponible (ID ', m.id_persona, ')')
        ) AS nombre_completo,
        CASE m.tipo_persona
          WHEN 'ESTUDIANTE' THEN a.numero_control
          WHEN 'DOCENTE' THEN d.numero_empleado
          WHEN 'ADMINISTRATIVO' THEN ad.numero_empleado
          WHEN 'VISITANTE' THEN CAST(v.id_visitante AS CHAR)
          ELSE NULL
        END AS identificador
      FROM movimientos m
      LEFT JOIN alumnos a
        ON m.tipo_persona = 'ESTUDIANTE' AND a.id_alumno = m.id_persona
      LEFT JOIN docentes d
        ON m.tipo_persona = 'DOCENTE' AND d.id_docente = m.id_persona
      LEFT JOIN administrativos ad
        ON m.tipo_persona = 'ADMINISTRATIVO' AND ad.id_administrativo = m.id_persona
      LEFT JOIN visitantes v
        ON m.tipo_persona = 'VISITANTE' AND v.id_visitante = m.id_persona
      ORDER BY m.fecha_hora DESC, m.id_movimiento DESC
      LIMIT 15
    `);
     const porHoraMap = new Map(
      horasRows.map(row => [Number(row.hora), {
        entradas: Number(row.entradas),
        salidas: Number(row.salidas)
      }])
    );
     const porHora = Array.from({ length: 24 }, (_, hora) => {
      const valores = porHoraMap.get(hora) || { entradas: 0, salidas: 0 };
      return {
        hora: `${String(hora).padStart(2, '0')}:00`,
        entradas: valores.entradas,
        salidas: valores.salidas
      };
    });
     const resumen = resumenRows[0] || {};
     res.json({
      resumen: {
        entradasHoy: Number(resumen.entradasHoy || 0),
        salidasHoy: Number(resumen.salidasHoy || 0),
        personasDentro: Number(dentroRows[0]?.personasDentro || 0),
        movimientosHoy: Number(resumen.movimientosHoy || 0)
      },
      porHora,
      porTipo: tiposRows.map(row => ({
        tipo_persona: row.tipo_persona,
        cantidad: Number(row.cantidad)
      })),
      recientes
    });
  } catch (error) {
    console.error('Error al consultar estadísticas de acceso:', error);
    res.status(500).json({
      mensaje: 'No se pudieron consultar las estadísticas.',
      error: error.message
    });
  }
});
// BUSCAR VISITANTES REGISTRADOS
// =====================================================
// IMPORTACIÓN AUTOMÁTICA DE EXCEL - SISTEMA ITSC
// Solo ADMINISTRADOR puede utilizar estas rutas.
// Archivos compatibles: .xlsx
// =====================================================
const almacenamientoExcel = multer.memoryStorage();
const subirExcel = multer({
  storage: almacenamientoExcel,
  limits: {
    fileSize: 50 * 1024 * 1024, //50 mb
    files: 1
  },
  fileFilter: (req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    if (extension !== '.xlsx') {
      return callback(new Error(
        'Formato no compatible. Guarda el archivo como Excel .xlsx.'
      ));
    }
    callback(null, true);
  }
});
// Equivalencias de encabezados.
// Se pueden ampliar cuando la institución entregue sus archivos.
const CAMPOS_EXCEL = {
  estudiantes: {
    numero_control: [
      'numerodecontrol', 'nocontrol', 'ncontrol', 'control',
      'matricula', 'matriculaescolar', 'matriculadelalumno',
      'clavealumno', 'id alumno'
    ],
    nombre: [
      'nombre', 'nombres', 'nombredelalumno',
      'nombrecompleto'
    ],
    apellidos: [
      'apellidos', 'apellido', 'apellidospaterno',
      'apellidomaterno', 'apellidosdelalumno'
    ],
    carrera: [
      'carrera', 'nombredecarrera', 'programaeducativo',
      'programa', 'especialidad', 'clavecarrera'
    ],
    semestre: [
      'semestre', 'semestreactual', 'periodo',
      'nivel'
    ],
    edad: [
      'edad'
    ],
    grupo: [
      'grupo', 'grupoescolar', 'seccion'
    ],
    correo: [
      'correo', 'email', 'correoelectronico',
      'correoinstitucional'
    ],
    telefono: [
      'telefono', 'celular', 'telefonopersonal',
      'numerotelefonico'
    ],
    tutor_nombre: [
      'tutor', 'nombretutor', 'nombredeltutor',
      'nombrepadre', 'nombre madre', 'responsable'
    ],
    tutor_telefono: [
      'telefonotutor', 'celulartutor',
      'telefonodeltutor'
    ],
    tutor_correo: [
      'correotutor', 'emailtutor',
      'correodeltutor'
    ],
    tutor_notificaciones: [
      'tutornotificaciones', 'notificaciontutor',
      'notificacionesactivadas'
    ],
    estado: [
      'estado', 'estatus', 'activo', 'situacion'
    ]
  },
  docentes: {
    numero_empleado: [
      'numeroempleado', 'noempleado', 'numempleado',
      'claveempleado', 'idempleado', 'numero',
      'clavepersonal'
    ],
    nombre: [
      'nombre', 'nombres', 'nombredocente'
    ],
    apellidos: [
      'apellidos', 'apellido', 'apellidospaterno',
      'apellidomaterno'
    ],
    departamento: [
      'departamento', 'area', 'adscripcion',
      'departamentodeadscripcion'
    ],
    correo: [
      'correo', 'email', 'correoelectronico',
      'correoinstitucional'
    ],
    telefono: [
      'telefono', 'celular', 'numerotelefonico'
    ],
    estado: [
      'estado', 'estatus', 'activo', 'situacion'
    ]
  },
  administrativos: {
    numero_empleado: [
      'numeroempleado', 'noempleado', 'numempleado',
      'claveempleado', 'idempleado', 'numero',
      'clavepersonal'
    ],
    nombre: [
      'nombre', 'nombres', 'nombreadministrativo'
    ],
    apellidos: [
      'apellidos', 'apellido', 'apellidospaterno',
      'apellidomaterno'
    ],
    departamento: [
      'departamento', 'area', 'adscripcion',
      'departamentodeadscripcion'
    ],
    puesto: [
      'puesto', 'cargo', 'funcion'
    ],
    correo: [
      'correo', 'email', 'correoelectronico',
      'correoinstitucional'
    ],
    telefono: [
      'telefono', 'celular', 'numerotelefonico'
    ],
    estado: [
      'estado', 'estatus', 'activo', 'situacion'
    ]
  }
};
const CONFIG_IMPORTACION = {
  estudiantes: {
    tabla: 'alumnos',
    id: 'id_alumno',
    identificador: 'numero_control',
    campos: [
      'numero_control', 'nombre', 'apellidos',
      'id_carrera', 'semestre', 'edad', 'grupo',
      'correo', 'telefono', 'tutor_nombre',
      'tutor_telefono', 'tutor_correo',
      'tutor_notificaciones', 'estado'
    ]
  },
  docentes: {
    tabla: 'docentes',
    id: 'id_docente',
    identificador: 'numero_empleado',
    campos: [
      'numero_empleado', 'nombre', 'apellidos',
      'departamento', 'correo', 'telefono', 'estado'
    ]
  },
  administrativos: {
    tabla: 'administrativos',
    id: 'id_administrativo',
    identificador: 'numero_empleado',
    campos: [
      'numero_empleado', 'nombre', 'apellidos',
      'departamento', 'puesto', 'correo',
      'telefono', 'estado'
    ]
  }
};
function valorCeldaExcel(celda) {
  let valor = celda;
  if (valor && typeof valor === 'object') {
    if (Array.isArray(valor.richText)) {
      valor = valor.richText.map(x => x.text || '').join('');
    } else if (valor.text !== undefined) {
      valor = valor.text;
    } else if (valor.result !== undefined) {
      valor = valor.result;
    } else if (valor instanceof Date) {
      valor = valor.toISOString();
    } else {
      valor = '';
    }
  }
  return String(valor ?? '').trim();
}
function estadoExcel(valor) {
  const texto = normalizarTexto(valor);
  if (['0', 'inactivo', 'inactiva', 'baja', 'no'].includes(texto)) {
    return 0;
  }
  if (['1', 'activo', 'activa', 'alta', 'si', 'sí'].includes(texto)) {
    return 1;
  }
  return 1;
}
function notificacionesExcel(valor) {
  const texto = normalizarTexto(valor);
  return ['1', 'si', 'activo', 'activa', 'verdadero', 'true', 'yes']
    .includes(texto) ? 1 : 0;
}
function normalizarEncabezadoExcel(valor) {
  return normalizarTexto(valor);
}
async function resolverCarreraExcel(valor, conexion) {
  const texto = textoSeguro(valor);
  if (!texto) return null;
  const [carreras] = await conexion.query(
    `SELECT id_carrera, nombre, clave FROM carreras`
  );
  const buscado = normalizarTexto(texto);
  const carrera = carreras.find(c =>
    normalizarTexto(c.nombre) === buscado ||
    normalizarTexto(c.clave) === buscado ||
    String(c.id_carrera) === texto
  );
  return carrera ? Number(carrera.id_carrera) : null;
}
async function analizarArchivoExcel(tipo, buffer, conexion = db) {
  const configuracion = CONFIG_IMPORTACION[tipo];
  const equivalencias = CAMPOS_EXCEL[tipo];
  if (!configuracion || !equivalencias) {
    throw new Error('Tipo de importación no válido.');
  }
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(buffer);
  const hoja = libro.worksheets[0];
  if (!hoja) {
    throw new Error('El archivo Excel no contiene una hoja de cálculo.');
  }
  // Buscar automáticamente los encabezados en las primeras 10 filas.
  let filaEncabezados = null;
  let mapaColumnas = {};
  let mayorCoincidencia = 0;
  const alias = {};
  for (const [campo, nombres] of Object.entries(equivalencias)) {
    alias[campo] = new Set(
      nombres.map(normalizarEncabezadoExcel)
    );
    alias[campo].add(normalizarEncabezadoExcel(campo));
  }
  for (let numeroFila = 1; numeroFila <= Math.min(10, hoja.rowCount); numeroFila++) {
    const fila = hoja.getRow(numeroFila);
    const mapa = {};
    let coincidencias = 0;
    fila.eachCell({ includeEmpty: false }, (celda, columna) => {
      const encabezado = normalizarEncabezadoExcel(
        valorCeldaExcel(celda)
      );
      if (!encabezado) return;
      for (const [campo, nombres] of Object.entries(alias)) {
        if (nombres.has(encabezado) && !mapa[campo]) {
          mapa[campo] = columna;
          coincidencias++;
          break;
        }
      }
    });
    if (coincidencias > mayorCoincidencia) {
      mayorCoincidencia = coincidencias;
      filaEncabezados = numeroFila;
      mapaColumnas = mapa;
    }
  }
  if (!filaEncabezados || mayorCoincidencia < 2) {
    throw new Error(
      'No se pudieron reconocer suficientes encabezados. Verifica que el Excel tenga una fila de títulos.'
    );
  }
  const filaTitulo = hoja.getRow(filaEncabezados);
  const columnasReconocidas = new Set(
    Object.values(mapaColumnas)
  );
  const reconocidas = [];
  const noReconocidas = [];
  filaTitulo.eachCell({ includeEmpty: false }, (celda, columna) => {
    const encabezado = valorCeldaExcel(celda);
    if (!encabezado) return;
    if (columnasReconocidas.has(columna)) {
      reconocidas.push({
        encabezado,
        columna
      });
    } else {
      noReconocidas.push({
        encabezado,
        columna,
        estado: 'No reconocida'
      });
    }
  });
  const registros = [];
  const identificadoresVistos = new Set();
  for (let numeroFila = filaEncabezados + 1; numeroFila <= hoja.rowCount; numeroFila++) {
    const fila = hoja.getRow(numeroFila);
    const datos = {};
    for (const [campo, columna] of Object.entries(mapaColumnas)) {
      datos[campo] = valorCeldaExcel(fila.getCell(columna).value);
    }
    if (!Object.values(datos).some(v => textoSeguro(v) !== '')) {
      continue;
    }
    const errores = [];
    const identificador = textoSeguro(
      datos[configuracion.identificador]
    );
    if (!identificador) {
      errores.push(
        `Falta ${configuracion.identificador.replace('_', ' ')}.`
      );
    }
    if (!textoSeguro(datos.nombre)) {
      errores.push('Falta el nombre.');
    }
    if (!textoSeguro(datos.apellidos)) {
      errores.push('Faltan los apellidos.');
    }
    const claveDuplicado = normalizarTexto(identificador);
    if (claveDuplicado && identificadoresVistos.has(claveDuplicado)) {
      errores.push('El identificador está duplicado dentro del Excel.');
    }
    if (claveDuplicado) {
      identificadoresVistos.add(claveDuplicado);
    }
    let idCarrera = null;
    if (tipo === 'estudiantes') {
      if (!textoSeguro(datos.carrera)) {
        errores.push('Falta la carrera.');
      } else {
        idCarrera = await resolverCarreraExcel(datos.carrera, conexion);
        if (!idCarrera) {
          errores.push(`No se reconoce la carrera: ${datos.carrera}.`);
        }
      }
      if (datos.semestre && (
        !Number.isInteger(Number(datos.semestre)) ||
        Number(datos.semestre) < 1 ||
        Number(datos.semestre) > 12
      )) {
        errores.push('El semestre debe estar entre 1 y 12.');
      }
      if (datos.edad && (
        !Number.isInteger(Number(datos.edad)) ||
        Number(datos.edad) < 1 ||
        Number(datos.edad) > 120
      )) {
        errores.push('La edad no es válida.');
      }
      if (notificacionesExcel(datos.tutor_notificaciones) === 1) {
        if (!textoSeguro(datos.tutor_nombre)) {
          errores.push('Falta el nombre del tutor para activar notificaciones.');
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
          textoSeguro(datos.tutor_correo)
        )) {
          errores.push('El correo del tutor no es válido.');
        }
      }
    }
    let existente = null;
    if (identificador && !errores.some(e =>
      e.includes('duplicado')
    )) {
      const [rows] = await conexion.query(
        `SELECT ${configuracion.id}
         FROM ${configuracion.tabla}
         WHERE ${configuracion.identificador} = ?
         LIMIT 1`,
        [identificador]
      );
      existente = rows[0] || null;
    }
    registros.push({
      fila: numeroFila,
      identificador,
      datos,
      idCarrera,
      errores,
      accion: errores.length
        ? 'ERROR'
        : existente ? 'ACTUALIZAR' : 'AGREGAR'
    });
  }
  return {
    tipo,
    hoja: hoja.name,
    fila_encabezados: filaEncabezados,
    columnas_reconocidas: reconocidas,
    columnas_no_reconocidas: noReconocidas,
    total: registros.length,
    nuevos: registros.filter(r => r.accion === 'AGREGAR').length,
    actualizaciones: registros.filter(r => r.accion === 'ACTUALIZAR').length,
    errores: registros.filter(r => r.accion === 'ERROR').length,
    registros
  };
}
function construirDatosImportacion(tipo, registro) {
  const datos = registro.datos;
  const resultado = {};
  const texto = campo =>
    textoSeguro(datos[campo]) || null;
  if (tipo === 'estudiantes') {
    resultado.numero_control = registro.identificador;
    resultado.nombre = texto('nombre');
    resultado.apellidos = texto('apellidos');
    resultado.id_carrera = registro.idCarrera;
    resultado.semestre = datos.semestre ? Number(datos.semestre) : null;
    resultado.edad = datos.edad ? Number(datos.edad) : null;
    resultado.grupo = texto('grupo');
    resultado.correo = texto('correo');
    resultado.telefono = texto('telefono');
    resultado.tutor_nombre = texto('tutor_nombre');
    resultado.tutor_telefono = texto('tutor_telefono');
    resultado.tutor_correo = texto('tutor_correo')?.toLowerCase() || null;
    resultado.tutor_notificaciones = notificacionesExcel(datos.tutor_notificaciones);
    resultado.estado = datos.estado ? estadoExcel(datos.estado) : 1;
  } else {
    resultado.numero_empleado = registro.identificador;
    resultado.nombre = texto('nombre');
    resultado.apellidos = texto('apellidos');
    resultado.departamento = texto('departamento');
    resultado.correo = texto('correo');
    resultado.telefono = texto('telefono');
    resultado.estado = datos.estado ? estadoExcel(datos.estado) : 1;
    if (tipo === 'administrativos') {
      resultado.puesto = texto('puesto');
    }
  }
  return resultado;
}
// Vista previa: no guarda ni modifica información.
app.post(
  '/api/administracion/importacion/:tipo/preview',
  subirExcel.single('archivo'),
  async (req, res) => {
    try {
      const tipo = String(req.params.tipo || '').toLowerCase();
      if (!CONFIG_IMPORTACION[tipo]) {
        return res.status(400).json({
          mensaje: 'Selecciona estudiantes, docentes o administrativos.'
        });
      }
      if (!req.file) {
        return res.status(400).json({
          mensaje: 'Selecciona un archivo Excel .xlsx.'
        });
      }
      const resultado = await analizarArchivoExcel(
        tipo,
        req.file.buffer
      );
      return res.json({
        mensaje: 'Vista previa generada. No se ha modificado la base de datos.',
        ...resultado
      });
    } catch (error) {
      console.error('Error en vista previa Excel:', error);
      return res.status(400).json({
        mensaje: error.message || 'No se pudo analizar el archivo.'
      });
    }
  }
);
// Confirmación: vuelve a analizar el archivo y guarda los registros.
app.post(
  '/api/administracion/importacion/:tipo/confirmar',
  subirExcel.single('archivo'),
  async (req, res) => {
    const conexion = await db.getConnection();
    try {
      const tipo = String(req.params.tipo || '').toLowerCase();
      const configuracion = CONFIG_IMPORTACION[tipo];
      if (!configuracion) {
        return res.status(400).json({
          mensaje: 'Tipo de importación no válido.'
        });
      }
      if (!req.file) {
        return res.status(400).json({
          mensaje: 'Vuelve a seleccionar el archivo Excel.'
        });
      }
      await conexion.beginTransaction();
      const analisis = await analizarArchivoExcel(
        tipo,
        req.file.buffer,
        conexion
      );
      if (analisis.total === 0) {
        await conexion.rollback();
        return res.status(400).json({
          mensaje: 'El archivo no contiene registros para importar.'
        });
      }
      if (analisis.errores > 0) {
        await conexion.rollback();
        return res.status(400).json({
          mensaje: 'Hay registros con errores. Corrígelos antes de confirmar.',
          total: analisis.total,
          errores: analisis.errores,
          detalle: analisis.registros
            .filter(r => r.accion === 'ERROR')
            .map(r => ({
              fila: r.fila,
              identificador: r.identificador,
              errores: r.errores
            }))
        });
      }
      let agregados = 0;
      let actualizados = 0;
      for (const registro of analisis.registros) {
        const valores = construirDatosImportacion(tipo, registro);
        const [existentes] = await conexion.query(
          `SELECT ${configuracion.id}
           FROM ${configuracion.tabla}
           WHERE ${configuracion.identificador} = ?
           LIMIT 1
           FOR UPDATE`,
          [registro.identificador]
        );
        if (existentes.length > 0) {
          // Actualizar solamente los campos que vienen con información.
          // Una celda vacía no borra datos que ya existían.
          const camposActualizar = Object.keys(valores).filter(campo =>
            campo !== configuracion.identificador &&
            valores[campo] !== null &&
            valores[campo] !== undefined &&
            valores[campo] !== ''
          );
          if (camposActualizar.length > 0) {
            const asignaciones = camposActualizar
              .map(campo => `\`${campo}\` = ?`)
              .join(', ');
            const parametros = camposActualizar.map(campo => valores[campo]);
            parametros.push(existentes[0][configuracion.id]);
            await conexion.query(
              `UPDATE ${configuracion.tabla}
               SET ${asignaciones}
               WHERE ${configuracion.id} = ?`,
              parametros
            );
          }
          actualizados++;
        } else {
          const campos = Object.keys(valores);
          const columnas = campos.map(campo => `\`${campo}\``).join(', ');
          const signos = campos.map(() => '?').join(', ');
          const parametros = campos.map(campo => valores[campo]);
          await conexion.query(
            `INSERT INTO ${configuracion.tabla} (${columnas})
             VALUES (${signos})`,
            parametros
          );
          agregados++;
        }
      }
      await conexion.commit();
      await registrarAuditoria(req, {
        accion: 'IMPORTACION', modulo: 'IMPORTACION_EXCEL',
        descripcion: `Importación Excel ${tipo}: ${agregados} altas y ${actualizados} actualizaciones.`,
        registro_id: `${tipo}:${analisis.total}`
      });
      return res.json({
        mensaje: 'Importación completada correctamente.',
        tipo,
        total: analisis.total,
        agregados,
        actualizados,
        columnas_reconocidas: analisis.columnas_reconocidas,
        columnas_no_reconocidas: analisis.columnas_no_reconocidas
      });
    } catch (error) {
      await conexion.rollback();
      console.error('Error al confirmar importación Excel:', error);
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          mensaje: 'Se detectó un identificador duplicado en la base de datos. No se completó la importación.'
        });
      }
      return res.status(500).json({
        mensaje: 'No se pudo completar la importación. No se guardaron cambios.',
        error: error.message
      });
    } finally {
      conexion.release();
    }
  }
);
// Manejo de errores de carga de Excel.
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      mensaje: error.code === 'LIMIT_FILE_SIZE'
        ? 'El archivo supera el límite de 10 MB.'
        : 'No se pudo cargar el archivo.'
    });
  }
  if (
    error.message &&
    error.message.includes('Formato no compatible')
  ) {
    return res.status(400).json({
      mensaje: error.message
    });
  }
  next(error);
});
 // =====================================================

// =====================================================
// HISTORIAL DE AUDITORÍA (SOLO ADMINISTRADOR)
// =====================================================
app.get('/api/administracion/auditoria', async (req, res) => {
  if (String(req.session?.usuario?.rol || '').toUpperCase() !== 'ADMINISTRADOR') {
    return res.status(403).json({
      mensaje: 'Solo el administrador puede consultar el historial de auditoría.',
      codigo: 'PERMISO_DENEGADO'
    });
  }
  try {
    const pagina = Math.max(1, Number.parseInt(req.query.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(10, Number.parseInt(req.query.limite, 10) || 25));
    const offset = (pagina - 1) * limite;
    const filtros = [];
    const valores = [];
    if (req.query.usuario) {
      filtros.push('usuario LIKE ?');
      valores.push(`%${String(req.query.usuario).trim()}%`);
    }
    if (req.query.accion) {
      filtros.push('accion = ?');
      valores.push(String(req.query.accion).trim().toUpperCase());
    }
    if (req.query.modulo) {
      filtros.push('modulo = ?');
      valores.push(String(req.query.modulo).trim().toUpperCase());
    }
    if (req.query.resultado) {
      filtros.push('resultado = ?');
      valores.push(String(req.query.resultado).trim().toUpperCase());
    }
    if (req.query.desde) {
      filtros.push('fecha_hora >= ?');
      valores.push(`${String(req.query.desde).slice(0, 10)} 00:00:00`);
    }
    if (req.query.hasta) {
      filtros.push('fecha_hora <= ?');
      valores.push(`${String(req.query.hasta).slice(0, 10)} 23:59:59`);
    }
    const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
    const [conteo] = await db.query(
      `SELECT COUNT(*) AS total FROM auditoria ${where}`, valores
    );
    const [rows] = await db.query(
      `SELECT id_auditoria,id_usuario,usuario,rol,accion,modulo,descripcion,
              registro_id,metodo_http,ruta,resultado,direccion_ip,fecha_hora
       FROM auditoria ${where}
       ORDER BY fecha_hora DESC, id_auditoria DESC
       LIMIT ? OFFSET ?`,
      [...valores, limite, offset]
    );
    return res.json({
      registros: rows,
      total: Number(conteo[0]?.total || 0),
      pagina,
      limite,
      total_paginas: Math.ceil(Number(conteo[0]?.total || 0) / limite)
    });
  } catch (error) {
    console.error('Error al consultar auditoría:', error);
    return res.status(500).json({
      mensaje: 'No se pudo consultar el historial de auditoría.',
      error: error.message
    });
  }
});

 // =====================================================
 //                 INICIAR SERVIDOR
 // =====================================================
 // =====================================================
 const CERT_DIR = path.join(__dirname, '..', 'certs');
const sslOptions = {
  key: fs.readFileSync(path.join(CERT_DIR, 'itsc-key.pem')),
  cert: fs.readFileSync(path.join(CERT_DIR, 'itsc-cert.pem'))
};
https.createServer(sslOptions, app).listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor HTTPS ITSC ejecutándose en https://localhost:${PORT}`);
  console.log(`Acceso desde iPhone: https://${hostLan}:${PORT}`);
});