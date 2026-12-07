import { app } from './app';
import { env } from './config/env';
import { startJobs } from './jobs';

app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
  if (env.NODE_ENV !== 'test') startJobs();
});
