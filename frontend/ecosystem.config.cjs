module.exports = {
  apps: [
    {
      name: "frontend-cargoyaan",
      script: "start-frontend.cjs",
      env: {
        NODE_ENV: "production"
      }
    }
  ]
}
