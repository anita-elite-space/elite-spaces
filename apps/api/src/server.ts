import { app } from './app';
import { env } from './config/env';
import { startJobs } from './jobs';
import { resumeVideoProcessing } from './modules/talent/portfolio';

app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
  if (env.NODE_ENV !== 'test') {
    startJobs();
    // Finish portfolio videos that were still being watermarked when the server stopped.
    resumeVideoProcessing().catch((err) => console.error('[video] resume failed', err));
  }
});
