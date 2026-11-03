require('dotenv').config();
const nodemailer = require('nodemailer');
async function probarGmail() {
  try {
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
      throw new Error(
        'Faltan GMAIL_USER o GMAIL_APP_PASSWORD en el archivo .env'
      );
    }
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD
      }
    });
    console.log('Verificando conexión con Gmail...');
    await transporter.verify();
    console.log('Conexión con Gmail establecida correctamente.');
    const resultado = await transporter.sendMail({
      from: {
        name: process.env.GMAIL_FROM_NAME || 'Sistema de Control de Acceso ITSC',
        address: process.env.GMAIL_USER
      },
      to: process.env.GMAIL_USER,
      subject: 'Prueba del Sistema de Control de Acceso ITSC',
      text: [
        '¡La configuración de Gmail funciona correctamente!',
        '',
        'Esta es una prueba del sistema de control de acceso del ITSC.',
        '',
        'Posteriormente, se utilizará para enviar notificaciones de entrada y salida.'
      ].join('\n')
    });
    console.log('Correo de prueba enviado correctamente.');
    console.log('Identificador del mensaje:', resultado.messageId);
    console.log('Revisa la bandeja de entrada de:', process.env.GMAIL_USER);
  } catch (error) {
    console.error('No fue posible enviar el correo de prueba.');
    if (error.code === 'EAUTH' || error.responseCode === 535) {
      console.error(
        'Error de autenticación. Comprueba el correo y la contraseña de aplicación.'
      );
    } else {
      console.error(error.message);
    }
    process.exitCode = 1;
  }
}
probarGmail();