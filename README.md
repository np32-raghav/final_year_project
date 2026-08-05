# 🐾 Petly Pet Shop - POS System

Complete Point of Sale (POS) system for pet stores built with Next.js 15, Prisma, PostgreSQL, and shadcn/ui.

## ✨ Features

### 🛒 Point of Sale (POS)
- Fast and intuitive sales terminal
- Product search by name, SKU, or barcode
- Barcode scanner integration
- Shopping cart management with variable quantities
- Discount coupon application
- Multiple payment methods (Cash, Card, Digital Wallet)
- Receipt generation and printing
- Automatic inventory deduction

### 📦 Product Management
- Complete product CRUD
- Product variants (sizes, colors, etc.)
- Hierarchical categories
- Price and cost management
- Product-specific tax control
- Product images

### 📊 Inventory
- Real-time stock control
- Low stock alerts
- Movement history (audit log)
- Manual inventory adjustments
- Customizable stock thresholds

### 🏷️ Promotions and Discounts
- Product or category promotions
- Discount coupons (percentage or fixed amount)
- Validity dates
- Coupon usage limits

### 📈 Reports
- Dashboard with real-time statistics
- Daily, weekly, and monthly sales
- Transaction history
- Data export

### 👥 User Management
- Roles: Admin, Manager, Cashier
- Role-based permissions
- Secure authentication with NextAuth.js

### 🚚 Suppliers
- Supplier management
- Purchase orders
- Delivery tracking

## 🛠️ Technologies

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript
- **UI:** shadcn/ui, Tailwind CSS, Lucide Icons
- **Backend:** Next.js API Routes, Prisma ORM
- **Database:** PostgreSQL
- **Authentication:** NextAuth.js v5 (Auth.js)
- **Forms:** React Hook Form + Zod
- **Charts:** Recharts

## 🚀 Installation

### Prerequisites

- Node.js 18+
- PostgreSQL 14+
- npm or yarn

### Installation Steps

1. **Clone the repository**
   ```bash
   git clone <repo-url>
   cd petshop
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   # Create .env file
   DATABASE_URL="postgresql://postgres:HG%26%254dfg%2387j5hjg@localhost:5433/petshop?schema=public"
   AUTH_SECRET="your-secret-key-here"
   ```

4. **Create the database**
   ```bash
   # Run migrations
   npx prisma migrate dev

   # Seed sample data
   npm run db:seed
   ```

5. **Start the server**
   ```bash
   npm run dev
   ```

6. **Open in your browser**
   ```
   http://localhost:3000
   ```

## 👤 Test Credentials

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@petshop.com | admin123 |
| Manager | manager@petshop.com | manager123 |
| Cashier | cashier@petshop.com | cashier123 |

## 📁 Project Structure

```
petshop/
├── prisma/
│   ├── schema.prisma      # Database schema
│   ├── seed.ts            # Sample data
│   └── migrations/        # Migrations
├── src/
│   ├── app/
│   │   ├── (dashboard)/   # Dashboard pages
│   │   │   └── dashboard/
│   │   │       ├── products/
│   │   │       ├── categories/
│   │   │       ├── suppliers/
│   │   │       ├── sales/
│   │   │       └── ...
│   │   ├── api/           # API Routes
│   │   ├── pos/           # POS Terminal
│   │   └── login/         # Login page
│   ├── components/
│   │   ├── dashboard/     # Dashboard components
│   │   ├── pos/           # POS components
│   │   └── ui/            # shadcn/ui components
│   └── lib/
│       ├── auth.ts        # NextAuth configuration
│       ├── prisma.ts      # Prisma client
│       └── utils.ts       # Utilities
└── ...
```

## 📝 Available Scripts

```bash
# Development
npm run dev          # Start development server

# Build
npm run build        # Build for production
npm run start        # Start production server

# Database
npm run db:migrate   # Run migrations
npm run db:seed      # Seed sample data
npm run db:studio    # Open Prisma Studio
npm run db:reset     # Reset the database

# Linting
npm run lint         # Run ESLint
```

## 🔒 Role Permissions

| Feature | Admin | Manager | Cashier |
|---------|-------|---------|---------|
| Dashboard | ✅ | ✅ | ✅ |
| POS | ✅ | ✅ | ✅ |
| Products | ✅ | ✅ | ❌ |
| Categories | ✅ | ✅ | ❌ |
| Suppliers | ✅ | ✅ | ❌ |
| Sales | ✅ | ✅ | ❌ |
| Promotions | ✅ | ✅ | ❌ |
| Users | ✅ | ❌ | ❌ |
| Settings | ✅ | ❌ | ❌ |

## 🤝 Contributing

1. Fork the repository
2. Create a branch (`git checkout -b feature/new-feature`)
3. Commit your changes (`git commit -m 'Add new feature'`)
4. Push to the branch (`git push origin feature/new-feature`)
5. Open a Pull Request

## 📄 License

MIT License – see the [LICENSE](LICENSE) file for more details.