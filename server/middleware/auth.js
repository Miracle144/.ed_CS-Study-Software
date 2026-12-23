const jwt = require('jsonwebtoken');
const { z } = require('zod');

const tokenPayloadSchema = z.object({
  sub: z.string().min(1),
  role: z.enum(['student', 'content_manager', 'admin']),
  tier: z.enum(['free', 'standard', 'founder']),
});

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET must be set to authenticate requests');
  }

  return process.env.JWT_SECRET;
}

function requireAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);

  if (!match) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(match[1], getJwtSecret());
    const parsedPayload = tokenPayloadSchema.safeParse(payload);

    if (!parsedPayload.success) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user = {
      id: parsedPayload.data.sub,
      role: parsedPayload.data.role,
      tier: parsedPayload.data.tier,
    };

    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    return next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    return next();
  };
}

module.exports = { requireAuth, requireRole };
