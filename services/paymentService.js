const supabase = require('../config/supabase');

async function createPaymentToken() {
  const { data } = await supabase.rpc('tao_ma_giao_dich', { p_loai: 'deposit' });
  return data;
}

async function generateQRContent(bankCode, accountNumber, amount, content) {
  return `https://img.vietqr.io/image/${bankCode}-${accountNumber}-compact.jpg?amount=${amount}&addInfo=${encodeURIComponent(content)}`;
}

async function processSePayDeposit(transactionData) {
  const { data, error } = await supabase.rpc('xu_ly_webhook_sepay', {
    p_payload: transactionData,
  });
  return { data, error };
}

module.exports = { createPaymentToken, generateQRContent, processSePayDeposit };
