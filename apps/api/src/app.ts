import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env';
import { errorHandler, notFound } from './middleware/error';
import { generalLimiter } from './middleware/rateLimit';
import { authRoutes } from './modules/auth/routes';
import { spaceRoutes } from './modules/spaces/routes';
import { bookingRoutes } from './modules/bookings/routes';
import { paymentRoutes, webhookRouter } from './modules/payments/routes';
import { ownerRoutes } from './modules/owner/routes';
import { adminRoutes } from './modules/admin/routes';
import { reviewRoutes } from './modules/reviews/routes';
import { uploadRoutes } from './modules/uploads/routes';
import { userRoutes } from './modules/users/routes';
import { localityRoutes } from './modules/localities/routes';
import { talentRoutes } from './modules/talent/routes';
import { matchRoutes } from './modules/matches/routes';
import { gigRoutes } from './modules/gigs/routes';
import { showcaseRoutes } from './modules/showcase/routes';
import { reportRoutes } from './modules/safety/routes';
import { supportRoutes } from './modules/support/routes';
import { notificationRoutes } from './modules/notifications/routes';
import { disputeRoutes } from './modules/disputes/routes';
import { damageRoutes } from './modules/damageClaims/routes';
import { faqRoutes } from './modules/faq/routes';
import { launch, requireTalentOpen } from './config/launch';

export const app = express();
// Nginx and the website's server run on the same machine and pass the visitor's IP in X-Forwarded-For.
// Trust that header only from loopback peers, so rate limits see real client IPs and outsiders cannot spoof it.
app.set('trust proxy', 'loopback');
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGINS.split(','), credentials: true }));

// Razorpay webhook needs the raw body to verify its signature: mount before express.json().
app.use('/api/payments/webhook', express.raw({ type: 'application/json' }), webhookRouter);

app.use(express.json({ limit: '1mb' }));
app.use(generalLimiter);

app.get('/health', (_req, res) => res.json({ ok: true, service: 'elite-spaces-api' }));
// Which launch phases are open (the website shows or hides booking and talent from this).
app.get('/api/config', (_req, res) => res.json({ bookingsOpen: launch.bookingsOpen, talentOpen: launch.talentOpen }));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/localities', localityRoutes);
app.use('/api/spaces', spaceRoutes);
app.use('/api/talent', requireTalentOpen, talentRoutes);
app.use('/api/matches', requireTalentOpen, matchRoutes);
app.use('/api/gigs', requireTalentOpen, gigRoutes);
app.use('/api/showcase', requireTalentOpen, showcaseRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/faq', faqRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/disputes', disputeRoutes);
app.use('/api/damage', damageRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);
