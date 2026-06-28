const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { requireAuth } = require('../middleware/auth');
const { apiLimiter } = require('../middleware/rateLimit');

// Lay thong tin ngan hang
router.post('/getBankInfo', async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('lay_thong_tin_ngan_hang');
    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

// Luu giao dich thanh toan (tao QR)
router.post('/savePayment', requireAuth, apiLimiter(60, 10), async (req, res) => {
  try {
    const { amount, content, qrUrl, loai, productId, productName, qty, voucherCode, idempotencyKey } = req.body;

    if (!amount || amount <= 0) {
      return fail(res, 'So tien khong hop le.');
    }

    if (!content) {
      return fail(res, 'Thieu noi dung giao dich.');
    }

    // Atomic idempotency check (INSERT with unique constraint)
    if (idempotencyKey) {
      const { error: logErr } = await supabase.from('loghethong').insert({
        hanh_dong: 'idem_save_payment_' + idempotencyKey,
        nguoi_dung_id: req.userId,
        mo_ta: 'Save payment request',
      });

      if (logErr && logErr.code === '23505') {
        return fail(res, 'Yeu cau trung lap.');
      }
      if (logErr) throw logErr;
    }

    // Lay so du hien tai
    const { data: userData } = await supabase
      .from('nguoidung')
      .select('so_du')
      .eq('id', req.userId)
      .single();

    const balanceAtCreation = userData ? userData.so_du : 0;

    // Resolve productId (numeric) to actual UUID
    let resolvedProductId = productId || null;
    if (resolvedProductId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resolvedProductId)) {
      const paddedMa = String(resolvedProductId).padStart(6, '0');
      const { data: prod } = await supabase
        .from('sanpham')
        .select('id')
        .eq('ma', paddedMa)
        .is('ngay_xoa', null)
        .maybeSingle();
      resolvedProductId = prod ? prod.id : null;
    }

    const { data, error } = await supabase.rpc('luu_thanh_toan', {
      p_token: req.user.authToken,
      p_so_tien: amount,
      p_noi_dung: content,
      p_ma_qr: qrUrl || '',
      p_loai: loai || 'deposit',
      p_san_pham_id: resolvedProductId,
      p_ten_san_pham: productName || '',
      p_so_luong: qty || 1,
      p_ma_giam_gia: voucherCode || '',
      p_balance_at_creation: balanceAtCreation,
    });

    if (error) return fail(res, error.message);
    if (!data.success) return fail(res, data.message);

    return success(res, data);
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

// Lay giao dich dang xu ly
router.post('/getActivePayment', requireAuth, async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('lay_thanh_toan_dang_xu_ly', {
      p_token: req.user.authToken,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

// Cap nhat trang thai thanh toan
router.post('/updatePaymentStatus', requireAuth, apiLimiter(60, 10), async (req, res) => {
  try {
    const { paymentId, status } = req.body;

    if (!paymentId || !status) {
      return fail(res, 'Thieu thong tin.');
    }

    const allowedStatuses = ['paid', 'expired', 'cancelled', 'completed'];
    if (!allowedStatuses.includes(status)) {
      return fail(res, 'Trang thai khong hop le.');
    }

    const { data, error } = await supabase.rpc('cap_nhat_trang_thai_thanh_toan', {
      p_token: req.user.authToken,
      p_ma_giao_dich: paymentId,
      p_trang_thai_moi: status,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

// Kiem tra trang thai thanh toan
router.post('/checkPayment', requireAuth, apiLimiter(60, 30), async (req, res) => {
  try {
    const { paymentId } = req.body;
    if (!paymentId) return fail(res, 'Thieu ma giao dich.');

    const { data, error } = await supabase.rpc('kiem_tra_thanh_toan', {
      p_token: req.user.authToken,
      p_ma_giao_dich: paymentId,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

module.exports = router;
