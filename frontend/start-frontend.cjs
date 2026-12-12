const { spawn } = require('child_process');
const child = spawn('serve.cmd', ['-s', 'dist', '-l', '4000'], {
  stdio: 'inherit'
});
child.on('error', (err) => console.error(err));
