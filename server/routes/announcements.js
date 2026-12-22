const express = require('express');

const router = express.Router();

router.all('*', (_req, res) => {
  res.status(501).json({ error: 'Announcements endpoint not implemented' });
});

module.exports = router;
