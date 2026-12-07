import { Router } from 'express';

export const bookingRoutes = Router();
// Planned endpoints:
// POST /hold      - lock the slots in a transaction (10 minute hold)
// GET /mine
// GET /:id
// POST /:id/cancel
