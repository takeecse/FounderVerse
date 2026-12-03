# FounderVerse stakeholder architecture

FounderVerse separates a member's **stakeholder personas** from their **platform access**.

## Stakeholder personas

Members choose one or more public personas on their profile. Each persona switches the workspace at `/dashboard`:

- **Founder**: manage ventures, review collaboration requests, and find teammates.
- **Investor**: discover ventures with funding needs and track introductions.
- **Collaborator**: find teams, track requests, and manage connections.
- **Mentor**: retained as a supported persona for existing accounts and verification.

The legacy `Collaborator/Seeker` and `Seeker` values are normalized to `Collaborator`. They remain accepted in stored documents during migration but are no longer offered as separate choices.

## Platform access

Platform access is stored separately in `User.systemRole` and is never editable through public profile endpoints:

- **user**: normal member access.
- **admin**: human moderation access at `/admin`; can review verification and reports, handle startup appeals, assign public personas, suspend/reactivate member accounts, hide/republish or temporarily ban startup listings, and permanently delete listings. The admin button badge counts unread reports, verification tasks, and appeals separately for each administrator.
- **system**: platform operator access at `/system`; can inspect service and platform health and grant/revoke human admin access. System accounts are configured through `SYSTEM_EMAILS` and cannot be created or promoted through public APIs.

Server middleware is authoritative for every protected operation. The client only controls navigation and workspace presentation.

Members can submit posts, reports, and verification applications with image or document evidence. Files are uploaded through the authenticated API and stored in MongoDB GridFS; post, report, and verification documents keep only the file references and metadata. Post images are publicly readable, while report and verification evidence requires the owner or a trusted moderator. Verification requests cover professional user roles and founder-owned startups, and approval adds the corresponding badge. A temporarily banned startup remains discoverable with its status displayed for 30 days. Founders can submit an appeal before the deadline; unresolved bans are removed by the server cleanup job after the deadline. Direct messages are blocked in both directions whenever either participant has blocked the other.

## Configuration

The client uses `VITE_API_URL` as the single API origin for API calls, uploads, media, and sockets. The shared development default points to the hosted API. For a machine-local API, use the ignored `client/.env.development.local` file; `localhost` only points to the computer running the browser.

Copy `server/.env.example` to `server/.env`, then set the database, JWT, and Firebase values. For a local setup, install and start MongoDB on that developer's machine; the example URI uses `127.0.0.1:27017/founderverse`, so each developer gets a separate local database. For shared development data, configure the same Atlas or hosted MongoDB URI in each server's private `server/.env` and allowlist the developers' IP addresses. The API stores uploads in the `media.files` and `media.chunks` GridFS collections in the database selected by `MONGO_URI`, so uploads and records stay on the same MongoDB server. When running the client against a local API, set the ignored `client/.env.development.local` to `VITE_API_URL=http://localhost:5000`; the client never connects directly to MongoDB. The API waits for MongoDB before accepting requests and reports a startup error if the URI is missing or the database is unreachable. Add comma-separated trusted email addresses to `ADMIN_EMAILS` and `SYSTEM_EMAILS`. Operator accounts must sign in through verified Firebase authentication; password-based sessions cannot open operator APIs. System operators should be kept to a small number of trusted accounts. Never commit server secrets.
