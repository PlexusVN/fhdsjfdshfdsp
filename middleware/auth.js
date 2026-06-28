const supabase = require('../config/supabase');
const { fail } = require('../utils/response');

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  let token = '';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7);
  } else if (req.body && req.body.authToken) {
    token = req.body.authToken;
  }

  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const { data, error } = await supabase.rpc('kiem_tra_token', { p_token: token });

    if (error || !data || !data.success) {
      req.user = null;
      return next();
    }

    req.user = {
      id: data.user.id,
      hoten: data.user.hoten,
      email: data.user.email,
      username: data.user.username,
      sodu: data.user.sodu,
      role: data.user.role,
      authToken: token,
    };
    req.userId = data.user.id;
    next();
  } catch (err) {
    console.error('Auth middleware error:', err.message);
    req.user = null;
    next();
  }
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return fail(res, 'Phien dang nhap khong hop le hoac da het han.');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return fail(res, 'Phien dang nhap khong hop le hoac da het han.');
  }
  if (req.user.role !== 'admin') {
    return fail(res, 'Ban khong co quyen quan tri vien.');
  }
  next();
}

module.exports = { authenticate, requireAuth, requireAdmin };
