const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { requireAdmin, requireAuth } = require('../middleware/auth');
const { apiLimiter } = require('../middleware/rateLimit');

// Lay danh sach san pham
router.post('/getProducts', async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('lay_danh_sach_san_pham');
    if (error) return fail(res, error.message);
    return success(res, { products: data || [] });
  } catch (err) {
    console.error('getProducts error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Them san pham (admin)
router.post('/addProduct', requireAdmin, apiLimiter(60, 10), async (req, res) => {
  try {
    const { tenSanPham, gia, moTa, avt, keys } = req.body;

    if (!tenSanPham || !gia || !moTa) {
      return fail(res, 'Vui long dien day du thong tin.');
    }

    if (typeof tenSanPham !== 'string' || typeof gia !== 'string' || typeof moTa !== 'string') {
      return fail(res, 'Du lieu nhap vao khong hop le.');
    }

    if (tenSanPham.length > 200 || (moTa && moTa.length > 2000)) {
      return fail(res, 'Do dai nhap lieu qua lon.');
    }

    // Sinh ma tu DB function de tranh race condition
    const { data: maxRow } = await supabase
      .from('sanpham')
      .select('ma')
      .is('ngay_xoa', null)
      .order('ma', { ascending: false })
      .limit(1)
      .maybeSingle();

    let ma;
    if (maxRow && maxRow.ma) {
      const maxNum = parseInt(maxRow.ma, 10);
      if (!isNaN(maxNum)) {
        ma = String(maxNum + 1).padStart(6, '0');
      } else {
        ma = '000001';
      }
    } else {
      ma = '000001';
    }

    const { data, error } = await supabase.rpc('them_san_pham', {
      p_ma: ma,
      p_ten: tenSanPham,
      p_gia: gia,
      p_mo_ta: moTa,
      p_avatar: avt || '',
      p_danh_sach_key: keys || '',
    });

    if (error) {
      if (error.code === '23505') {
        return fail(res, 'Ma san pham bi trung. Vui long thu lai.');
      }
      return fail(res, error.message);
    }
    return success(res, { ...data, maSanPham: ma });
  } catch (err) {
    console.error('addProduct error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Cap nhat san pham (admin)
router.post('/updateProduct', requireAdmin, async (req, res) => {
  try {
    const { maSanPham, tenSanPham, gia, moTa, avt, keys, noiBat } = req.body;
    if (!maSanPham) return fail(res, 'Thieu ma san pham.');

    const { data, error } = await supabase.rpc('cap_nhat_san_pham', {
      p_ma: maSanPham,
      p_ten: tenSanPham || null,
      p_gia: gia || null,
      p_mo_ta: moTa || null,
      p_avatar: avt !== undefined ? avt : null,
      p_danh_sach_key: keys !== undefined ? keys : null,
      p_noi_bat: noiBat !== undefined ? noiBat : null,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('updateProduct error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Xoa san pham (admin)
router.post('/deleteProduct', requireAdmin, async (req, res) => {
  try {
    const { maSanPham } = req.body;
    if (!maSanPham) return fail(res, 'Thieu ma san pham.');

    const { data, error } = await supabase.rpc('xoa_san_pham', { p_ma: maSanPham });
    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('deleteProduct error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Lay key san pham (admin)
router.post('/getProductKeys', requireAdmin, async (req, res) => {
  try {
    const { maSanPham } = req.body;
    if (!maSanPham) return fail(res, 'Thieu ma san pham.');

    const { data, error } = await supabase.rpc('lay_key_san_pham', {
      p_ma: maSanPham,
      p_token: req.user.authToken,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('getProductKeys error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Kiem tra ton kho (yeu cau dang nhap)
router.post('/checkStock', requireAuth, async (req, res) => {
  try {
    const { items } = req.body;
    if (!items || !Array.isArray(items)) {
      return fail(res, 'Thieu thong tin kiem tra.');
    }

    const { data, error } = await supabase.rpc('kiem_tra_ton_kho', {
      p_danh_sach: items,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('checkStock error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

module.exports = router;
