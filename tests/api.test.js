const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("../server/database");
const { createApp } = require("../server/app");
const { hashPassword } = require("../server/security");

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "hands-of-hope-"));
const db = createDatabase(path.join(temporaryDirectory, "test.sqlite"));
const app = createApp({
  db,
  root: path.join(__dirname, ".."),
  uploadsDir: path.join(temporaryDirectory, "uploads")
});
let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

async function request(route, { method = "GET", cookie, csrf, body, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(csrf ? { "x-csrf-token": csrf } : {}),
      ...headers
    },
    body
  });
  const payload = response.headers.get("content-type")?.includes("application/json")
    ? await response.json()
    : await response.text();
  return {
    response,
    payload,
    cookie: response.headers.get("set-cookie")?.split(";")[0]
  };
}

async function registerVolunteer(email = "volunteer@example.org") {
  return request("/api/auth/register/volunteer", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Test Volunteer", email, password: "a-secure-test-password" })
  });
}

test("volunteers register with hashed passwords and protected profile access", async () => {
  const registration = await registerVolunteer();
  assert.equal(registration.response.status, 201);
  assert.equal(registration.payload.user.role, "volunteer");
  assert.ok(registration.cookie);
  assert.ok(registration.payload.csrfToken);

  const profile = await request("/api/volunteer/dashboard", { cookie: registration.cookie });
  assert.equal(profile.response.status, 200);
  assert.equal(profile.payload.volunteer.email, "volunteer@example.org");
  assert.deepEqual(profile.payload.volunteer.skills, []);

  const unauthorized = await request("/api/admin/dashboard", { cookie: registration.cookie });
  assert.equal(unauthorized.response.status, 403);

  const duplicate = await registerVolunteer();
  assert.equal(duplicate.response.status, 409);

  const storedUser = db.prepare("SELECT password_hash FROM users WHERE email = ?").get("volunteer@example.org");
  assert.notEqual(storedUser.password_hash, "a-secure-test-password");
});

test("public statistics reflect stored data and implementation files stay private", async () => {
  const result = await request("/api/public/stats");
  assert.equal(result.response.status, 200);
  assert.equal(
    result.payload.stats.volunteers,
    db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'volunteer'").get().count
  );
  assert.equal(
    result.payload.stats.ngos,
    db.prepare("SELECT COUNT(*) AS count FROM ngo_applications WHERE status = 'Verified'").get().count
  );

  const source = await request("/server/app.js");
  const privateStorage = await request("/.private-storage/test.sqlite");
  assert.equal(source.response.status, 404);
  assert.equal(privateStorage.response.status, 404);
});

test("NGO document review gates publishing and document access is  for super-admin only", async () => {
  const form = new FormData();
  form.set("name", "Example Community Trust");
  form.set("registrationId", `REG-${randomUUID()}`);
  form.set("city", "Bengaluru");
  form.set("email", "ngo@example.org");
  form.set("password", "a-secure-ngo-password");
  form.set("document", new Blob(["%PDF-1.7\nexample"]), "certificate.pdf");
  const registration = await request("/api/ngo/applications", { method: "POST", body: form });
  assert.equal(registration.response.status, 201);
  assert.equal(registration.payload.user.verificationStatus, "Pending");

  const blockedPublish = await request("/api/admin/opportunities", {
    method: "POST",
    cookie: registration.cookie,
    csrf: registration.payload.csrfToken,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "Test event",
      category: "Education",
      location: "Bengaluru",
      startAt: "2099-12-01T10:00:00.000Z",
      hours: 2,
      spots: 5,
      description: "A test event."
    })
  });
  assert.equal(blockedPublish.response.status, 403);

  const application = db.prepare("SELECT * FROM ngo_applications WHERE user_id = ?")
    .get(registration.payload.user.id);
  const privateDocument = path.join(temporaryDirectory, "uploads", application.document_path);
  assert.equal(fs.readFileSync(privateDocument, "utf8").startsWith("%PDF-"), true);

  const adminCredentials = await hashPassword("a-secure-platform-admin-password");
  const adminId = randomUUID();
  db.prepare(`
    INSERT INTO users (id, email, password_salt, password_hash, role, name, created_at)
    VALUES (?, ?, ?, ?, 'super_admin', ?, ?)
  `).run(adminId, "platform@example.org", adminCredentials.salt, adminCredentials.hash,
    "Platform Admin", new Date().toISOString());
  const login = await request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "platform@example.org",
      password: "a-secure-platform-admin-password",
      role: "super_admin"
    })
  });
  assert.equal(login.response.status, 200);

  const document = await request(`/api/superadmin/applications/${application.id}/document`, {
    cookie: login.cookie
  });
  assert.equal(document.response.status, 200);
  assert.match(document.response.headers.get("content-disposition"), /attachment/);

  const reviewed = await request(`/api/superadmin/applications/${application.id}`, {
    method: "PATCH",
    cookie: login.cookie,
    csrf: login.payload.csrfToken,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "Verified" })
  });
  assert.equal(reviewed.response.status, 200);

  const published = await request("/api/admin/opportunities", {
    method: "POST",
    cookie: registration.cookie,
    csrf: registration.payload.csrfToken,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "Community reading day",
      category: "Education",
      location: "Bengaluru",
      startAt: "2099-12-01T10:00:00.000Z",
      hours: 2,
      spots: 5,
      description: "Read with children at the local library."
    })
  });
  assert.equal(published.response.status, 201);
});

test("uploaded file signatures and session CSRF tokens are checked", async () => {
  const form = new FormData();
  form.set("name", "Invalid File NGO");
  form.set("registrationId", `REG-${randomUUID()}`);
  form.set("city", "Mysuru");
  form.set("email", `invalid-${randomUUID()}@example.org`);
  form.set("password", "a-secure-ngo-password");
  form.set("document", new Blob(["not a PDF"]), "certificate.pdf");
  const invalidFile = await request("/api/ngo/applications", { method: "POST", body: form });
  assert.equal(invalidFile.response.status, 400);

  const volunteer = await registerVolunteer(`csrf-${randomUUID()}@example.org`);
  const mutation = await request("/api/volunteer/profile", {
    method: "PUT",
    cookie: volunteer.cookie,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Changed Name" })
  });
  assert.equal(mutation.response.status, 403);
});
