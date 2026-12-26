# ConnectSphere

**Real-Time Communication & Video Meeting Platform** (B.Tech Major Project — Information Technology)

ConnectSphere is a unified web-based platform for messaging, audio/video conferencing, team workspaces, file sharing, notifications, AI-assisted meeting notes, and administration analytics.

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS, Vite, Socket.IO Client, WebRTC API
- **Backend:** Node.js, Express, TypeScript, Socket.IO, Zod, Helmet, Rate Limiting, Multer
- **Database:** Prisma ORM (SQLite for zero-cost local dev, PostgreSQL-ready 14-table schema)
- **Security:** JWT authentication, bcrypt password hashing, RBAC (`OWNER`, `ADMIN`, `MEMBER`, `PLATFORM_ADMIN`)

## Implemented Modules (Synopsis Sections 6.1 – 6.8)

- **6.1 User Authentication & Management:** Registration, login, logout, profile/status settings, password change, JWT sessions, RBAC.
- **6.2 Real-Time Messaging:** 1-on-1 DMs, group chats, channel chat, typing indicators, read receipts, edit/delete, emoji reactions, replies, message search.
- **6.3 Audio & Video Calling:** WebRTC 1-on-1 & group calls, mic/camera toggle, screen sharing, shareable meeting links (`?room=...`), host controls (mute/remove/end for all), local WebM recording, meeting history.
- **6.4 Team Workspace Management:** Create/join workspaces via invite code, public/private/announcement channels, member invitations & role management.
- **6.5 File Sharing & Storage:** Upload/download with MIME & 10 MB size checks, conversation-scoped access control, inline image preview.
- **6.6 Notification Management:** Real-time notification center for `@mentions`, DMs, incoming calls, and workspace invites + alert preferences.
- **6.7 AI-Powered Meeting Assistant:** Live Web Speech API transcription + manual transcript capture, searchable notes, automatic summary & action-item extraction (optional `GEMINI_API_KEY` or built-in extractive NLP fallback), and host retention deletion controls.
- **6.8 Administration & Analytics:** Platform Admin dashboard with KPIs, operational health metrics, user role management, workspace overview, and JSON/CSV report exports.

## Database Schema (14 Tables)

`Users`, `Workspaces`, `Workspace_Members`, `Channels`, `Conversations`, `Conversation_Members`, `Messages`, `Message_Reads`, `Attachments`, `Calls`, `Call_Participants`, `Notifications`, `Meeting_Transcripts`, `Meeting_Summaries`.

## Quick Start

```bash
# 1. Install dependencies (root, server, client)
npm run install:all

# 2. Generate Prisma client, create dev.db, and seed demo data
npm run db:push
npm run db:seed

# 3. Start both backend (port 5000) and frontend (port 5173)
npm run dev
```

### Demo Accounts (Password: `Password@123`)
- **Lead / Platform Admin:** `admin@connectsphere.dev`
- **Admin:** `priya@connectsphere.dev`
- **Member:** `rohan@connectsphere.dev`
- **Workspace Invite Code:** `CS-TEAM-2026`
