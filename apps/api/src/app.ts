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

export const app = express();
// In production the API sits behind Nginx; trust its X-Forwarded-For so rate limits see real client IPs.
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGINS.split(','), credentials: true }));

// Razorpay webhook needs the raw body to verify its signature: mount before express.json().
app.use('/api/payments/webhook', express.raw({ type: 'application/json' }), webhookRouter);

app.use(express.json({ limit: '1mb' }));
app.use(generalLimiter);

app.get('/health', (_req, res) => res.json({ ok: true, service: 'elite-spaces-api' }));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/spaces', spaceRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);
