const supabase = require('../config/supabase');

async function validateToken(token) {
  const { data, error } = await supabase.rpc('kiem_tra_token', { p_token: token });
  if (error || !data.success) return null;
  return data.user;
}

async function refreshUserSession(userId, currentToken) {
  await supabase
    .from('PhienDangNhap')
    .update({ het_han: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() })
    .eq('token', currentToken);
}

module.exports = { validateToken, refreshUserSession };
