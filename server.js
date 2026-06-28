const express = require('express');
const helmet = require('helmet');
const config = require('./config/index');
const { globalLimiter } = require('./middleware/rateLimit');
const corsMiddleware = require('./middleware/cors');
const { authenticate } = require('./middleware/auth');

const app = express();

// Trust proxy for correct IP detection behind reverse proxy
app.set('trust proxy', 1);

// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", config.supabase.url],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

// CORS
app.use(corsMiddleware);

// Body parser with size limits
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

// Global rate limit
app.use(globalLimiter);

// Auth middleware (gan req.user neu co token)
app.use(authenticate);

// ============================================
// API Routes
// ============================================
const authRoutes = require('./api/auth');
const productRoutes = require('./api/products');
const downloadRoutes = require('./api/downloads');
const paymentRoutes = require('./api/payment');
const orderRoutes = require('./api/orders');
const adminRoutes = require('./api/admin');
const dataRoutes = require('./api/data');
const contactRoutes = require('./api/contact');
const webhookRoutes = require('./api/webhook');

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/downloads', downloadRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/data', dataRoutes);
app.use('/api/contact', contactRoutes);
app.use('/webhook/sepay', webhookRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ success: true, message: 'Plexus Store API is running.' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint khong ton tai.' });
});

// Error handler (khong leak internal error details ra client)
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ success: false, message: 'Loi he thong. Vui long thu lai sau.' });
});

// Start server
const server = app.listen(config.server.port, () => {
  console.log('Plexus Store API running on port ' + config.server.port);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received — closing server...');
  server.close(() => process.exit(0));
});

process.on('SIGINT', () => {
  console.log('SIGINT received — closing server...');
  server.close(() => process.exit(0));
});

module.exports = app;
