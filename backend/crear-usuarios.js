
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function crearUsuarios() {
  let conexion;

  try {
    conexion = await mysql.createConnection({
      host: 'localhost',
      user: 'root',
      password: 'MyNewPass1',
      database: 'sistema_itsc'
    });

    const usuarios = [
      {
        nombre: 'Recepcion',
        apellidos: 'ITSC',
        correo: 'recepcion.itsc@example.com',
        usuario: 'recep_itsc',
        password: 'Recepswitsc2026!',
        rol: 'RECEPCION'
      },
      {
        nombre: 'Consulta',
        apellidos: 'ITSC',
        correo: 'consulta.itsc@example.com',
        usuario: 'consul_itsc',
        password: 'Consulswitsc2026!',
        rol: 'CONSULTA'
      }
    ];

    for (const nuevo of usuarios) {
      const [existentes] = await conexion.execute(
        `SELECT id_usuario
         FROM usuarios
         WHERE usuario = ? OR correo = ?
         LIMIT 1`,
        [nuevo.usuario, nuevo.correo]
      );

      if (existentes.length > 0) {
        console.log(
          `Ya existe el usuario ${nuevo.usuario} o su correo. No se modificó.`
        );
        continue;
      }

      const passwordHash = await bcrypt.hash(nuevo.password, 10);

      await conexion.execute(
        `INSERT INTO usuarios
          (nombre, apellidos, correo, usuario, password, rol, estado)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [
          nuevo.nombre,
          nuevo.apellidos,
          nuevo.correo,
          nuevo.usuario,
          passwordHash,
          nuevo.rol
        ]
      );

      console.log(`Cuenta creada: ${nuevo.usuario} (${nuevo.rol})`);
    }

    console.log('Proceso terminado.');
  } catch (error) {
    console.error('No se pudieron crear las cuentas:', error.message);
  } finally {
    if (conexion) await conexion.end();
  }
}

crearUsuarios();
