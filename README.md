# 😂 JokeBox – Full-Stack Real-Time Joke Sharing App

![React](https://img.shields.io/badge/Frontend-React_19-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Bundler-Vite_7-646CFF?logo=vite&logoColor=white)
![Node](https://img.shields.io/badge/Backend-Node.js-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Framework-Express-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Realtime-Socket.IO-010101?logo=socket.io&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT-red)

A **full-stack real-time web application** where users can register, sign in, post and manage jokes, explore trending punchlines, like/unlike jokes, comment in real time, and receive instant in-app and email notifications.

---

## 🌐 Live Demo

- **Frontend (Vercel):** https://jokesapp26.vercel.app
- **Backend API (Render):** https://jokesapi-24iv.onrender.com

---

## ✨ Features

### 🔐 Authentication & Security
- User registration, login, and session profile endpoint (`/api/auth/me`)
- Password hashing with `bcryptjs` and stateless JWT Bearer authentication
- Least-privilege registration (public sign-up always assigns the `user` role)
- Role-based authorization (`admin` / `user`) enforced on both backend and frontend
- Tiered API rate limiting (stricter limits on `/api/auth` routes)
- Public joke responses omit author emails to protect user privacy
- HTML escaping in transactional emails to prevent HTML/XSS injection
- Centralized Express error handling with clean JSON responses

### 🤣 Joke Feed & Management
- **Cursor-based pagination** with debounced infinite scroll (`(created_at, id)` composite cursor)
- **Trending feed** ranked by engagement score with time decay
- **Random joke** and **Find joke by ID**
- Dedicated **Joke Detail page** (`/joke/:id`) for deep links & notifications
- Create, edit, and delete jokes (author or admin only)
- Optimistic UI updates with rollback on failure and inline toast notifications

### ❤️ Transactional Like / Unlike System
- Atomic PostgreSQL transactions (`BEGIN` / `COMMIT` / `ROLLBACK`) prevent race conditions
- Database `UNIQUE(user_id, joke_id)` constraint prevents duplicate likes
- Real-time like count broadcast across all connected clients via Socket.IO

### 💬 Real-Time Comments & Notifications
- Room-scoped live comment threads (`joke_<id>`) with client-side deduplication and caching
- Live comment count updates broadcast across feeds
- Persistent **in-app notifications** stored in PostgreSQL with unread badge counter, mark-read, mark-all-read, delete, and direct navigation to `/joke/:id`
- Multi-tab safe **live online visitors counter** via Socket.IO + REST fallback (`/api/online-users`)
- Non-blocking email notifications via **Resend API** when someone comments on your joke (gracefully skipped when unconfigured)

### 🛡️ Resilient Fallback Storage & Caching
Free-tier PostgreSQL hosts (like Supabase) pause after inactivity. JokeBox handles this gracefully with zero downtime:
- **Persistent JSON fallback store (`backend/data/store.js`):** Automatically seeded with starter jokes and synced from PostgreSQL snapshots (`backend/data/fallback-store.json`) whenever the DB is healthy.
- **Full read & write continuity:** Users can still browse, paginate, register, sign in, post, edit, delete, like/unlike, and comment in real time via Socket.IO while the database is paused.
- **One-click Demo Login (fallback only):** When the database is paused, the login modal displays a Cached Mode notice and a passwordless **Try Demo Login** button (`POST /api/auth/demo`), which is automatically disabled (`403`) when PostgreSQL is online.
- **Automatic recovery:** The server starts cleanly even if PostgreSQL is unreachable, checks connectivity every 60 seconds in the background, and switches back seamlessly when the DB wakes up.
- **Transparent status signaling:** Every `/api` response sets `X-Data-Source: postgres | fallback`, `/api/health` exposes cache stats, and the frontend displays a **`Cached Mode`** badge in the top navigation bar.
- **Browser backup cache:** The frontend also caches the latest first page of jokes in `localStorage` as a secondary safety net if the backend itself is temporarily unreachable.

---

## 🏗 Architecture

```
Frontend (React 19 + Vite + AuthContext)
        │
        │  REST API (Axios + JWT)  &  WebSocket (Socket.IO)
        ▼
Backend (Express Layered Architecture + Socket.IO)
  Routes → Middleware → Controllers → Services/Utils
        │
        │  Parameterized SQL & Transactions
        ▼
PostgreSQL Database (Auto-initialized Schema + Indexes)
```

---

## 🖼 Screenshots

### 🔔 Real-Time Notifications & Feed
<p align="center">
  <img src="screenshots/jokenotification.png" width="75%" alt="JokeBox real-time notifications and feed" />
</p>

### 💬 Live Chat & Sticker Reactions
<p align="center">
  <img src="screenshots/jokechat.png" width="75%" alt="JokeBox live chat threads and animated stickers" />
</p>

### ➕ Post a Joke
<p align="center">
  <img src="screenshots/jokepost.png" width="75%" alt="Posting a new joke on JokeBox" />
</p>

### ❤️ Like & Reactions
<p align="center">
  <img src="screenshots/jokelike.png" width="75%" alt="Liking and reacting to jokes" />
</p>

### ✏️ Edit Joke
<p align="center">
  <img src="screenshots/jokeedit.png" width="75%" alt="Editing a joke on JokeBox" />
</p>

---

## 🗄 Database Schema

The backend automatically creates all tables and performance indexes on startup via `initDb()` in `backend/config/db.js`.

| Table | Purpose |
|-------|---------|
| `users` | Accounts with unique lowercase email, bcrypt hash, and constrained role (`user` / `admin`) |
| `jokes` | Joke content, `author_id` foreign key, `likes` counter, and timestamp |
| `comments` | Comments linked to `jokes` and `users` with cascade deletes |
| `likes` | Join table with `UNIQUE(user_id, joke_id)` to prevent duplicate likes |
| `notifications` | Persistent `LIKE` / `COMMENT` notifications with `is_read` status |

**Performance Indexes:**
- `idx_jokes_cursor` on `jokes (created_at DESC, id DESC)` for fast cursor pagination
- `idx_comments_joke_id` on `comments (joke_id)`
- `idx_likes_joke_id` on `likes (joke_id)`
- `idx_notifications_user_unread` on `notifications (user_id, is_read)`

---

## 📡 REST API Endpoints

### Health & Presence
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/` | Public | Service status |
| `GET` | `/api/health` | Public | DB connectivity, mode (`postgres` / `fallback`), cache stats & online count |
| `GET` | `/api/online-users` | Public | Current unique online visitors |

### Authentication (`/api/auth`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/api/auth/register` | Public | Register a new `user` account |
| `POST` | `/api/auth/login` | Public | Authenticate & receive JWT |
| `POST` | `/api/auth/demo` | Public (fallback only) | One-click `Demo Guest` JWT login (returns `403` when DB is online) |
| `GET` | `/api/auth/me` | JWT | Fetch authenticated user profile |

### Jokes & Comments (`/api/jokes`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/jokes` | Public | Cursor-paginated latest jokes |
| `GET` | `/api/jokes/trending` | Public | Top 20 trending jokes |
| `GET` | `/api/jokes/random` | Public | Random joke |
| `GET` | `/api/jokes/:id` | Public | Single joke by ID |
| `POST` | `/api/jokes` | JWT | Create a new joke |
| `PUT` | `/api/jokes/:id` | Author / Admin | Update joke content |
| `DELETE` | `/api/jokes/:id` | Author / Admin | Delete a joke |
| `POST` | `/api/jokes/:id/like` | JWT | Transactional toggle like/unlike |
| `GET` | `/api/jokes/:id/comments` | Public | List comments for a joke |
| `POST` | `/api/jokes/:id/comments` | JWT | Post a comment (async side effects) |

### Notifications (`/api/notifications`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/notifications` | JWT | List user notifications (latest 50) |
| `GET` | `/api/notifications/count` | JWT | Unread notification count |
| `PUT` | `/api/notifications/read-all` | JWT | Mark all notifications as read |
| `PUT` | `/api/notifications/:id/read` | JWT | Mark one notification as read |
| `DELETE` | `/api/notifications/:id` | JWT | Delete a notification |

---

## ⚡ Socket.IO Events

| Direction | Event | Payload | Purpose |
|-----------|-------|---------|---------|
| Client → Server | `registerVisitor` | `visitorId` | Register unique browser tab visitor |
| Client → Server | `initUser` | `userId` | Join personal notification room (`user_<id>`) |
| Client → Server | `joinJokeRoom` / `leaveJokeRoom` | `jokeId` | Subscribe/unsubscribe to joke comments |
| Client → Server | `logout` | — | Detach user from personal room |
| Server → Client | `onlineUsers` | `number` | Broadcast active unique visitor count |
| Server → Client | `jokeCreated` / `jokeUpdated` / `jokeDeleted` | Joke object / `{ jokeId }` | Live feed synchronization |
| Server → Client | `likeUpdated` | `{ jokeId, likes }` | Live like count update |
| Server → Client | `commentCountUpdated` | `{ jokeId, commentsCount }` | Live comment counter sync |
| Server → Client | `newComment` | `{ jokeId, comment }` | Room-scoped new comment |
| Server → Client | `notification` / `notificationCount` | Notification / `{ count }` | Live personal alerts |

---

## 📂 Project Structure

```
jokesAPI/
├── backend/
│   ├── config/
│   │   ├── db.js                     # PostgreSQL pool, schema auto-initializer & reconnect monitor
│   │   └── env.js                    # Centralized environment config
│   ├── controllers/
│   │   ├── authController.js         # Register, login, profile logic
│   │   ├── commentController.js      # Comment CRUD & async notifications/emails
│   │   ├── jokeController.js         # Joke CRUD, cursor feed, trending, likes
│   │   └── notificationController.js # Notification inbox operations
│   ├── data/
│   │   └── store.js                  # Persistent JSON fallback store & read-through cache
│   ├── middleware/
│   │   ├── authMiddleware.js         # JWT verification & admin guard
│   │   ├── errorMiddleware.js        # 404 & centralized error handler
│   │   └── rateLimiter.js            # API & auth rate limiters
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── jokeRoutes.js
│   │   └── notificationRoutes.js
│   ├── sockets/
│   │   └── socketHandler.js          # Socket.IO rooms & multi-tab presence
│   ├── utils/
│   │   ├── asyncHandler.js           # AppError & async route wrapper
│   │   └── mailer.js                 # Resend email sender with HTML escaping
│   ├── .env.example
│   ├── index.js                      # Server bootstrap
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── CommentSection.jsx    # Live room-scoped comments & cache
│   │   │   ├── CommentSection.css
│   │   │   ├── ProtectedRoute.jsx    # Auth & admin route guards
│   │   │   ├── TopNav.jsx            # Nav bar, online badge, notifications
│   │   │   └── jokes.jsx             # Main feed, infinite scroll, toasts
│   │   ├── context/
│   │   │   └── AuthContext.jsx       # Global reactive auth & socket sync
│   │   ├── pages/
│   │   │   ├── AuthModal.jsx         # Login / Register modal page
│   │   │   ├── AuthModal.css
│   │   │   ├── Dashboard.jsx         # Authenticated user profile
│   │   │   ├── JokeDetail.jsx        # Deep-link joke page (/joke/:id)
│   │   │   └── home.jsx              # Home route wrapper
│   │   ├── services/
│   │   │   └── api.js                # Axios client, interceptors & normalizers
│   │   ├── App.jsx                   # Routes & Socket.IO lifecycle
│   │   ├── main.jsx                  # React entry point
│   │   ├── socket.js                 # Singleton Socket.IO client
│   │   └── index.css                 # Theme variables & layout styles
│   ├── .env.example
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
├── screenshots/
└── README.md
```

---

## ⚙️ Local Setup

### 1. Clone the repository
```bash
git clone https://github.com/UtkarshSuman/API.git
cd API
```

### 2. Configure Backend
```bash
cd backend
npm install
cp .env.example .env
```
Fill in `DATABASE_URL` and `JWT_SECRET` in `backend/.env` (`RESEND_API_KEY` is optional).

Start the backend:
```bash
npm run dev
```
Runs at `http://localhost:5000`. Tables and indexes are created automatically on first launch.

### 3. Configure Frontend
```bash
cd ../frontend
npm install
cp .env.example .env
```
Set `VITE_API_URL=http://localhost:5000` in `frontend/.env`.

Start the frontend:
```bash
npm run dev
```
Runs at `http://localhost:5173`.

### 4. Verify Code Quality & Build
```bash
cd frontend
npm run lint
npm run build
```

---

## 🛠 Tech Stack

| Layer | Technologies |
|-------|-------------|
| Frontend | React 19, Vite 7, React Router 7, Axios, Socket.IO Client |
| Backend | Node.js (ESM), Express 4, Socket.IO 4, JWT, bcryptjs, express-rate-limit |
| Database | PostgreSQL (parameterized queries, transactions, composite indexes) |
| Email | Resend API (non-blocking, HTML-escaped) |
| Deployment | Vercel (Frontend), Render (Backend & PostgreSQL) |

---

## 👨‍💻 Author

**Utkarsh Suman** — [GitHub](https://github.com/UtkarshSuman)

⭐ If you found this project helpful, feel free to star the repository!
