const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, randomUUID } = require("node:crypto");
const express = require("express");
const helmet = require("helmet");
const multer = require("multer");
const rateLimit = require("express-rate-limit");
const { hashPassword, hashToken, verifyPassword } = require("./security");

const SESSION_COOKIE = "hh_session";
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const VALID_CATEGORIES = new Set(["Tree Plantation", "Social Welfare", "Education","Animal welfare"]);

class HttpError extends Error {
  constructor(status, message, code = "request_failed") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") {
    throw new HttpError(400, `${label} is required.`, "invalid_input");
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new HttpError(400, `${label} must be between 1 and ${maxLength} characters.`, "invalid_input");
  }
  return text;
}

function validEmail(value) {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function passwordInput(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 200) {
    throw new HttpError(400, "Password must be between 12 and 200 characters.", "invalid_password");
  }
  return value;
}

function publicUser(db, userId) {
  const user = db.prepare(`
    SELECT id, email, role, name FROM users WHERE id = ?
  `).get(userId);
  if (!user) return null;

  if (user.role === "ngo_admin") {
    const application = db.prepare("SELECT status FROM ngo_applications WHERE user_id = ?").get(user.id);
    user.verificationStatus = application ? application.status : "Pending";
  }
  return user;
}

function makeCookie(value, maxAgeSeconds, secure) {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}

function getCookie(request, name) {
  const cookieHeader = request.headers.cookie || "";
  const cookie = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? cookie.slice(name.length + 1) : "";
}

function isValidDocument(filePath) {
  const bytes = fs.readFileSync(filePath);
  return (bytes.subarray(0, 5).toString("ascii") === "%PDF-" &&
      path.extname(filePath).toLowerCase() === ".pdf") ||
    (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff &&
      path.extname(filePath).toLowerCase() === ".jpg") ||
    (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      path.extname(filePath).toLowerCase() === ".png");
}

function serializeOpportunity(row, hasApplied = false) {
  const categoryClasses = {
    "Tree Plantation": ["bg-[#65A366]", "text-white"],
    "Social Welfare": ["bg-[#88B4E7]", "text-[#102A4C]"],
    Education: ["bg-[#B69DF8]", "text-[#23144D]"]
  };
  const [badgeBg, badgeText] = categoryClasses[row.category] || categoryClasses.Education;
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    badgeBg,
    badgeText,
    location: row.location,
    startAt: row.start_at,
    date: new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata"
    }).format(new Date(row.start_at)),
    ngo: row.ngo_name,
    verified: Boolean(row.owner_user_id),
    hours: row.hours,
    spots: Math.max(0, row.spots - Number(row.signup_count || 0)),
    image: row.image,
    description: row.description,
    hasApplied
  };
}

