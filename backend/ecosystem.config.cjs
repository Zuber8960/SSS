const fs = require('fs');
const path = require('path');

const envContent = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
const port = envContent.match(/^PORT=(\d+)/m)?.[1] || 5050;

module.exports = {
  apps: [
    {
      name: "backend-cargoyaan",
      script: "server.js",
      env: {
        NODE_ENV: "production",
        PORT: port
      }
    }
  ]
}
