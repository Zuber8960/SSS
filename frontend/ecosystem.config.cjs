const fs = require('fs');
const path = require('path');

const envContent = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
const port = envContent.match(/^VITE_APP_PORT=(\d+)/m)?.[1] || 4040;

module.exports = {
  apps: [
    {
      name: "frontend-cargoyaan",
      script: "node_modules/serve/build/main.js",
      args: `-s dist -l ${port}`,
      env: {
        NODE_ENV: "production"
      }
    }
  ]
}
