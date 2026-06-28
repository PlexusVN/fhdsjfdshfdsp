const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { requireAuth } = require('../middleware/auth');
const { apiLimiter } = require('../middleware/rateLimit');

router.post('/createOrder', requireAuth, apiLimiter(30, 3), async (req, res) => {
  try {
    const { items, paymentId, skipBalance, voucherCode, idempotencyKey } = req.body;
    const userId = req.user.id;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return fail(res, 'Thieu thong tin thanh toan.');
    }

    if (items.length > 50) {
      return fail(res, 'Qua nhieu san pham trong mot don hang (toi da 50).');
    }

    // Atomic idempotency check: ghi log truoc khi xu ly
    if (idempotencyKey) {
      const { data: insertLog, error: logErr } = await supabase
        .from('loghethong')
        .insert({
          hanh_dong: 'idem_createorder_' + idempotencyKey,
          nguoi_dung_id: userId,
          mo_ta: 'createOrder attempt',
        })
        .select('id');

      if (logErr && logErr.code === '23505') {
        return fail(res, 'Yeu cau trung lap.');
      }
      if (logErr) throw logErr;
    }

    let total = 0;
    const productLookups = [];

    for (const item of items) {
      const maSanPham = item.maSanPham;
      const tenSanPham = item.tenSanPham;
      const rawQty = parseInt(item.qty);
      const qty = (!isNaN(rawQty) && rawQty > 0) ? rawQty : 1;

      if (qty < 1 || qty > 100) {
        return fail(res, 'So luong khong hop le.');
      }

      const { data: product, error: productErr } = await supabase
        .from('sanpham')
        .select('id, ten, gia')
        .eq('ma', maSanPham)
        .is('ngay_xoa', null)
        .maybeSingle();

      if (productErr || !product) {
        return fail(res, 'Khong tim thay san pham: ' + (tenSanPham || maSanPham));
      }

      let price;
      if (typeof product.gia === 'string') {
        price = parseInt(product.gia.replace(/\D/g, '')) || 0;
      } else if (typeof product.gia === 'number') {
        price = product.gia;
      } else {
        price = 0;
      }

      if (price <= 0 || price > 999999999) {
        return fail(res, 'Gia san pham khong dung dinh dang.');
      }

      const { count: availableCount, error: countErr } = await supabase
        .from('keysanpham')
        .select('*', { count: 'exact', head: true })
        .eq('san_pham_id', product.id)
        .eq('da_ban', false)
        .is('ngay_xoa', null);

      if (countErr) throw countErr;

      if (availableCount < qty) {
        if (skipBalance && paymentId) {
          await supabase
            .from('lichsuthanhtoan')
            .update({ trang_thai: 'cancelled' })
            .eq('ma_giao_dich', paymentId)
            .eq('nguoi_dung_id', userId);

          const { data: payData } = await supabase
            .from('lichsuthanhtoan')
            .select('so_tien')
            .eq('ma_giao_dich', paymentId)
            .single();

          if (payData) {
            await supabase.rpc('cong_so_du', {
              p_token: req.user.authToken,
              p_so_tien: payData.so_tien,
            });
          }

          return fail(res, 'San pham "' + product.ten + '" da het hang. Giao dich da duoc huy va tien da duoc hoan.');
        }

        return fail(res, 'San pham "' + product.ten + '" khong du hang.');
      }

      total += price * qty;

      productLookups.push({
        productId: product.id,
        ten: product.ten,
        price,
        qty,
      });
    }

    let discount = 0;
    let voucherId = null;

    if (voucherCode) {
      // Validate voucher directly
      const { data: voucherData } = await supabase
        .from('voucher')
        .select('id, loai, gia_tri, so_luong, da_dung, ngay_het_han, trang_thai, so_lan_moi_tai_khoan')
        .eq('ma', voucherCode)
        .is('ngay_xoa', null)
        .maybeSingle();

      if (!voucherData) {
        return fail(res, 'Ma giam gia khong ton tai.');
      }

      if (voucherData.trang_thai !== 'active') {
        return fail(res, 'Ma giam gia da bi vo hieu hoa.');
      }

      if (voucherData.so_luong > 0 && voucherData.da_dung >= voucherData.so_luong) {
        return fail(res, 'Ma giam gia da het luot su dung.');
      }

      if (voucherData.ngay_het_han && new Date(voucherData.ngay_het_han) < new Date()) {
        return fail(res, 'Ma giam gia da het han.');
      }

      if (voucherData.so_lan_moi_tai_khoan > 0) {
        const { count: usageCount } = await supabase
          .from('lichsudungvoucher')
          .select('*', { count: 'exact', head: true })
          .eq('voucher_id', voucherData.id)
          .eq('nguoi_dung_id', userId);
        if (usageCount >= voucherData.so_lan_moi_tai_khoan) {
          return fail(res, 'Ban da dung het so lan cho ma nay (toi da ' + voucherData.so_lan_moi_tai_khoan + ' lan/tai khoan).');
        }
      }

      if (voucherData.loai === 'percent') {
        discount = Math.floor(total * Math.min(voucherData.gia_tri, 100) / 100);
      } else {
        discount = Math.min(voucherData.gia_tri, total);
      }

      voucherId = voucherData.id;
    }

    const finalAmount = total - discount;

    // Kiem tra payment
    if (skipBalance) {
      if (!paymentId) {
        return fail(res, 'Thieu thong tin thanh toan.');
      }

      const { data: paymentResult } = await supabase
        .rpc('kiem_tra_thanh_toan', {
          p_token: req.user.authToken,
          p_ma_giao_dich: paymentId,
        });

      if (!paymentResult || !paymentResult.success) {
        return fail(res, 'Giao dich chua duoc thanh toan hoac khong hop le.');
      }
      if (paymentResult.status !== 'paid' || paymentResult.loai !== 'buynow' || paymentResult.amount < finalAmount) {
        return fail(res, 'Giao dich chua duoc thanh toan hoac khong hop le.');
      }

      await supabase
        .from('lichsuthanhtoan')
        .update({ trang_thai: 'processing' })
        .eq('ma_giao_dich', paymentId)
        .eq('trang_thai', 'paid');
    }

    // Tao don hang
    const { data: order, error: orderErr } = await supabase
      .from('donhang')
      .insert({
        nguoi_dung_id: userId,
        tong_tien: total,
        giam_gia: discount,
        trang_thai: 'Hoan thanh',
        phuong_thuc: skipBalance ? 'transfer' : 'balance',
      })
      .select()
      .single();

    if (orderErr) throw orderErr;

    const orderId = order.id;
    const allKeys = [];
    const orderDetails = [];

    // Gán keys (batch SELECT tranh N+1)
    for (const lookup of productLookups) {
      const { productId, ten, price, qty } = lookup;

      const { data: keys, error: keysErr } = await supabase
        .from('keysanpham')
        .select('id, key_value')
        .eq('san_pham_id', productId)
        .eq('da_ban', false)
        .is('ngay_xoa', null)
        .order('ngay_tao', { ascending: true })
        .limit(qty);

      if (keysErr || !keys || keys.length < qty) {
        await supabase.from('donhang').update({ trang_thai: 'Da huy' }).eq('id', orderId);
        return fail(res, 'Khong du key cho san pham "' + ten + '".');
      }

      for (const key of keys) {
        allKeys.push(key.key_value);
        orderDetails.push({
          don_hang_id: orderId,
          san_pham_id: productId,
          ten_san_pham: ten,
          gia: price,
          so_luong: 1,
          key_id: key.id,
          key_value: key.key_value,
        });
      }
    }

    // Insert order details
    const { error: detailsErr } = await supabase
      .from('chitietdonhang')
      .insert(orderDetails);

    if (detailsErr) {
      await supabase.from('donhang').update({ trang_thai: 'Da huy' }).eq('id', orderId);
      throw detailsErr;
    }

    // Mark keys as sold (batch UPDATE tranh N+1)
    const keyIds = orderDetails.map(d => d.key_id);
    const { data: updatedKeys, error: updateErr } = await supabase
      .from('keysanpham')
      .update({
        da_ban: true,
        don_hang_id: orderId,
        nguoi_mua: userId,
        ngay_ban: new Date().toISOString(),
      })
      .in('id', keyIds)
      .eq('da_ban', false)
      .select('id');

    if (updateErr || !updatedKeys || updatedKeys.length !== keyIds.length) {
      await supabase.from('donhang').update({ trang_thai: 'Da huy' }).eq('id', orderId);
      return fail(res, 'He thong bi loi. Vui long thu lai.');
    }

    // Giam gia voucher
    if (voucherId) {
      await supabase.from('lichsudungvoucher').insert({
        voucher_id: voucherId,
        nguoi_dung_id: userId,
        don_hang_id: orderId,
      });
    }

    // Complete payment
    if (skipBalance && paymentId) {
      await supabase
        .from('lichsuthanhtoan')
        .update({ trang_thai: 'completed' })
        .eq('ma_giao_dich', paymentId)
        .eq('nguoi_dung_id', userId);
    }

    // Tru tien bang balance (atomic optimistic lock)
    if (!skipBalance) {
      let deducted = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        const { data: currentUser } = await supabase
          .from('nguoidung')
          .select('so_du')
          .eq('id', userId)
          .single();

        if (!currentUser || currentUser.so_du < finalAmount) {
          await supabase.from('donhang').update({ trang_thai: 'Da huy' }).eq('id', orderId);
          return fail(res, 'So du khong du de thanh toan.');
        }

        const newBalance = currentUser.so_du - finalAmount;
        const { data: upd, error: updErr } = await supabase
          .from('nguoidung')
          .update({ so_du: newBalance, ngay_cap_nhat: new Date().toISOString() })
          .eq('id', userId)
          .eq('so_du', currentUser.so_du)
          .select('id');

        if (upd && upd.length > 0) {
          deducted = true;
          break;
        }
        // Race condition: balance changed, retry
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      if (!deducted) {
        await supabase.from('donhang').update({ trang_thai: 'Da huy' }).eq('id', orderId);
        return fail(res, 'Giao dich that bai do xung dot. Vui long thu lai.');
      }
    }

    // Tang luot_mua (atomic)
    for (const lookup of productLookups) {
      await supabase.rpc('tang_luot_mua', {
        p_san_pham_id: lookup.productId,
        p_so_luong: lookup.qty,
      });
    }

    // Cap nhat idempotency log (da hoan thanh)
    if (idempotencyKey) {
      await supabase
        .from('loghethong')
        .update({ mo_ta: 'Don hang: ' + orderId })
        .eq('hanh_dong', 'idem_createorder_' + idempotencyKey);
    }

    const { data: updatedUser } = await supabase
      .from('nguoidung')
      .select('so_du')
      .eq('id', userId)
      .single();

    return success(res, {
      message: 'Thanh toan thanh cong!',
      newBalance: updatedUser ? updatedUser.so_du : 0,
      keys: allKeys,
      giamGia: discount,
      donHangId: orderId,
    });

  } catch (err) {
    console.error('createOrder error:', err);
    return fail(res, 'Loi ket noi den server.');
  }
});

router.post('/getOrders', requireAuth, async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('lay_don_hang', {
      p_token: req.user.authToken,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('getOrders error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

router.post('/getOrderKey', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) return fail(res, 'Thieu ma don hang.');

    const { data, error } = await supabase.rpc('lay_key_don_hang', {
      p_token: req.user.authToken,
      p_don_hang_id: orderId,
    });

    if (error) return fail(res, error.message);
    return success(res, data);
  } catch (err) {
    console.error('getOrderKey error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

module.exports = router;
