# 🔐 AuditFlow — Secure Microservices Task Management System

A production-ready, secure task management system built with a microservices architecture,
Docker containerization, JWT authentication, Role-Based Access Control (RBAC), and immutable audit logging.

---

## 📐 Architecture Overview

```
                        ┌─────────────────┐
                        │   Client App    │
                        └────────┬────────┘
                                 │ HTTP
                        ┌────────▼────────┐
                        │   API Gateway   │  ← Nginx (Rate limiting, routing)
                        └────┬────┬───────┘
               ┌─────────────┘    └──────────────┐
        ┌──────▼──────┐                   ┌───────▼──────┐
        │ Auth Service│                   │  User Service │
        │  (JWT/Auth) │                   │  (RBAC Mgmt) │
        └──────┬──────┘                   └───────┬───────┘
               │                                  │
        ┌──────▼──────────────────────────────────▼──────┐
        │                  Task Service                   │
        │           (Core CRUD + RBAC enforcement)        │
        └───────────────────┬─────────────────────────────┘
                            │ Events via RabbitMQ
              ┌─────────────┼─────────────┐
       ┌──────▼──────┐      │      ┌───────▼───────┐
       │Notification │      │      │ Audit Service  │
       │  Service    │      │      │(Immutable Logs)│
       └─────────────┘      │      └────────────────┘
                            │
              ┌─────────────┼─────────────┐
       ┌──────▼──────┐  ┌───▼────┐  ┌─────▼─────┐
       │  PostgreSQL  │  │MongoDB │  │ RabbitMQ  │
       │(Users/Tasks) │  │(Audit) │  │(Messages) │
       └─────────────┘  └────────┘  └───────────┘
```

---

## 🚀 Quick Start

### Prerequisites
- Docker Desktop installed
- Docker Compose v2+
- Port 80 available

### 1. Clone and Setup
```bash
git clone <repo-url>
cd auditflow
cp .env.example .env
```

### 2. Start All Services
```bash
docker-compose up --build
```

### 3. Verify Running Services
```bash
docker-compose ps
curl http://localhost/health
```

### 4. Stop Services
```bash
docker-compose down
docker-compose down -v   # Also removes volumes
```

---

## 🔑 Default Admin Account

After startup, use these credentials to log in as admin:
```
Email:    admin@auditflow.com
Password: Admin@123
```

> ⚠️ Change this password immediately in production!

---

## 📡 API Reference

### Base URL: `http://localhost`

---

### 🔐 Auth Service (`/auth`)

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| POST | `/auth/register` | Register new user | No |
| POST | `/auth/login` | Login and get JWT | No |
| POST | `/auth/refresh` | Refresh access token | No |
| POST | `/auth/logout` | Blacklist token | Yes |
| POST | `/auth/verify` | Verify token (internal) | Yes |

**Register:**
```bash
curl -X POST http://localhost/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe",
    "email": "john@example.com",
    "password": "SecurePass@1"
  }'
```

**Login:**
```bash
curl -X POST http://localhost/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@auditflow.com",
    "password": "Admin@123"
  }'
```

---

### 👥 User Service (`/users`)

| Method | Endpoint | Description | Role Required |
|--------|----------|-------------|---------------|
| GET | `/users/me` | Get own profile | Any |
| PUT | `/users/me` | Update own name | Any |
| GET | `/users/` | List all users | Admin, Manager |
| GET | `/users/:id` | Get user by ID | Admin |
| PUT | `/users/:id/role` | Change user role | Admin |
| DELETE | `/users/:id` | Deactivate user | Admin |

**Change user role:**
```bash
curl -X PUT http://localhost/users/{userId}/role \
  -H "Authorization: Bearer <admin_token>" \
  -H "Content-Type: application/json" \
  -d '{"role": "manager"}'
```

---

### 📋 Task Service (`/tasks`)

| Method | Endpoint | Description | Role Required |
|--------|----------|-------------|---------------|
| POST | `/tasks/` | Create task | Admin, Manager |
| GET | `/tasks/` | List tasks (filtered by role) | Any |
| GET | `/tasks/:id` | Get single task | Any (own only for Employee) |
| PUT | `/tasks/:id` | Full update | Admin, Manager |
| PATCH | `/tasks/:id/status` | Update status | Any (own only for Employee) |
| DELETE | `/tasks/:id` | Delete task | Admin only |

**Create and assign task:**
```bash
curl -X POST http://localhost/tasks/ \
  -H "Authorization: Bearer <manager_token>" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Implement login page",
    "description": "Build the user authentication UI",
    "priority": "high",
    "assigned_to": "<employee_user_id>",
    "due_date": "2024-12-31T23:59:59Z"
  }'
```

**Employee updates their task status:**
```bash
curl -X PATCH http://localhost/tasks/{taskId}/status \
  -H "Authorization: Bearer <employee_token>" \
  -H "Content-Type: application/json" \
  -d '{"status": "in_progress"}'
```

---

### 📜 Audit Service (`/audit`) — Admin Only

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/audit/logs` | Fetch all logs (with filters) |
| GET | `/audit/logs/:id` | Fetch single log |
| GET | `/audit/stats` | Summary statistics |

> ⚠️ **No PUT, PATCH, or DELETE endpoints exist on the Audit Service — by design.**

**Fetch audit logs:**
```bash
curl -X GET "http://localhost/audit/logs?action=TASK_CREATED&page=1&limit=10" \
  -H "Authorization: Bearer <admin_token>"
