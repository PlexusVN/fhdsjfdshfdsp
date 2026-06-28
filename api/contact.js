const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { apiLimiter } = require('../middleware/rateLimit');

// Gui lien he
router.post('/sendContact', apiLimiter(60, 5), async (req, res) => {
  try {
    const { tieuDe, noiDung, email } = req.body;

    if (!tieuDe || !noiDung) {
      return fail(res, 'Vui long nhap tieu de va noi dung.');
    }

    if (tieuDe.length > 200 || noiDung.length > 5000) {
      return fail(res, 'Do dai nhap lieu qua lon.');
    }

    const nguoiDungId = req.user ? req.user.id : null;

    const { data, error } = await supabase.rpc('gui_lien_he', {
      p_nguoi_dung_id: nguoiDungId,
      p_tieu_de: tieuDe,
      p_noi_dung: noiDung,
      p_email: email || (req.user ? req.user.email : ''),
    });

    if (error) return fail(res, error.message);
    return success(res, { message: 'Gui lien he thanh cong.' });
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

// Lay danh sach lien he (admin)
router.post('/getContacts', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('admin_lay_lien_he', {
      p_token: req.user.authToken,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

// Cap nhat lien he (admin)
router.post('/updateContact', requireAdmin, async (req, res) => {
  try {
    const { id, trangThai, phanHoi } = req.body;
    if (!id) return fail(res, 'Thieu ma lien he.');

    const { data, error } = await supabase.rpc('admin_cap_nhat_lien_he', {
      p_token: req.user.authToken,
      p_id: id,
      p_trang_thai: trangThai || null,
      p_phan_hoi: phanHoi || null,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    return fail(res, 'Loi ket noi den server.');
  }
});

module.exports = router;
