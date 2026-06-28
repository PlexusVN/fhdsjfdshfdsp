const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { authenticate } = require('../middleware/auth');

router.post('/getAllData', authenticate, async (req, res) => {
  try {
    const token = req.headers.authorization?.slice(7) || req.body?.authToken || '';
    let v_nguoi_dung = null;
    let v_la_admin = false;

    if (token) {
      const { data: authData } = await supabase.rpc('kiem_tra_token', { p_token: token });
      if (authData && authData.success) {
        v_nguoi_dung = authData.user;
        v_la_admin = authData.user.role === 'admin';
      }
    }

    // Products
    const { data: products } = await supabase
      .from('sanpham')
      .select('id, ma, ten, gia, mo_ta, vai_tro, avatar, ngay_tao, luot_mua, noi_bat, so_luong_key')
      .is('ngay_xoa', null)
      .order('noi_bat', { ascending: false })
      .order('ngay_tao', { ascending: false });

    const v_products = (products || []).map(sp => {
      const numId = parseInt(sp.ma.replace(/\D/g, ''), 10);
      const id = numId && numId > 0 ? numId : sp.id;
      return {
        id: id,
        maSanPham: sp.ma,
        tenSanPham: sp.ten,
        gia: sp.gia,
        moTa: sp.mo_ta,
        role: sp.vai_tro,
        avt: sp.avatar,
        ngayTao: sp.ngay_tao,
        luotMua: sp.luot_mua,
        noiBat: sp.noi_bat,
        conLai: sp.so_luong_key,
      };
    });

    // Downloads
    const { data: downloads } = await supabase
      .from('taive')
      .select('id, ma, ten, phien_ban, link, ngay_tao')
      .is('ngay_xoa', null)
      .order('ngay_tao', { ascending: false });

    const v_downloads = (downloads || []).map(tv => {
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

    // Notification
    const { data: notif } = await supabase
      .from('thongbao')
      .select('id, noi_dung, ngay_tao, kich_hoat')
      .eq('kich_hoat', true)
      .order('ngay_tao', { ascending: false })
      .limit(1)
      .maybeSingle();

    const v_notification = notif ? {
      id: notif.id,
      content: notif.noi_dung,
      createdAt: notif.ngay_tao,
      active: notif.kich_hoat,
    } : null;

    const result = {
      products: v_products,
      downloads: v_downloads,
      notification: v_notification,
    };

    if (v_nguoi_dung) {
      result.user = v_nguoi_dung;

      // Orders
      const { data: orders } = await supabase
        .from('donhang')
        .select('id, tong_tien, giam_gia, trang_thai, ngay_tao, chitietdonhang!inner(id, ten_san_pham, gia, key_value, so_luong)')
        .eq('nguoi_dung_id', v_nguoi_dung.id)
        .is('ngay_xoa', null)
        .order('ngay_tao', { ascending: false });

      result.orders = [];
      if (orders) {
        for (const dh of orders) {
          for (const ct of dh.chitietdonhang || []) {
            result.orders.push({
              id: dh.id,
              sanPham: ct.ten_san_pham,
              gia: ct.gia,
              key: ct.key_value,
              trangThai: dh.trang_thai,
              thoiGian: dh.ngay_tao,
              tongTien: dh.tong_tien,
            });
          }
        }
      }

      // Deposits
      const { data: deposits } = await supabase
        .from('lichsunaptien')
        .select('ma_giao_dich, nguoi_dung_id, so_tien, ghi_chu, ngay_tao')
        .eq('nguoi_dung_id', v_nguoi_dung.id)
        .is('ngay_xoa', null)
        .order('ngay_tao', { ascending: false });

      result.deposits = (deposits || []).map(lnt => ({
        id: lnt.ma_giao_dich,
        userId: lnt.nguoi_dung_id,
        amount: lnt.so_tien,
        note: lnt.ghi_chu,
        time: lnt.ngay_tao,
      }));

      // Payment history
      const { data: paymentHistory } = await supabase
        .from('lichsuthanhtoan')
        .select('ma_giao_dich, so_tien, trang_thai, loai, ngay_tao')
        .eq('nguoi_dung_id', v_nguoi_dung.id)
        .neq('trang_thai', 'pending')
        .is('ngay_xoa', null)
        .order('ngay_tao', { ascending: false })
        .limit(50);

      result.paymentHistory = (paymentHistory || []).map(lst => ({
        id: lst.ma_giao_dich,
        amount: lst.so_tien,
        status: lst.trang_thai,
        loai: lst.loai,
        time: lst.ngay_tao,
      }));

      // Active payment — ưu tiên pending, fallback paid gần đây
      var activePay = null;
      const { data: pendingPay } = await supabase
        .from('lichsuthanhtoan')
        .select('*')
        .eq('nguoi_dung_id', v_nguoi_dung.id)
        .eq('trang_thai', 'pending')
        .is('ngay_xoa', null)
        .order('ngay_tao', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pendingPay) {
        activePay = pendingPay;
      } else {
        // Kiểm tra payment vừa được paid trong 30 giây
        const thirtySecAgo = new Date(Date.now() - 30000).toISOString();
        const { data: recentPaidPay } = await supabase
          .from('lichsuthanhtoan')
          .select('*')
          .eq('nguoi_dung_id', v_nguoi_dung.id)
          .eq('trang_thai', 'paid')
          .gte('ngay_cap_nhat', thirtySecAgo)
          .is('ngay_xoa', null)
          .order('ngay_tao', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (recentPaidPay) activePay = recentPaidPay;
      }

      if (activePay) {
        const endTime = activePay.thoi_gian_het_han ? new Date(activePay.thoi_gian_het_han).getTime() : 0;
        if (activePay.trang_thai === 'paid' || (endTime > 0 && Date.now() < endTime)) {
          result.activePayment = {
            paymentId: activePay.ma_giao_dich,
            amount: activePay.so_tien,
            content: activePay.noi_dung,
            qrUrl: activePay.ma_qr || '',
            bankCode: activePay.ma_ngan_hang || 'MB',
            bankAccount: activePay.so_tai_khoan || '0342145707',
            bankName: activePay.chu_tai_khoan || 'TRAN MINH KHAI',
            status: activePay.trang_thai,
            balanceAtCreation: activePay.so_du_truoc_giao_dich || 0,
            endTime: endTime,
            loai: activePay.loai,
          };
        } else {
          try {
            await supabase.from('lichsuthanhtoan').update({ trang_thai: 'expired' }).eq('id', activePay.id);
          } catch (e) {
            console.error('Failed to expire payment:', e.message);
          }
        }
      }

      // Admin data
      if (v_la_admin) {
        const { data: users } = await supabase
          .from('nguoidung')
          .select('id, ho_ten, email, ngay_tao, so_du, vai_tro, trang_thai, ten_dang_nhap')
          .is('ngay_xoa', null);

        result.users = (users || []).map(nd => ({
          id: nd.id,
          hoten: nd.ho_ten,
          email: nd.email,
          ngayTao: nd.ngay_tao,
          sodu: nd.so_du,
          vaiTro: nd.vai_tro,
          trangThai: nd.trang_thai,
          username: nd.ten_dang_nhap,
        }));

        const { count: totalUsers } = await supabase
          .from('nguoidung').select('*', { count: 'exact', head: true }).is('ngay_xoa', null);

        const { count: totalProducts } = await supabase
          .from('sanpham').select('*', { count: 'exact', head: true }).is('ngay_xoa', null);

        const { data: depSum } = await supabase
          .from('lichsunaptien').select('so_tien').is('ngay_xoa', null);

        const { data: revData } = await supabase
          .from('donhang')
          .select('tong_tien, giam_gia')
          .eq('trang_thai', 'Hoan thanh')
          .is('ngay_xoa', null);

        const { count: orderCount } = await supabase
          .from('donhang').select('*', { count: 'exact', head: true }).is('ngay_xoa', null);

        result.adminDashboard = {
          totalUsers: totalUsers || 0,
          totalProducts: totalProducts || 0,
          totalDeposits: (depSum || []).reduce((s, r) => s + Number(r.so_tien || 0), 0),
          depositCount: (depSum || []).length,
          totalRevenue: (revData || []).reduce((s, r) => s + Number(r.tong_tien || 0) - Number(r.giam_gia || 0), 0),
          orderCount: orderCount || 0,
        };

        const { data: vouchers } = await supabase
          .from('voucher')
          .select('ma, loai, gia_tri, ngay_tao, so_luong, ngay_het_han, da_dung, trang_thai, so_lan_moi_tai_khoan')
          .is('ngay_xoa', null);

        result.vouchers = (vouchers || []).map(vc => ({
          maGiamGia: vc.ma,
          loai: vc.loai,
          giaTri: vc.gia_tri,
          ngayTao: vc.ngay_tao,
          soLuong: vc.so_luong,
          ngayHetHan: vc.ngay_het_han,
          daDung: vc.da_dung,
          trangThai: vc.trang_thai,
          soLanTk: vc.so_lan_moi_tai_khoan,
        }));

        const { data: allDeposits } = await supabase
          .from('lichsunaptien')
          .select('ma_giao_dich, nguoi_dung_id, so_tien, ghi_chu, ngay_tao')
          .is('ngay_xoa', null)
          .order('ngay_tao', { ascending: false });

        result.allDeposits = (allDeposits || []).map(lnt => ({
          id: lnt.ma_giao_dich,
          userId: lnt.nguoi_dung_id,
          amount: lnt.so_tien,
          note: lnt.ghi_chu,
          time: lnt.ngay_tao,
        }));
      }
    }

    return success(res, result);
  } catch (err) {
    console.error('getAllData error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

router.post('/getUserInfo', authenticate, async (req, res) => {
  try {
    if (!req.user) return success(res, { user: null });
    return success(res, { user: req.user });
  } catch (err) {
    console.error('getUserInfo error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

module.exports = router;