function createApp({ db, root, uploadsDir }) {
  const app = express();
  const resolvedRoot = path.resolve(root);
  const resolvedUploads = path.resolve(uploadsDir);
  const secureCookies = process.env.NODE_ENV === "production";

  fs.mkdirSync(resolvedUploads, { recursive: true });

  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false
  }));
  app.use(express.json({ limit: "64kb" }));
  app.use((req, _res, next) => {
    if (!req.body) req.body = {};
    next();
  });

  app.use((req, _res, next) => {
    const requestPath = req.path.toLowerCase();
    if (requestPath.startsWith("/server/") ||
        requestPath.startsWith("/tests/") ||
        requestPath.startsWith("/node_modules/") ||
        requestPath.startsWith("/.private-storage/") ||
        requestPath.startsWith("/data/") ||
        ["/package.json", "/package-lock.json", "/readme.md", "/.gitignore"].includes(requestPath)) {
      return next(new HttpError(404, "Page was not found.", "not_found"));
    }
    next();
  });

  app.use((req, _res, next) => {
    const rawToken = getCookie(req, SESSION_COOKIE);
    if (!rawToken) return next();

    const session = db.prepare(`
      SELECT token_hash, csrf_token, user_id, expires_at
      FROM sessions WHERE token_hash = ?
    `).get(hashToken(rawToken));
    if (!session || session.expires_at <= Date.now()) {
      if (session) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(session.token_hash);
      return next();
    }

    req.session = session;
    req.user = publicUser(db, session.user_id);
    if (!req.user) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(session.token_hash);
    next();
  });

  function requireAuth(req, _res, next) {
    if (!req.user) return next(new HttpError(401, "Please sign in to continue.", "authentication_required"));
    next();
  }

  function requireRole(role) {
    return (req, _res, next) => {
      if (!req.user) return next(new HttpError(401, "Please sign in to continue.", "authentication_required"));
      if (req.user.role !== role) return next(new HttpError(403, "You do not have permission to do that.", "permission_denied"));
      next();
    };
  }

  function requireCsrf(req, _res, next) {
    if (!req.session || req.get("x-csrf-token") !== req.session.csrf_token) {
      return next(new HttpError(403, "This request could not be verified. Reload the page and try again.", "csrf_failed"));
    }
    next();
  }

  function adminMutation(req, res, next) {
    requireRole("ngo_admin")(req, res, (error) => {
      if (error) return next(error);
      requireCsrf(req, res, next);
    });
  }

  function volunteerMutation(req, res, next) {
    requireRole("volunteer")(req, res, (error) => {
      if (error) return next(error);
      requireCsrf(req, res, next);
    });
  }

  function superAdminMutation(req, res, next) {
    requireRole("super_admin")(req, res, (error) => {
      if (error) return next(error);
      requireCsrf(req, res, next);
    });
  }

  function createSession(userId, res) {
    const rawToken = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    const expiresAt = Date.now() + SESSION_DURATION_MS;
    db.prepare(`
      INSERT INTO sessions (token_hash, csrf_token, user_id, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(hashToken(rawToken), csrfToken, userId, expiresAt);
    res.setHeader("Set-Cookie", makeCookie(rawToken, SESSION_DURATION_MS / 1000, secureCookies));
    return csrfToken;
  }

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many attempts. Please wait a few minutes and try again.", code: "rate_limited" }
  });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => callback(null, resolvedUploads),
      filename: (_req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        callback(null, `${randomUUID()}${extension}`);
      }
    }),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      const accepted = new Set([".pdf", ".jpg", ".png"]);
      if (!accepted.has(extension)) {
        callback(new HttpError(400, "Upload a PDF, JPG, or PNG document.", "invalid_document"));
        return;
      }
      callback(null, true);
    }
  });

  app.get("/api/session", (req, res) => {
    res.json({
      user: req.user || null,
      csrfToken: req.session ? req.session.csrf_token : null
    });
  });

  app.get("/api/public/stats", (_req, res) => {
    const stats = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'volunteer') AS volunteers,
        (SELECT COUNT(*) FROM ngo_applications WHERE status = 'Verified') AS ngos,
        (SELECT COUNT(*) FROM opportunities o
         WHERE o.status = 'Published' AND o.start_at > ?
           AND (o.owner_user_id IS NULL OR EXISTS (
             SELECT 1 FROM ngo_applications a
             WHERE a.user_id = o.owner_user_id AND a.status = 'Verified'
           ))) AS opportunities,
        (SELECT COUNT(DISTINCT o.location) FROM opportunities o
         WHERE o.status = 'Published' AND o.start_at > ?
           AND (o.owner_user_id IS NULL OR EXISTS (
             SELECT 1 FROM ngo_applications a
             WHERE a.user_id = o.owner_user_id AND a.status = 'Verified'
           ))) AS cities
    `).get(new Date().toISOString(), new Date().toISOString());
    res.json({ stats });
  });

  app.post("/api/auth/login", authLimiter, async (req, res, next) => {
    try {
      const email = validEmail(req.body.email) ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body.password === "string" ? req.body.password : "";
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      const passwordMatches = user
        ? await verifyPassword(password, user.password_salt, user.password_hash)
        : false;
      if (!user || !passwordMatches || (req.body.role && user.role !== req.body.role)) {
        throw new HttpError(401, "Email or password is incorrect.", "invalid_credentials");
      }

      const csrfToken = createSession(user.id, res);
      if (req.session) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(req.session.token_hash);
      res.json({ user: publicUser(db, user.id), csrfToken });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/logout", requireAuth, requireCsrf, (req, res) => {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(req.session.token_hash);
    res.setHeader("Set-Cookie", makeCookie("", 0, secureCookies));
    res.json({ ok: true });
  });

  app.post("/api/auth/register/volunteer", authLimiter, async (req, res, next) => {
    try {
      const name = requiredText(req.body.name, "Name", 120);
      if (!validEmail(req.body.email)) throw new HttpError(400, "Enter a valid email address.", "invalid_email");
      const email = req.body.email.trim().toLowerCase();
      const password = passwordInput(req.body.password);
      const userId = randomUUID();
      const credentials = await hashPassword(password);
      const transaction = db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, email, password_salt, password_hash, role, name, created_at)
          VALUES (?, ?, ?, ?, 'volunteer', ?, ?)
        `).run(userId, email, credentials.salt, credentials.hash, name, new Date().toISOString());
        db.prepare("INSERT INTO volunteer_profiles (user_id) VALUES (?)").run(userId);
      });

      try {
        transaction();
      } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
          throw new HttpError(409, "An account already exists for that email.", "email_in_use");
        }
        throw error;
      }

      const csrfToken = createSession(userId, res);
      res.status(201).json({ user: publicUser(db, userId), csrfToken });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/ngo/applications", authLimiter, upload.single("document"), async (req, res, next) => {
    try {
      if (!req.file || !isValidDocument(req.file.path)) {
        throw new HttpError(400, "The selected file is not a valid PDF, JPG, or PNG document.", "invalid_document");
      }
      const name = requiredText(req.body.name, "Organisation name", 120);
      const registrationId = requiredText(req.body.registrationId, "Registration ID", 80);
      const city = requiredText(req.body.city, "City", 100);
      if (!validEmail(req.body.email)) throw new HttpError(400, "Enter a valid email address.", "invalid_email");
      const email = req.body.email.trim().toLowerCase();
      const password = passwordInput(req.body.password);
      const userId = randomUUID();
      const credentials = await hashPassword(password);
      const transaction = db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, email, password_salt, password_hash, role, name, created_at)
          VALUES (?, ?, ?, ?, 'ngo_admin', ?, ?)
        `).run(userId, email, credentials.salt, credentials.hash, name, new Date().toISOString());
        db.prepare(`
          INSERT INTO ngo_applications
            (id, user_id, registration_id, city, document_path, document_name, status, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)
        `).run(randomUUID(), userId, registrationId, city, req.file.filename,
          path.basename(req.file.originalname.replace(/\\/g, "/")), new Date().toISOString());
      });

      try {
        transaction();
      } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
          throw new HttpError(409, "An account or application already exists for that email or registration ID.", "account_or_registration_exists");
        }
        throw error;
      }

      const csrfToken = createSession(userId, res);
      res.status(201).json({ user: publicUser(db, userId), csrfToken });
    } catch (error) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      next(error);
    }
  });

  app.get("/api/opportunities", (req, res) => {
    const rows = db.prepare(`
      SELECT o.*, COUNT(s.id) AS signup_count,
        MAX(CASE WHEN s.volunteer_user_id = ? THEN 1 ELSE 0 END) AS current_user_applied
      FROM opportunities o
      LEFT JOIN opportunity_signups s ON s.opportunity_id = o.id
      WHERE o.status = 'Published'
        AND o.start_at > ?
        AND (o.owner_user_id IS NULL OR EXISTS (
          SELECT 1 FROM ngo_applications a
          WHERE a.user_id = o.owner_user_id AND a.status = 'Verified'
        ))
      GROUP BY o.id
      ORDER BY o.start_at ASC
    `).all(
      req.user && req.user.role === "volunteer" ? req.user.id : null,
      new Date().toISOString()
    );
    res.json({ opportunities: rows.map((row) => serializeOpportunity(row, Boolean(row.current_user_applied))) });
  });

  app.get("/api/verified-ngos", (_req, res) => {
    const ngos = db.prepare(`
      SELECT u.name, a.city, a.submitted_at
      FROM ngo_applications a
      JOIN users u ON u.id = a.user_id
      WHERE a.status = 'Verified'
      ORDER BY u.name COLLATE NOCASE
    `).all();
    res.json({ ngos });
  });

  app.post("/api/opportunities/:id/apply", volunteerMutation, (req, res, next) => {
    try {
      const opportunity = db.prepare(`
        SELECT id, start_at, spots FROM opportunities
        WHERE id = ? AND status = 'Published'
      `).get(req.params.id);
      if (!opportunity) throw new HttpError(404, "Opportunity was not found.", "not_found");
      if (new Date(opportunity.start_at).getTime() <= Date.now()) {
        throw new HttpError(400, "This opportunity has already started.", "opportunity_started");
      }
      try {
        const apply = db.transaction(() => {
          const count = db.prepare(`
            SELECT COUNT(*) AS count FROM opportunity_signups WHERE opportunity_id = ?
          `).get(opportunity.id).count;
          if (count >= opportunity.spots) {
            throw new HttpError(409, "This opportunity has no spots remaining.", "opportunity_full");
          }
          db.prepare(`
            INSERT INTO opportunity_signups (id, opportunity_id, volunteer_user_id, created_at)
            VALUES (?, ?, ?, ?)
          `).run(randomUUID(), opportunity.id, req.user.id, new Date().toISOString());
        });
        apply();
      } catch (error) {
        if (error instanceof HttpError) throw error;
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
          throw new HttpError(409, "You have already applied to this opportunity.", "already_applied");
        }
        throw error;
      }
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/volunteer/dashboard", requireRole("volunteer"), (req, res) => {
    const user = db.prepare(`
      SELECT u.id, u.name, u.email, p.phone, p.city, p.skills_json
      FROM users u JOIN volunteer_profiles p ON p.user_id = u.id
      WHERE u.id = ?
    `).get(req.user.id);
    const attendance = db.prepare(`
      SELECT a.status, a.update_note, a.attended_at, o.id AS opportunity_id,
        o.title AS event, o.hours, o.category
      FROM attendance a
      JOIN opportunities o ON o.id = a.opportunity_id
      WHERE a.volunteer_user_id = ?
      ORDER BY a.attended_at DESC
    `).all(req.user.id);
    const applications = db.prepare(`
      SELECT opportunity_id FROM opportunity_signups WHERE volunteer_user_id = ?
    `).all(req.user.id).map((row) => row.opportunity_id);
    const bookmarks = db.prepare(`
      SELECT opportunity_id FROM bookmarks WHERE user_id = ?
    `).all(req.user.id).map((row) => row.opportunity_id);
    res.json({
      volunteer: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        city: user.city,
        skills: JSON.parse(user.skills_json)
      },
      attendance,
      applications,
      bookmarks
    });
  });

  app.put("/api/volunteer/profile", volunteerMutation, (req, res, next) => {
    try {
      const name = requiredText(req.body.name, "Name", 120);
      const current = db.prepare("SELECT phone, city, skills_json FROM volunteer_profiles WHERE user_id = ?")
        .get(req.user.id);
      const city = req.body.city === undefined ? current.city : requiredText(req.body.city, "City", 100);
      const phone = req.body.phone === undefined ? current.phone : requiredText(req.body.phone, "Phone", 32);
      const skills = req.body.skills === undefined ? JSON.parse(current.skills_json) : req.body.skills;
      if (!Array.isArray(skills) || skills.length > 20 ||
          skills.some((skill) => typeof skill !== "string" || skill.trim().length > 40)) {
        throw new HttpError(400, "Enter up to 20 skills, each 40 characters or fewer.", "invalid_input");
      }
      const transaction = db.transaction(() => {
        db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, req.user.id);
        db.prepare(`
          UPDATE volunteer_profiles SET phone = ?, city = ?, skills_json = ? WHERE user_id = ?
        `).run(phone, city, JSON.stringify(skills.map((skill) => skill.trim()).filter(Boolean)), req.user.id);
      });
      transaction();
      res.json({ user: publicUser(db, req.user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/volunteer/bookmarks/:id", volunteerMutation, (req, res, next) => {
    const opportunity = db.prepare(`
      SELECT id FROM opportunities WHERE id = ? AND status = 'Published'
    `).get(req.params.id);
    if (!opportunity) return next(new HttpError(404, "Opportunity was not found.", "not_found"));
    db.prepare(`
      INSERT INTO bookmarks (user_id, opportunity_id, created_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, opportunity_id) DO NOTHING
    `).run(req.user.id, opportunity.id, new Date().toISOString());
    res.json({ ok: true });
  });

  app.delete("/api/volunteer/bookmarks/:id", volunteerMutation, (req, res) => {
    db.prepare("DELETE FROM bookmarks WHERE user_id = ? AND opportunity_id = ?")
      .run(req.user.id, req.params.id);
    res.json({ ok: true });
  });

  app.post("/api/volunteer/check-in", volunteerMutation, (req, res, next) => {
    try {
      const code = requiredText(req.body.code, "Check-in code", 80).toUpperCase();
      const codeRow = db.prepare(`
        SELECT c.opportunity_id, c.expires_at
        FROM checkin_codes c
        WHERE c.token_hash = ?
      `).get(hashToken(code));
      if (!codeRow || codeRow.expires_at <= Date.now()) {
        throw new HttpError(400, "That check-in code is invalid or expired.", "invalid_checkin_code");
      }

      const signup = db.prepare(`
        SELECT id FROM opportunity_signups
        WHERE opportunity_id = ? AND volunteer_user_id = ?
      `).get(codeRow.opportunity_id, req.user.id);
      if (!signup) throw new HttpError(403, "Apply to this opportunity before checking in.", "application_required");

      db.prepare(`
        INSERT INTO attendance
          (id, opportunity_id, volunteer_user_id, status, update_note, attended_at, checkin_method)
        VALUES (?, ?, ?, 'Present', 'Checked in using event code', ?, 'qr')
        ON CONFLICT(opportunity_id, volunteer_user_id) DO UPDATE SET
          status = 'Present', update_note = 'Checked in using event code',
          attended_at = excluded.attended_at, checkin_method = 'qr'
      `).run(randomUUID(), codeRow.opportunity_id, req.user.id, new Date().toISOString());
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/dashboard", requireRole("ngo_admin"), (req, res) => {
    const application = db.prepare(`
      SELECT id, registration_id, city, document_name, status, submitted_at
      FROM ngo_applications WHERE user_id = ?
    `).get(req.user.id);
    const events = db.prepare(`
      SELECT o.id, o.title, o.category, o.location, o.start_at, o.status,
        COUNT(s.id) AS signup_count,
        GROUP_CONCAT(u.name, ', ') AS volunteer_names,
        GROUP_CONCAT(DISTINCT s.volunteer_user_id) AS volunteer_ids
      FROM opportunities o
      LEFT JOIN opportunity_signups s ON s.opportunity_id = o.id
      LEFT JOIN users u ON u.id = s.volunteer_user_id
      WHERE o.owner_user_id = ?
      GROUP BY o.id
      ORDER BY o.start_at DESC
    `).all(req.user.id);
    const volunteers = db.prepare(`
      SELECT DISTINCT u.id, u.name, u.email, p.phone, p.city, p.skills_json,
        GROUP_CONCAT(DISTINCT o.title) AS participated,
        (SELECT a.update_note FROM attendance a
         JOIN opportunities ao ON ao.id = a.opportunity_id
         WHERE a.volunteer_user_id = u.id AND ao.owner_user_id = ?
         ORDER BY a.attended_at DESC LIMIT 1) AS latest_update
      FROM opportunity_signups s
      JOIN opportunities o ON o.id = s.opportunity_id
      JOIN users u ON u.id = s.volunteer_user_id
      JOIN volunteer_profiles p ON p.user_id = u.id
      WHERE o.owner_user_id = ?
      GROUP BY u.id
      ORDER BY u.name COLLATE NOCASE
    `).all(req.user.id, req.user.id);
    const attendance = db.prepare(`
      SELECT a.id, a.status, a.update_note, a.attended_at, a.checkin_method,
        u.name AS volunteer, o.title AS event
      FROM attendance a
      JOIN users u ON u.id = a.volunteer_user_id
      JOIN opportunities o ON o.id = a.opportunity_id
      WHERE o.owner_user_id = ?
      ORDER BY a.attended_at DESC
    `).all(req.user.id);
    const donationTotal = db.prepare(`
      SELECT COALESCE(SUM(amount_paise), 0) AS total FROM donations WHERE ngo_user_id = ?
    `).get(req.user.id).total;

    res.json({
      ngo: req.user,
      application,
      stats: {
        volunteers: volunteers.length,
        events: events.length,
        attendance: attendance.length,
        donations: donationTotal / 100
      },
      volunteers: volunteers.map((volunteer) => ({
        ...volunteer,
        skills: JSON.parse(volunteer.skills_json),
        participated: volunteer.participated ? volunteer.participated.split(",") : []
      })),
      events: events.map((event) => ({
        ...event,
        volunteerIds: event.volunteer_ids ? event.volunteer_ids.split(",") : [],
        date: new Intl.DateTimeFormat("en-IN", {
          dateStyle: "medium",
          timeZone: "Asia/Kolkata"
        }).format(new Date(event.start_at)),
        volunteers: event.volunteer_names || "No applications yet"
      })),
      attendance,
      donations: []
    });
  });

  app.post("/api/admin/opportunities", adminMutation, (req, res, next) => {
    try {
      const application = db.prepare("SELECT status FROM ngo_applications WHERE user_id = ?").get(req.user.id);
      if (!application || application.status !== "Verified") {
        throw new HttpError(403, "Your NGO must be verified before publishing opportunities.", "ngo_not_verified");
      }

      const title = requiredText(req.body.title, "Title", 140);
      const category = requiredText(req.body.category, "Category", 40);
      if (!VALID_CATEGORIES.has(category)) throw new HttpError(400, "Choose a valid category.", "invalid_category");
      const location = requiredText(req.body.location, "Location", 120);
      const description = requiredText(req.body.description, "Description", 2000);
      const startAt = new Date(req.body.startAt);
      if (!Number.isFinite(startAt.getTime()) || startAt.getTime() <= Date.now()) {
        throw new HttpError(400, "Choose a future date and time.", "invalid_date");
      }
      const hours = Number(req.body.hours);
      const spots = Number(req.body.spots);
      if (!Number.isInteger(hours) || hours < 1 || hours > 24 ||
          !Number.isInteger(spots) || spots < 1 || spots > 500) {
        throw new HttpError(400, "Hours must be 1–24 and available spots 1–500.", "invalid_capacity");
      }

      const id = randomUUID();
      const images = {
        "Tree Plantation": "https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?auto=format&fit=crop&w=800&q=85",
        "Social Welfare": "https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=800&q=85",
        Education: "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=800&q=85"
      };
      db.prepare(`
        INSERT INTO opportunities
          (id, owner_user_id, title, category, location, start_at, ngo_name, hours, spots, image, description, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Published', ?)
      `).run(id, req.user.id, title, category, location, startAt.toISOString(),
        req.user.name, hours, spots, images[category], description, new Date().toISOString());
      res.status(201).json({ id });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/admin/events/:id/checkin-code", adminMutation, (req, res, next) => {
    try {
      const event = db.prepare(`
        SELECT id FROM opportunities WHERE id = ? AND owner_user_id = ?
      `).get(req.params.id, req.user.id);
      if (!event) throw new HttpError(404, "Event was not found.", "not_found");
      const code = `CHK-${randomBytes(8).toString("hex").toUpperCase()}`;
      const expiresAt = Date.now() + 6 * 60 * 60 * 1000;
      db.prepare(`
        INSERT INTO checkin_codes (token_hash, opportunity_id, created_by, expires_at)
        VALUES (?, ?, ?, ?)
      `).run(hashToken(code), event.id, req.user.id, expiresAt);
      res.status(201).json({ code, expiresAt });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/admin/attendance", adminMutation, (req, res, next) => {
    try {
      const opportunityId = requiredText(req.body.opportunityId, "Event", 80);
      const volunteerId = requiredText(req.body.volunteerId, "Volunteer", 80);
      const status = req.body.status;
      if (!["Present", "Absent"].includes(status)) {
        throw new HttpError(400, "Choose Present or Absent.", "invalid_status");
      }
      const note = req.body.note === "" ? "" : requiredText(req.body.note, "Activity note", 500);
      const signup = db.prepare(`
        SELECT s.id FROM opportunity_signups s
        JOIN opportunities o ON o.id = s.opportunity_id
        WHERE s.opportunity_id = ? AND s.volunteer_user_id = ? AND o.owner_user_id = ?
      `).get(opportunityId, volunteerId, req.user.id);
      if (!signup) throw new HttpError(404, "The volunteer is not registered for this event.", "signup_not_found");

      db.prepare(`
        INSERT INTO attendance
          (id, opportunity_id, volunteer_user_id, status, update_note, attended_at, checkin_method)
        VALUES (?, ?, ?, ?, ?, ?, 'manual')
        ON CONFLICT(opportunity_id, volunteer_user_id) DO UPDATE SET
          status = excluded.status, update_note = excluded.update_note,
          attended_at = excluded.attended_at, checkin_method = 'manual'
      `).run(randomUUID(), opportunityId, volunteerId, status, note, new Date().toISOString());
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/superadmin/applications", requireRole("super_admin"), (req, res) => {
    const applications = db.prepare(`
      SELECT a.id, a.registration_id AS regId, a.city, a.document_name AS documentName,
        a.status, a.submitted_at AS submittedAt, u.id AS userId, u.name, u.email
      FROM ngo_applications a
      JOIN users u ON u.id = a.user_id
      ORDER BY a.submitted_at DESC
    `).all();
    res.json({ applications });
  });

  app.get("/api/superadmin/applications/:id/document", requireRole("super_admin"), (req, res, next) => {
    const application = db.prepare(`
      SELECT document_path, document_name
      FROM ngo_applications WHERE id = ?
    `).get(req.params.id);
    if (!application) return next(new HttpError(404, "Application was not found.", "not_found"));
    const documentPath = path.join(resolvedUploads, path.basename(application.document_path));
    if (!fs.existsSync(documentPath)) return next(new HttpError(404, "The document is not available.", "document_missing"));
    res.download(documentPath, application.document_name);
  });

  app.patch("/api/superadmin/applications/:id", superAdminMutation, (req, res, next) => {
    const status = req.body.status;
    if (!["Verified", "Rejected"].includes(status)) {
      return next(new HttpError(400, "Choose Verified or Rejected.", "invalid_status"));
    }
    const result = db.prepare(`
      UPDATE ngo_applications
      SET status = ?, reviewed_at = ?, reviewer_id = ?
      WHERE id = ?
    `).run(status, new Date().toISOString(), req.user.id, req.params.id);
    if (result.changes === 0) return next(new HttpError(404, "Application was not found.", "not_found"));
    res.json({ ok: true, status });
  });

  app.use(express.static(resolvedRoot, {
    index: "index.html",
    dotfiles: "deny",
    setHeaders(res, filePath) {
      if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-store");
    }
  }));

  app.use("/api", (_req, _res, next) => {
    next(new HttpError(404, "API endpoint was not found.", "not_found"));
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === "LIMIT_FILE_SIZE"
        ? "Documents must be 10 MB or smaller."
        : "The uploaded document could not be accepted.";
      res.status(400).json({ error: message, code: error.code.toLowerCase() });
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      res.status(409).json({ error: "That record already exists.", code: "duplicate_record" });
      return;
    }

    console.error("Request failed:", error);
    res.status(500).json({ error: "Something went wrong. Please try again.", code: "internal_error" });
  });

  return app;
}

module.exports = { createApp };
