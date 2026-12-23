const path = require('node:path');
const dotenv = require('dotenv');
const express = require('express');
const cors = require('cors');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const announcementsRouter = require('./routes/announcements');
const adminRouter = require('./routes/admin');
const authRouter = require('./routes/auth');
const coursesRouter = require('./routes/courses');
const notesRouter = require('./routes/notes');
const resourcesRouter = require('./routes/resources');
const paymentsRouter = require('./routes/payments');

function createApp({ paymentsRouter: activePaymentsRouter = paymentsRouter } = {}) {
  const app = express();
  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(cors({ origin: allowedOrigins }));
  app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/announcements', announcementsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/courses', coursesRouter);
  app.use('/api/notes', notesRouter);
  app.use('/api/resources', resourcesRouter);
  app.use('/api/payments', activePaymentsRouter);

  return app;
}

const app = createApp();

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => {
    console.log(`.ed API listening on port ${port}`);
  });
}

module.exports = { app, createApp };
