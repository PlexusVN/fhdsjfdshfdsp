const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { apiLimiter } = require('../middleware/rateLimit');

// Dashboard
router.post('/getAdminDashboard', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('admin_lay_thong_ke', {
      p_token: req.user.authToken,
    });

    if (error) return fail(res, error.message);
    return success(res, data.dashboard || data);
  } catch (err) {
    console.error('getAdminDashboard error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Danh sach nguoi dung
router.post('/getUsers', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('admin_lay_tat_ca_nguoi_dung', {
      p_token: req.user.authToken,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('getUsers error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Nap tien cho user
router.post('/adminDeposit', requireAdmin, apiLimiter(60, 10), async (req, res) => {
  try {
    const { identifier, amount } = req.body;

    if (!identifier || typeof identifier !== 'string') {
      return fail(res, 'Vui long nhap ten dang nhap hoac email.');
    }
    if (!amount || typeof amount !== 'number' || amount <= 0 || amount > 1000000000 || !Number.isFinite(amount)) {
      return fail(res, 'So tien khong hop le (toi da 1 ty).');
    }

    const cleanId = identifier.replace(/'/g, "''");

    const { data, error } = await supabase.rpc('admin_nap_tien', {
      p_token: req.user.authToken,
      p_ten_dang_nhap_hoac_email: cleanId,
      p_so_tien: amount,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('adminDeposit error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Cap nhat trang thai user
router.post('/updateUserStatus', requireAdmin, apiLimiter(60, 20), async (req, res) => {
  try {
    const { identifier, newStatus } = req.body;

    if (!identifier || typeof identifier !== 'string') {
      return fail(res, 'Thieu thong tin.');
    }
    if (!newStatus || typeof newStatus !== 'string') {
      return fail(res, 'Thieu trang thai moi.');
    }

    const validStatuses = ['active', 'inactive', 'banned'];
    if (!validStatuses.includes(newStatus)) {
      return fail(res, 'Trang thai khong hop le.');
    }

    // Resolve identifier: ten_dang_nhap → email → id
    let username = null;
    const { data: byUsername } = await supabase
      .from('nguoidung')
      .select('ten_dang_nhap')
      .eq('ten_dang_nhap', identifier)
      .is('ngay_xoa', null)
      .maybeSingle();

    if (byUsername) {
      username = byUsername.ten_dang_nhap;
    } else {
      const { data: byEmail } = await supabase
        .from('nguoidung')
        .select('ten_dang_nhap')
        .eq('email', identifier)
        .is('ngay_xoa', null)
        .maybeSingle();

      if (byEmail) {
        username = byEmail.ten_dang_nhap;
      } else {
        const { data: byId } = await supabase
          .from('nguoidung')
          .select('ten_dang_nhap')
          .eq('id', identifier)
          .is('ngay_xoa', null)
          .maybeSingle();

        if (byId) {
          username = byId.ten_dang_nhap;
        }
      }
    }

    if (!username) {
      return fail(res, 'Khong tim thay nguoi dung.');
    }

    const { data, error } = await supabase.rpc('admin_cap_nhat_trang_thai_nguoi_dung', {
      p_token: req.user.authToken,
      p_ten_dang_nhap: username,
      p_trang_thai_moi: newStatus,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('updateUserStatus error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Thong bao (public - khong yeu cau auth)
router.post('/getNotification', async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('admin_lay_thong_bao');
    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('getNotification error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

router.post('/setNotification', requireAdmin, async (req, res) => {
  try {
    const { content, active } = req.body;
    if (!content && active !== false) {
      return fail(res, 'Vui long nhap noi dung thong bao.');
    }

    const { data, error } = await supabase.rpc('admin_tao_thong_bao', {
      p_token: req.user.authToken,
      p_noi_dung: content || '',
      p_kich_hoat: active === true || active === 'true',
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('setNotification error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Voucher
router.post('/validateVoucher', requireAuth, async (req, res) => {
  try {
    const { maVoucher, thanhTien } = req.body;
    if (!maVoucher || typeof maVoucher !== 'string') return fail(res, 'Vui long nhap ma giam gia.');

    const userId = req.user.id;
    const total = typeof thanhTien === 'number' ? thanhTien : 0;

    // Validate voucher directly instead of using broken RPC
    const { data: voucherData } = await supabase
      .from('voucher')
      .select('id, ma, loai, gia_tri, so_luong, da_dung, ngay_het_han, trang_thai, so_lan_moi_tai_khoan')
      .eq('ma', maVoucher)
      .is('ngay_xoa', null)
      .maybeSingle();

    if (!voucherData) {
      return success(res, { success: false, message: 'Ma giam gia khong ton tai.' });
    }

    if (voucherData.trang_thai !== 'active') {
      return success(res, { success: false, message: 'Ma giam gia da bi vo hieu hoa.' });
    }

    if (voucherData.so_luong > 0 && voucherData.da_dung >= voucherData.so_luong) {
      return success(res, { success: false, message: 'Ma giam gia da het luot su dung.' });
    }

    if (voucherData.ngay_het_han && new Date(voucherData.ngay_het_han) < new Date()) {
      return success(res, { success: false, message: 'Ma giam gia da het han.' });
    }

    if (voucherData.so_lan_moi_tai_khoan > 0) {
      const { count: usageCount } = await supabase
        .from('lichsudungvoucher')
        .select('*', { count: 'exact', head: true })
        .eq('voucher_id', voucherData.id)
        .eq('nguoi_dung_id', userId);
      if (usageCount >= voucherData.so_lan_moi_tai_khoan) {
        return success(res, {
          success: false,
          message: 'Ban da dung het so lan cho ma nay (toi da ' + voucherData.so_lan_moi_tai_khoan + ' lan/tai khoan).'
        });
      }
    }

    let giam;
    if (voucherData.loai === 'percent') {
      giam = Math.floor(total * Math.min(voucherData.gia_tri, 100) / 100);
    } else {
      giam = Math.min(voucherData.gia_tri, total);
    }

    return success(res, {
      success: true,
      maVoucher: voucherData.ma,
      loai: voucherData.loai,
      giaTri: voucherData.gia_tri,
      giam: giam,
      tongSauGiam: Math.max(0, total - giam),
      soLuong: voucherData.so_luong,
      daDung: voucherData.da_dung,
      conLai: Math.max(0, voucherData.so_luong - voucherData.da_dung),
      soLanTk: voucherData.so_lan_moi_tai_khoan
    });
  } catch (err) {
    console.error('validateVoucher error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

router.post('/saveVoucher', requireAdmin, async (req, res) => {
  try {
    const { maVoucher, loai, giaTri, soLuong, ngayHetHan, trangThai, soLanTk } = req.body;

    if (!maVoucher || typeof maVoucher !== 'string' || !loai || !giaTri) {
      return fail(res, 'Vui long nhap day du thong tin.');
    }

    const giaTriNum = parseFloat(giaTri);
    if (isNaN(giaTriNum) || giaTriNum <= 0) {
      return fail(res, 'Gia tri voucher khong hop le.');
    }

    const code = maVoucher.toUpperCase();
    const soLuongInt = parseInt(soLuong) || 0;
    const soLanTkInt = soLanTk !== undefined ? parseInt(soLanTk) : 0;

    // Upsert directly: clear ngay_xoa and reset da_dung when re-creating
    const { data: existing } = await supabase
      .from('voucher')
      .select('id')
      .eq('ma', code)
      .maybeSingle();

    if (existing) {
      // Update existing (including soft-deleted ones)
      const { error } = await supabase
        .from('voucher')
        .update({
          loai: loai,
          gia_tri: giaTriNum,
          so_luong: soLuongInt,
          ngay_het_han: ngayHetHan || null,
          trang_thai: trangThai || 'active',
          so_lan_moi_tai_khoan: soLanTkInt,
          ngay_xoa: null,
          da_dung: 0,
          ngay_cap_nhat: new Date().toISOString(),
        })
        .eq('id', existing.id);

      if (error) return fail(res, error.message);
    } else {
      // Insert new
      const { error } = await supabase
        .from('voucher')
        .insert({
          ma: code,
          loai: loai,
          gia_tri: giaTriNum,
          so_luong: soLuongInt,
          ngay_het_han: ngayHetHan || null,
          trang_thai: trangThai || 'active',
          so_lan_moi_tai_khoan: soLanTkInt,
        });

      if (error) return fail(res, error.message);
    }

    return success(res, { success: true, message: 'Da luu ma giam gia.' });
  } catch (err) {
    console.error('saveVoucher error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

router.post('/deleteVoucher', requireAdmin, async (req, res) => {
  try {
    const { maVoucher } = req.body;
    if (!maVoucher || typeof maVoucher !== 'string') return fail(res, 'Thieu ma giam gia.');

    const { data, error } = await supabase.rpc('admin_xoa_voucher', {
      p_token: req.user.authToken,
      p_ma: maVoucher,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('deleteVoucher error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Deposits (admin)
router.post('/getDeposits', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('admin_lay_tat_ca_nap_tien', {
      p_token: req.user.authToken,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('getDeposits error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

module.exports = router;
