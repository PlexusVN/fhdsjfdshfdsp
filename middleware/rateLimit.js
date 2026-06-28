const rateLimit = require('express-rate-limit');
const config = require('../config/index');

const globalLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: { success: false, message: 'Qua nhieu yeu cau. Vui long thu lai sau.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const apiLimiter = (windowSeconds, maxRequests) => {
  return rateLimit({
    windowMs: windowSeconds * 1000,
    max: maxRequests,
    message: { success: false, message: 'Qua nhieu yeu cau. Vui long thu lai sau.' },
    standardHeaders: true,
    legacyHeaders: false,
  });
};

module.exports = { globalLimiter, apiLimiter };
