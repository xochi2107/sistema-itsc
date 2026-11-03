
const bcrypt = require('bcryptjs');
const readline = require('readline');

const terminal = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

terminal.question('Escribe la contraseña del administrador: ', async (password) => {
  try {
    if (!password || password.length < 8) {
      console.log('La contraseña debe tener al menos 8 caracteres.');
    } else {
      const hash = await bcrypt.hash(password, 10);
      console.log('\nContraseña cifrada para MySQL:\n');
      console.log(hash);
    }
  } catch (error) {
    console.error('No se pudo generar el cifrado:', error.message);
  } finally {
    terminal.close();
  }
});