```

**Filter by date range:**
```bash
curl -X GET "http://localhost/audit/logs?from=2024-01-01&to=2024-12-31" \
  -H "Authorization: Bearer <admin_token>"
```

---

## 👥 Role Permission Matrix

| Action | Admin | Manager | Employee |
|--------|-------|---------|----------|
| Register users | ✅ | ❌ | ❌ |
| Change roles | ✅ | ❌ | ❌ |
| Deactivate users | ✅ | ❌ | ❌ |
| View all users | ✅ | ✅ | ❌ |
| Create task | ✅ | ✅ | ❌ |
| View all tasks | ✅ | ✅ | ❌ |
| View own tasks | ✅ | ✅ | ✅ |
| Update any task | ✅ | ✅ | ❌ |
| Update own task status | ✅ | ✅ | ✅ |
| Delete task | ✅ | ❌ | ❌ |
| View audit logs | ✅ | ❌ | ❌ |
| View audit stats | ✅ | ❌ | ❌ |

---

## 🔒 Security Features

**Defense in Depth:**
1. **API Gateway** — Rate limiting (100 req/min), security headers, single entry point
2. **JWT Authentication** — Signed tokens with expiry, token blacklisting on logout
3. **RBAC Authorization** — Every endpoint checks role before executing
4. **Input Validation** — express-validator on all user inputs
5. **Password Security** — bcrypt with cost factor 12
6. **Container Security** — Non-root users in all containers
7. **Immutable Audit Trail** — Append-only MongoDB with no update/delete endpoints
8. **Secure Inter-Service Communication** — Internal Docker network (not exposed)

---

## 🐳 Docker Services

| Service | Port | Technology |
|---------|------|------------|
| API Gateway | 80 | Nginx |
| Auth Service | 3001 (internal) | Node.js |
| User Service | 3002 (internal) | Node.js |
| Task Service | 3003 (internal) | Node.js |
| Notification Service | 3004 (internal) | Node.js |
| Audit Service | 3005 (internal) | Node.js |
| PostgreSQL | 5432 (internal) | PostgreSQL 15 |
| MongoDB | 27017 (internal) | MongoDB 6 |
| RabbitMQ | 15672 (UI) | RabbitMQ 3 |

---

## ☸️ Kubernetes Deployment

```bash
# Apply all manifests
kubectl apply -f k8s.yml

# Check pods
kubectl get pods -n auditflow

# Get service endpoints
kubectl get services -n auditflow

# View logs
kubectl logs -n auditflow deployment/task-service

# Scale a service
kubectl scale deployment task-service --replicas=5 -n auditflow
```

---

## 📊 Monitoring

Access the RabbitMQ Management UI:
```
URL:      http://localhost:15672
Username: audituser
Password: auditpass
```

---

## 🧪 Testing the Full Flow

```bash
# 1. Register a manager
MANAGER=$(curl -s -X POST http://localhost/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Manager Mike","email":"mike@test.com","password":"Pass@1234"}')

# 2. Admin promotes them to manager
ADMIN_TOKEN=$(curl -s -X POST http://localhost/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@auditflow.com","password":"Admin@123"}' | jq -r '.accessToken')

# 3. Register an employee
EMPLOYEE=$(curl -s -X POST http://localhost/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Employee Eve","email":"eve@test.com","password":"Pass@1234"}')

# 4. Login as manager, create and assign task
MANAGER_TOKEN=$(curl -s -X POST http://localhost/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"mike@test.com","password":"Pass@1234"}' | jq -r '.accessToken')

# 5. Check audit logs as admin
curl http://localhost/audit/logs \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

---

## 📁 Project Structure

```
auditflow/
├── docker-compose.yml          # Main orchestration
├── k8s.yml                     # Kubernetes manifests
├── .env.example                # Environment template
├── .gitignore
├── README.md
│
├── gateway/
│   └── nginx.conf              # API Gateway configuration
│
├── scripts/
│   └── init.sql                # PostgreSQL schema + seed data
│
└── services/
    ├── auth-service/           # JWT auth + token management
    │   ├── Dockerfile
    │   ├── package.json
    │   └── src/
    │       ├── index.js
    │       ├── db.js
    │       └── routes/auth.routes.js
    │
    ├── user-service/           # User management + RBAC
    │   ├── Dockerfile
    │   ├── package.json
    │   └── src/
    │       ├── index.js
    │       ├── rabbitmq.js
    │       ├── middleware/auth.middleware.js
    │       └── routes/user.routes.js
    │
    ├── task-service/           # Core task CRUD
    │   ├── Dockerfile
    │   ├── package.json
    │   └── src/
    │       ├── index.js
    │       ├── rabbitmq.js
    │       ├── middleware/auth.middleware.js
    │       └── routes/task.routes.js
    │
    ├── notification-service/   # Email alerts via RabbitMQ
    │   ├── Dockerfile
    │   ├── package.json
    │   └── src/
    │       └── index.js
    │
    └── audit-service/          # Immutable audit log
        ├── Dockerfile
        ├── package.json
        └── src/
            ├── index.js
            ├── models/AuditLog.js
            ├── middleware/auth.middleware.js
            └── routes/audit.routes.js
```
