# Infrastructure notes
- Server: AWS Lightsail, Mumbai region, 2 GB Linux instance (Node.js API and web app) plus a 2 GB managed MySQL database.
- Process manager: PM2 (`infra/pm2/ecosystem.config.js`). Reverse proxy and TLS: Nginx and Certbot.
- Secrets live in `apps/api/.env` on the server, never in Git.
- After creating the managed database, confirm its MySQL version, backup retention and a test restore.
