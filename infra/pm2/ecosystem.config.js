module.exports = {
  apps: [
    { name: 'elite-api', cwd: '/srv/elite-spaces/apps/api', script: 'dist/server.js', env: { NODE_ENV: 'production' } },
    { name: 'elite-web', cwd: '/srv/elite-spaces/apps/web', script: 'npm', args: 'start', env: { NODE_ENV: 'production', PORT: 3000 } },
  ],
};
