const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const { requireAuth } = require("../middleware/auth");

const registrationSchema = z.object({
  full_name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  username: z.string().trim().min(1).max(32),
  password: z.string().min(8),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
});

const publicUserFields = [
  "id",
  "full_name",
  "email",
  "username",
  "role",
  "tier",
  "tier_expires_at",
  "created_at",
];

function publicUser(user) {
  return Object.fromEntries(
    publicUserFields.map((field) => [field, user[field]]),
  );
}

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be set to issue authentication tokens");
  }

  return process.env.JWT_SECRET;
}

function createToken(user) {
  return jwt.sign({ role: user.role, tier: user.tier }, getJwtSecret(), {
    subject: user.id,
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
}

function invalidRequest(res, error) {
  return res.status(400).json({
    error: "Invalid request",
    details: error.issues.map(({ path, message }) => ({
      path: path.join("."),
      message,
    })),
  });
}

function createAuthRouter({
  query = (...args) => require("../db").query(...args),
} = {}) {
  const router = express.Router();

  router.post(
    "/register",
    asyncRoute(async (req, res) => {
      const parsed = registrationSchema.safeParse(req.body);

      if (!parsed.success) {
        return invalidRequest(res, parsed.error);
      }

      const fullName = parsed.data.full_name;
      const email = parsed.data.email.toLowerCase();
      const username = parsed.data.username.toLowerCase();
      const duplicate = await query(
        "SELECT id FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2 LIMIT 1",
        [email, username],
      );

      if (duplicate.rows.length > 0) {
        return res
          .status(409)
          .json({ error: "Email or username already in use" });
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 12);
      let result;

      try {
        result = await query(
          `INSERT INTO users (full_name, email, username, password_hash, role, tier)
         VALUES ($1, $2, $3, $4, 'student', 'free')
         RETURNING ${publicUserFields.join(", ")}`,
          [fullName, email, username, passwordHash],
        );
      } catch (error) {
        if (error.code === "23505") {
          return res
            .status(409)
            .json({ error: "Email or username already in use" });
        }

        throw error;
      }

      const user = result.rows[0];

      if (!user) {
        throw new Error("User registration did not return the created user");
      }

      return res.status(201).json({
        token: createToken(user),
        user: publicUser(user),
      });
    }),
  );

  router.post(
    "/login",
    asyncRoute(async (req, res) => {
      const parsed = loginSchema.safeParse(req.body);

      if (!parsed.success) {
        return invalidRequest(res, parsed.error);
      }

      const identifier = parsed.data.identifier.toLowerCase();
      const result = await query(
        `SELECT id, full_name, email, username, password_hash, role, tier,
              tier_expires_at, created_at, is_active
       FROM users
       WHERE LOWER(email) = $1 OR LOWER(username) = $1
       LIMIT 1`,
        [identifier],
      );
      const user = result.rows[0];

      if (!user || !user.is_active) {
        return res
          .status(401)
          .json({ error: "Invalid identifier or password" });
      }

      const passwordMatches = await bcrypt.compare(
        parsed.data.password,
        user.password_hash,
      );

      if (!passwordMatches) {
        return res
          .status(401)
          .json({ error: "Invalid identifier or password" });
      }

      return res.status(200).json({
        token: createToken(user),
        user: publicUser(user),
      });
    }),
  );

  router.get(
    "/me",
    requireAuth,
    asyncRoute(async (req, res) => {
      const result = await query(
        `SELECT id, full_name, email, username, role, tier, tier_expires_at, created_at
       FROM users
       WHERE id = $1
       LIMIT 1`,
        [req.user.id],
      );
      const user = result.rows[0];

      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      return res.status(200).json({ user: publicUser(user) });
    }),
  );

  return router;
}

const router = createAuthRouter();
router.createAuthRouter = createAuthRouter;

module.exports = router;
