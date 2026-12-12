module.exports = {
  apps: [
    {
      name: "frontend",
      script: "npx",
      args: "serve -s dist -l 4000",
      env: {
        NODE_ENV: "production"
      }
    }
  ]
}
