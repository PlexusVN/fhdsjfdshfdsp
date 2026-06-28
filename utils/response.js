function success(res, data = {}) {
  return res.json({ success: true, ...data });
}

function fail(res, message, status = 400) {
  return res.status(status).json({ success: false, message });
}

function error(res, message, status = 500) {
  return res.status(status).json({ success: false, message: 'Loi he thong.' });
}

module.exports = { success, fail, error };
