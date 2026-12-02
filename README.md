# Hands Of Hope

Local-first volunteer and NGO management website with an Express API and SQLite database.

## Requirements

- Node.js 20 or newer
- npm

## Run locally

From this directory:

```powershell
npm install
npm run create-superadmin -- admin@example.org
npm start
```

The administrator creation command prompts for a password without displaying it. Passwords must contain at least 12 characters. Start the website at <http://localhost:3000>.

The first server start creates the SQLite database and loads the sample opportunity listings. NGO applications, volunteers, opportunity sign-ups, attendance records, and review decisions are stored in SQLite. Uploaded registration documents are stored outside the public file tree in `.private-storage/uploads`.

## Main flows

- Volunteers create an account, browse opportunities, apply, save listings, and check in with a time-limited event code.
- NGOs submit a registration document and create an account. Their account remains pending until a platform administrator reviews the document.
- Verified NGOs can publish opportunities and record attendance for volunteers who applied.
- Platform administrators sign in at `superadmin.html`, download submitted documents, and approve or reject applications.

The sample opportunity listings are demonstration content; they are not claims that the named organisations have been verified by this application. Donation collection and newsletter subscription are not enabled.
Homepage statistics are calculated from stored accounts, verified applications, and upcoming opportunities.

## Tests

```powershell
npm test
```

## Local prototype limitations

This setup is intended for local development, not public production use. Before deployment, configure HTTPS and secure cookies, a durable database and private document storage, automated backups, email verification and password recovery, document malware scanning and retention rules, and operational monitoring. Review applicable privacy and NGO-document handling requirements before accepting real documents.
