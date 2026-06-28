require('dotenv').config();

const required = (key) => {
  if (!process.env[key]) {
    console.error('FATAL: ' + key + ' must be set in .env');
    process.exit(1);
  }
  return process.env[key];
};

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error('FATAL: SUPABASE_URL and SUPABASE_SERVICE_KEY must be set in .env');
  process.exit(1);
}

module.exports = {
  supabase: {
    url: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_KEY,
    anonKey: process.env.SUPABASE_ANON_KEY,
  },
  jwt: {
    secret: required('JWT_SECRET'),
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
  },
  server: {
    port: parseInt(process.env.PORT) || 3000,
    env: process.env.NODE_ENV || 'development',
  },
  sepay: {
    apiKey: required('SEPAY_API_KEY'),
  },
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:5500,http://127.0.0.1:5500',
  },
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 60000,
    max: parseInt(process.env.RATE_LIMIT_MAX) || 120,
  },
  bank: {
    code: process.env.BANK_CODE || 'MB',
    account: process.env.BANK_ACCOUNT || '0342145707',
    name: process.env.BANK_NAME || 'TRAN MINH KHAI',
  },
};
