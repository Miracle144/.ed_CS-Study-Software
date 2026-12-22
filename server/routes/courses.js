const express = require('express');

const router = express.Router();

router.all('*', (_req, res) => {
  res.status(501).json({ error: 'Courses endpoint not implemented' });
});

module.exports = router;
