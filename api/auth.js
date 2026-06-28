const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { success, fail } = require('../utils/response');
const { requireAuth } = require('../middleware/auth');
const { apiLimiter } = require('../middleware/rateLimit');

// Dang ky
router.post('/register', apiLimiter(60, 10), async (req, res) => {
  try {
    const { hoten, username, email, password } = req.body;

    if (!hoten || !username || !email || !password) {
      return fail(res, 'Vui long dien day du thong tin.');
    }

    if (typeof hoten !== 'string' || typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      return fail(res, 'Du lieu nhap vao khong hop le.');
    }

    if (hoten.length > 100 || email.length > 254 || password.length > 100) {
      return fail(res, 'Do dai nhap lieu qua lon.');
    }

    if (password.length < 8) {
      return fail(res, 'Mat khau phai co it nhat 8 ky tu.');
    }

    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return fail(res, 'Mat khau phai gom chu hoa, chu thuong va so.');
    }

    if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
      return fail(res, 'Ten tai khoan chi gom chu, so, dau gach duoi (3-50 ky tu).');
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail(res, 'Email khong hop le.');
    }

    // Kiem tra ton tai
    const { data: existingUsername } = await supabase
      .from('nguoidung')
      .select('id')
      .eq('ten_dang_nhap', username)
      .is('ngay_xoa', null)
      .maybeSingle();

    const { data: existingEmail } = await supabase
      .from('nguoidung')
      .select('id')
      .eq('email', email)
      .is('ngay_xoa', null)
      .maybeSingle();

    if (existingUsername || existingEmail) {
      return fail(res, 'Ten dang nhap hoac email da ton tai.');
    }

    const { data, error } = await supabase.rpc('them_nguoi_dung', {
      p_ho_ten: hoten,
      p_ten_dang_nhap: username,
      p_email: email,
      p_mat_khau: password,
    });

    if (error) {
      console.error('Register RPC error:', error.message);
      return fail(res, 'Loi dang ky. Vui long thu lai.');
    }
    if (!data.success) return fail(res, data.message);

    const loginResult = await supabase.rpc('dang_nhap', {
      p_email_or_username: email,
      p_mat_khau: password,
    });

    if (loginResult.data && loginResult.data.success) {
      return success(res, { user: loginResult.data.user, message: data.message });
    }

    return success(res, { message: 'Dang ky thanh cong! Vui long dang nhap.' });
  } catch (err) {
    console.error('Register error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Dang nhap
router.post('/login', apiLimiter(60, 20), async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return fail(res, 'Vui long nhap email hoac ten tai khoan va mat khau.');
    }

    const { data, error } = await supabase.rpc('dang_nhap', {
      p_email_or_username: email,
      p_mat_khau: password,
    });

    if (error) {
      console.error('Login RPC error:', error.message);
      return fail(res, 'Tai khoan hoac mat khau khong dung.');
    }
    if (!data.success) return fail(res, data.message);

    return success(res, { user: data.user, message: data.message });
  } catch (err) {
    console.error('Login error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Dang xuat
router.post('/logout', requireAuth, async (req, res) => {
  try {
    await supabase.rpc('dang_xuat', { p_token: req.user.authToken });
    return success(res, { message: 'Da dang xuat.' });
  } catch (err) {
    return success(res, { message: 'Da dang xuat.' });
  }
});

// Doi mat khau
router.post('/changePassword', requireAuth, apiLimiter(30, 5), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return fail(res, 'Vui long dien day du thong tin.');
    }

    if (newPassword.length < 8) {
      return fail(res, 'Mat khau moi phai co it nhat 8 ky tu.');
    }

    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return fail(res, 'Mat khau moi phai gom chu hoa, chu thuong va so.');
    }

    const { data, error } = await supabase.rpc('doi_mat_khau', {
      p_token: req.user.authToken,
      p_mat_khau_cu: currentPassword,
      p_mat_khau_moi: newPassword,
    });

    if (error) {
      console.error('ChangePassword RPC error:', error.message);
      return fail(res, 'Loi doi mat khau. Vui long thu lai.');
    }
    if (!data.success) return fail(res, data.message);

    return success(res, {
      message: data.message,
      newAuthToken: data.newAuthToken,
      user: data.user,
    });
  } catch (err) {
    console.error('ChangePassword error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Refresh token
router.post('/refreshToken', apiLimiter(60, 10), async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return fail(res, 'Thieu refresh token.');

    const { data, error } = await supabase.rpc('refresh_token', {
      p_refresh_token: refreshToken,
    });

    if (error) {
      console.error('RefreshToken RPC error:', error.message);
      return fail(res, 'Refresh token khong hop le.');
    }
    if (!data.success) return fail(res, data.message);

    return success(res, { authToken: data.authToken, refreshToken: data.refreshToken });
  } catch (err) {
    console.error('RefreshToken error:', err.message);
    return fail(res, 'Loi ket noi den server.');
  }
});

// Kiem tra token
router.post('/verifyToken', apiLimiter(60, 30), async (req, res) => {
  try {
    const token = req.body.authToken || '';
    if (!token) return success(res, { valid: false });

    const { data, error } = await supabase.rpc('kiem_tra_token', { p_token: token });

    if (error || !data.success) {
      return success(res, { valid: false });
    }

    return success(res, { valid: true, user: data.user });
  } catch (err) {
    console.error('VerifyToken error:', err.message);
    return success(res, { valid: false });
  }
});

module.exports = router;
