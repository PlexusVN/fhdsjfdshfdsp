const supabase = require('../config/supabase');

async function createOrder(token, items, voucherCode, skipBalance, paymentId, idempotencyKey) {
  const { data, error } = await supabase.rpc('tao_don_hang', {
    p_token: token,
    p_danh_sach: JSON.stringify(items),
    p_ma_giam_gia: voucherCode || '',
    p_skip_balance: skipBalance,
    p_ma_thanh_toan: paymentId || '',
    p_khoa_trung: idempotencyKey || '',
  });
  return { data, error };
}

async function getUserOrders(token) {
  const { data, error } = await supabase.rpc('lay_don_hang', { p_token: token });
  return { data, error };
}

module.exports = { createOrder, getUserOrders };
