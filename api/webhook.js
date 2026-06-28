const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const config = require('../config/index');

// SePay Webhook handler
router.post('/', async (req, res) => {
  try {
    const data = req.body;
    // SePay gui API key qua header Authorization: Apikey <key>
    // hoac co the gui qua x-api-key
    let apiKey = req.headers['x-api-key'] || '';
    if (!apiKey) {
      const auth = req.headers['authorization'] || '';
      const match = auth.match(/^Apikey\s+(.+)$/i);
      if (match) apiKey = match[1].trim();
    }

    // Kiem tra API key (timing-safe)
    const expectedKey = config.sepay.apiKey;
    if (!expectedKey || apiKey.length !== expectedKey.length) {
      return res.status(401).json({ success: false, message: 'API key khong hop le.' });
    }

    let keyMatch = true;
    for (let i = 0; i < expectedKey.length; i++) {
      if (apiKey[i] !== expectedKey[i]) keyMatch = false;
    }

    if (!keyMatch) {
      return res.status(401).json({ success: false, message: 'API key khong hop le.' });
    }

    // Kiem tra du lieu co ban
    if (!data || !data.id) {
      return res.status(400).json({ success: false, message: 'Du lieu webhook khong hop le.' });
    }

    // Kiem tra duplicate transaction
    const transactionId = (data.transactionId || data.id || '').toString();
    if (!transactionId) {
      return res.status(400).json({ success: false, message: 'Thieu ma giao dich.' });
    }

    const { data: existingLog } = await supabase
      .from('webhooklog')
      .select('id')
      .eq('ma_giao_dich', transactionId)
      .maybeSingle();

    if (existingLog) {
      return res.json({ success: true, message: 'Giao dich da duoc xu ly truoc do.' });
    }

    const { data: result, error } = await supabase.rpc('xu_ly_webhook_sepay', {
      p_payload: JSON.stringify(data),
    });

    if (error) {
      console.error('Webhook RPC error:', error.message, JSON.stringify(error, null, 2));
      return res.status(500).json({ success: false, message: 'Loi xu ly webhook.' });
    }

    if (result && result.success === false) {
      console.error('Webhook RPC failed:', result.message || 'Unknown error');
      return res.status(500).json(result);
    }

    return res.json(result);
  } catch (err) {
    console.error('Webhook error:', err.message);
    return res.status(500).json({ success: false, message: 'Loi xu ly webhook.' });
  }
});

module.exports = router;
