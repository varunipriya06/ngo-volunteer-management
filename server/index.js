const path = require("node:path");
const { createDatabase } = require("./database");
const { createApp } = require("./app");

const root = path.join(__dirname, "..");
const privateStorage = path.join(root, ".private-storage");
const db = createDatabase(path.join(privateStorage, "hands-of-hope.sqlite"));
const app = createApp({
  db,
  root,
  uploadsDir: path.join(privateStorage, "uploads")
});

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => {
  console.log(`Hands Of Hope is available at http://localhost:${port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
