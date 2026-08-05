# 🚀 Petly POS - Running Guide

This guide contains all the commands required to run the Petly POS project, manage the database, and access PostgreSQL using both the Command Line Interface (CLI) and graphical user interfaces (GUI).

---

# 📋 Prerequisites

Ensure the following are installed:

- Node.js 18+
- npm
- PostgreSQL 14+
- Git

---

# 📂 Clone the Repository

```bash
git clone <repository-url>
cd petshop
```

---

# 📦 Install Dependencies

```bash
npm install
```

---

# ⚙️ Configure Environment Variables

Create a `.env` file in the project root.

Example:

```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5433/petshop?schema=public"

AUTH_SECRET="your-secret-key"

NEXTAUTH_URL="http://localhost:3000"
```

---

# 🗄️ Create the Database

Open PostgreSQL CLI:

```bash
psql -U postgres -h localhost -p 5433
```

Create the database:

```sql
CREATE DATABASE petshop;
```

Verify:

```sql
\l
```

Exit:

```sql
\q
```

---

# 🔄 Run Prisma Migrations

```bash
npx prisma migrate dev
```

---

# 🌱 Seed the Database

```bash
npm run db:seed
```

or

```bash
npx prisma db seed
```

---

# ▶️ Start Development Server

```bash
npm run dev
```

Application:

```
http://localhost:3000
```

---

# 🏗️ Production Build

Build:

```bash
npm run build
```

Run:

```bash
npm start
```

---

# 🗄️ Prisma Studio (Database GUI)

Open Prisma Studio:

```bash
npx prisma studio
```

Usually opens at:

```
http://localhost:5555
```

You can:

- View tables
- Edit records
- Delete rows
- Add new data

---

# 🖥️ PostgreSQL CLI

Connect:

```bash
psql -U postgres -h localhost -p 5433
```

If your database is named **petshop**:

```bash
psql -U postgres -h localhost -p 5433 -d petshop
```

---

# 📚 Useful PostgreSQL Commands

List databases:

```sql
\l
```

Connect to a database:

```sql
\c petshop
```

List tables:

```sql
\dt
```

Describe a table:

```sql
\d products
```

Show table contents:

```sql
SELECT * FROM products;
```

Exit PostgreSQL:

```sql
\q
```

---

# 💻 Prisma CLI Commands

Generate Prisma Client

```bash
npx prisma generate
```

Create Migration

```bash
npx prisma migrate dev --name migration_name
```

Deploy Migrations

```bash
npx prisma migrate deploy
```

Reset Database

```bash
npx prisma migrate reset
```

Push Schema Without Migration

```bash
npx prisma db push
```

Pull Existing Database Schema

```bash
npx prisma db pull
```

Seed Database

```bash
npx prisma db seed
```

Open Prisma Studio

```bash
npx prisma studio
```

Validate Schema

```bash
npx prisma validate
```

Format Schema

```bash
npx prisma format
```

---

# 📊 PostgreSQL GUI Options

## Option 1: pgAdmin

Open:

```
pgAdmin
```

Server settings:

```
Host: localhost
Port: 5433
Username: postgres
Password: HG&%4dfg#87j5hjg
Database: petshop
```

---

## Option 2: DBeaver

Create a new PostgreSQL connection.

Use:

```
Host: localhost
Port: 5433
Database: petshop
Username: postgres
Password: YOUR_PASSWORD
```

---

## Option 3: Prisma Studio

```bash
npx prisma studio
```

Best for quickly editing application data.

---

# 📦 npm Scripts

Development

```bash
npm run dev
```

Build

```bash
npm run build
```

Production

```bash
npm start
```

Lint

```bash
npm run lint
```

Database Seed

```bash
npm run db:seed
```

Database Reset

```bash
npm run db:reset
```

Database Migrations

```bash
npm run db:migrate
```

Open Prisma Studio

```bash
npm run db:studio
```

---

# 🔍 Troubleshooting

### Port Already in Use

Check running processes:

```bash
netstat -ano | findstr :3000
```

Kill process:

```bash
taskkill /PID <PID> /F
```

---

### PostgreSQL Not Running

Windows:

```powershell
services.msc
```

Start:

```
postgresql-x64-18
```

or

```powershell
net start postgresql-x64-18
```

---

### Regenerate Prisma Client

```bash
npx prisma generate
```

---

### Reset Everything

```bash
npx prisma migrate reset
```

---

### Reinstall Dependencies

```bash
rm -rf node_modules
rm package-lock.json
npm install
```

Windows PowerShell:

```powershell
Remove-Item node_modules -Recurse -Force
Remove-Item package-lock.json
npm install
```

---

# 🌐 Default URLs

Application

```
http://localhost:3000
```

Prisma Studio

```
http://localhost:5555
```

---

# 👤 Default Test Accounts

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@petshop.com | admin123 |
| Manager | manager@petshop.com | manager123 |
| Cashier | cashier@petshop.com | cashier123 |

---

# ✅ Typical Startup Workflow

```bash
# Install dependencies
npm install

# Run migrations
npx prisma migrate dev

# Seed database
npm run db:seed

# Start development server
npm run dev

# Open Prisma Studio
npx prisma studio
```