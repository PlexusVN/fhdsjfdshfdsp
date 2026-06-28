const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { requireAdmin } = require('../middleware/auth');
const { apiLimiter } = require('../middleware/rateLimit');

// Lay danh sach tai ve
router.post('/getDownloads', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('taive')
      .select('id, ma, ten, phien_ban, link, ngay_tao')
      .is('ngay_xoa', null)
      .order('ngay_tao', { ascending: false });
    if (error) return fail(res, error.message);
    const downloads = (data || []).map(tv => {
      const numId = parseInt(tv.ma.replace(/\D/g, ''), 10);
      const id = numId && numId > 0 ? numId : tv.id;
      return {
        id: id,
        maTai: tv.ma,
        tenPhanMem: tv.ten,
        phienBan: tv.phien_ban,
        linkTai: tv.link,
        ngayTao: tv.ngay_tao,
      };
    });
    return success(res, { downloads });
  } catch (err) {
    console.error('getDownloads error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Them tai ve (admin)
router.post('/addDownload', requireAdmin, apiLimiter(60, 10), async (req, res) => {
  try {
    const { tenPhanMem, phienBan, linkTai } = req.body;

    if (!tenPhanMem || !phienBan) {
      return fail(res, 'Vui long dien day du thong tin.');
    }

    if (typeof tenPhanMem !== 'string' || typeof phienBan !== 'string') {
      return fail(res, 'Du lieu nhap vao khong hop le.');
    }

    if (tenPhanMem.length > 200 || (phienBan && phienBan.length > 50)) {
      return fail(res, 'Do dai nhap lieu qua lon.');
    }

    const { data: maxRow2 } = await supabase
      .from('taive')
      .select('ma')
      .is('ngay_xoa', null)
      .order('ma', { ascending: false })
      .limit(1)
      .maybeSingle();

    let ma;
    if (maxRow2 && maxRow2.ma) {
      const maxNum = parseInt(maxRow2.ma, 10);
      if (!isNaN(maxNum)) {
        ma = String(maxNum + 1).padStart(6, '0');
      } else {
        ma = '000001';
      }
    } else {
      ma = '000001';
    }

    const { data, error } = await supabase.rpc('them_tai_ve', {
      p_ma: ma,
      p_ten: tenPhanMem,
      p_phien_ban: phienBan,
      p_link: linkTai || '',
    });

    if (error) {
      if (error.code === '23505') {
        return fail(res, 'Ma tai ve bi trung. Vui long thu lai.');
      }
      return fail(res, error.message);
    }
    return success(res, { ...data, maTai: ma });
  } catch (err) {
    console.error('addDownload error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Cap nhat tai ve (admin)
router.post('/updateDownload', requireAdmin, async (req, res) => {
  try {
    const { maTai, tenPhanMem, phienBan, linkTai } = req.body;
    if (!maTai) return fail(res, 'Thieu ma tai ve.');

    const { data, error } = await supabase.rpc('cap_nhat_tai_ve', {
      p_ma: maTai,
      p_ten: tenPhanMem || null,
      p_phien_ban: phienBan || null,
      p_link: linkTai !== undefined ? linkTai : null,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('updateDownload error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Xoa tai ve (admin)
router.post('/deleteDownload', requireAdmin, async (req, res) => {
  try {
    const { maTai } = req.body;
    if (!maTai) return fail(res, 'Thieu ma tai ve.');

    const { data, error } = await supabase.rpc('xoa_tai_ve', { p_ma: maTai });
    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('deleteDownload error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

module.exports = router;
