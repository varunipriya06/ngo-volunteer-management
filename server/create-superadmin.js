const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("./database");
const { hashPassword } = require("./security");

function promptSecret(label) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
      reject(new Error("Run this command in an interactive terminal so the password can be entered securely."));
      return;
    }

    process.stdout.write(label);
    process.stdin.setRawMode(true);
    process.stdin.resume();

    let value = "";
    const onData = (chunk) => {
      const character = chunk.toString("utf8");
      if (character === "\u0003") {
        process.stdout.write("\n");
        cleanup();
        reject(new Error("Password prompt cancelled."));
      } else if (character === "\r" || character === "\n") {
        process.stdout.write("\n");
        cleanup();
        resolve(value);
      } else if (character === "\u007f" || character === "\b") {
        value = value.slice(0, -1);
      } else if (character >= " ") {
        value += character;
      }
    };

    function cleanup() {
      process.stdin.removeListener("data", onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
    }

    process.stdin.on("data", onData);
  });
}

async function main() {
  const email = process.argv[2] && process.argv[2].trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Usage: npm run create-superadmin -- admin@example.org");
  }

  const password = await promptSecret("New platform admin password: ");
  if (password.length < 12) {
    throw new Error("Choose a password with at least 12 characters.");
  }

  const confirmation = await promptSecret("Confirm password: ");
  if (password !== confirmation) {
    throw new Error("Passwords do not match.");
  }

  const db = createDatabase(path.join(__dirname, "..", ".private-storage", "hands-of-hope.sqlite"));
  try {
    const existing = db.prepare("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1").get();
    if (existing) {
      throw new Error("A platform administrator already exists.");
    }

    const credentials = await hashPassword(password);
    db.prepare(`
      INSERT INTO users (id, email, password_salt, password_hash, role, name, created_at)
      VALUES (?, ?, ?, ?, 'super_admin', 'Platform Administrator', ?)
    `).run(randomUUID(), email, credentials.salt, credentials.hash, new Date().toISOString());
    console.log(`Platform administrator created for ${email}.`);
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
