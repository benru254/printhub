import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireStaff, whoIsAsking } from '../../middleware/auth.js';
import { uploadOne } from '../files/files.service.js';
import { config } from '../../config.js';
import * as c from './orders.controller.js';

// Per device, per hour: 20 orders, 120 looks at the tracking page, 30 customer actions
// (approve a proof, "I have paid", send a file, order again), 10 tries to open "my orders".
// Staff typing orders in at the counter are not limited.
const limit = (n, message) => rateLimit({ windowMs: 60 * 60 * 1000, limit: config.testing ? n * 50 : n, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: message }, skip: (req) => !!req.staff });
const sendLimit = limit(20, 'Too many orders from this device. Try again later or call the shop.');
const trackLimit = limit(120, 'Too many checks. Try again later.');
const actLimit = limit(30, 'Too many tries from this device. Try again later or call the shop.');
const pictureLimit = limit(3000, 'Too many pictures. Try again later.');

export const orderRoutes = Router();

// Specific routes BEFORE /orders/:id
orderRoutes.post('/orders', whoIsAsking, sendLimit, uploadOne, c.create);
orderRoutes.get('/orders/statuses', c.statuses);
orderRoutes.get('/orders/track/:code', trackLimit, c.track);
orderRoutes.get('/orders/track/:code/proof', trackLimit, c.proofFile);
orderRoutes.get('/orders/track/:code/picture', pictureLimit, c.picture);
orderRoutes.post('/orders/track/:code/proof', actLimit, c.answerProof);
orderRoutes.post('/orders/track/:code/paid', actLimit, c.claimPayment);
orderRoutes.post('/orders/track/:code/files', actLimit, uploadOne, c.customerFile);
orderRoutes.post('/orders/track/:code/reorder', whoIsAsking, actLimit, c.reorder);

// The orders of this phone: its account (token) plus the tracking links it knows ({ keys: [{ code, key }] }).
orderRoutes.post('/me/orders', whoIsAsking, trackLimit, c.myOrders);

orderRoutes.get('/orders', requireStaff, c.list);
orderRoutes.get('/orders/:id', requireStaff, c.detail);
orderRoutes.patch('/orders/:id', requireStaff, c.update);
orderRoutes.post('/orders/:id/notes', requireStaff, c.note);
orderRoutes.post('/orders/:id/reorder', requireStaff, c.staffReorder);
