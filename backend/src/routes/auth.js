import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User } from "../models.js";
import { signToken, requireAuth } from "../middleware/auth.js";
import { ensureWallet } from "../lib/platform.js";
import { wrap, parse } from "./util.js";

const r = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  phone: z.string().trim().regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number"),
  password: z.string().min(8, "Use at least 8 characters")
    .regex(/[A-Za-z]/, "Include at least one letter").regex(/\d/, "Include at least one number"),
  role: z.enum(["borrower", "lender"], { errorMap: () => ({ message: "Choose borrower or lender" }) }),
});

r.post("/register", wrap(async (req, res) => {
  const body = parse(registerSchema, req.body);
  if (await User.exists({ email: body.email })) {
    return res.status(409).json({ error: "An account with this email already exists. Log in instead." });
  }
  const user = await User.create({
    name: body.name, email: body.email, phone: body.phone.replace(/^\+91[\s-]?/, ""), role: body.role,
    passwordHash: await bcrypt.hash(body.password, 10),
  });
  try {
    await ensureWallet(user);            // creates + funds the custodial wallet
  } catch (e) {
    console.warn("Wallet setup deferred:", e.message);   // retried on the user's first action
  }
  res.status(201).json({ token: signToken(user), user: user.toPublic() });
}));

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

async function login(req, res, portal) {
  const body = parse(loginSchema, req.body);
  const user = await User.findOne({ email: body.email });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  if (portal === "admin" && user.role !== "admin") return res.status(403).json({ error: "This login is for platform administrators only." });
  if (portal === "user" && user.role === "admin") return res.status(403).json({ error: "Administrators sign in on the admin login page." });
  user.lastLoginAt = new Date();
  await user.save();
  res.json({ token: signToken(user), user: user.toPublic() });
}

r.post("/login", wrap((req, res) => login(req, res, "user")));
r.post("/admin/login", wrap((req, res) => login(req, res, "admin")));
r.get("/me", requireAuth, (req, res) => res.json({ user: req.user.toPublic() }));

export default r;
