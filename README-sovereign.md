# THE GAME — Sovereign Command Center
### Local-First · Offline-First · Private · Permanent

> Your execution data lives on your device. No cloud required. No server dependency. Fully sovereign.

---

## ⚡ Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    THE GAME v1.0.0                      │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  Browser / Installed PWA                                │
│  ┌─────────────────────────────────────────────────┐   │
│  │  React App (Next.js)                            │   │
│  │  ┌─────────────┐  ┌──────────────────────────┐  │   │
│  │  │  UI Layer   │  │   Business Logic Hooks   │  │   │
│  │  │  (7 views)  │  │   usePWA, useAutoBackup  │  │   │
│  │  └─────────────┘  └──────────────────────────┘  │   │
│  │           │                  │                   │   │
│  │  ┌────────▼──────────────────▼──────────────┐   │   │
│  │  │         Dexie.js (IndexedDB)              │   │   │
│  │  │  dailyLogs · skills · financial           │   │   │
│  │  │  network · constitution · settings        │   │   │
│  │  └──────────────────────────────────────────┘   │   │
│  │                                                 │   │
│  │  ┌──────────────────────────────────────────┐   │   │
│  │  │         Service Worker (sw.js)            │   │   │
│  │  │  Cache-first · Offline fallback           │   │   │
│  │  └──────────────────────────────────────────┘   │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  ┌─────────────────────────────────────────────────┐   │
│  │  Export Layer (optional)                        │   │
│  │  Plain JSON  ·  AES-256-GCM Encrypted           │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  ┌─────────────────────────────────────────────────┐   │
│  │  Cloud Sync (optional, secondary layer)         │   │
│  │  Supabase  ·  Google Drive  ·  Custom           │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

---

## 🗄 IndexedDB Schema (Dexie.js)

### Tables & Indexes

| Table | Primary | Indexes | Purpose |
|-------|---------|---------|---------|
| `dailyLogs` | `++id` | `date, disciplineScore` | Daily execution entries |
| `skills` | `++id` | `name, selfRating` | Skill portfolio |
| `skillSessions` | `++id` | `skillId, date` | Individual learning sessions |
| `financialRecords` | `++id` | `date` | Revenue, expenses, investments |
| `networkContacts` | `++id` | `name, category, strength` | Contact registry |
| `networkInteractions` | `++id` | `contactId, date, type` | Interaction log |
| `constitutionItems` | `++id` | `orderIndex` | The 10 non-negotiables |
| `constitutionChecks` | `++id` | `itemId, date, adhered` | Daily adherence checks |
| `settings` | `++id` | `&key` (unique) | App config, backup meta |
| `backupMeta` | `++id` | `backupDate, type` | Backup history |

### Schema Versioning

```typescript
// lib/db.ts — version migrations
this.version(1).stores({ ... });

// Future version:
this.version(2).stores({
  ...existingTables,
  goals: "++id, targetDate, category",    // new table
}).upgrade(tx => {
  // migrate existing data if needed
  return tx.dailyLogs.toCollection().modify(log => {
    log.version = 2; // example field addition
  });
});
```

---

## 🔐 Encryption System

The crypto layer (`lib/crypto.ts`) uses the **Web Crypto API** — runs entirely in the browser, zero external dependencies.

### Algorithm: AES-256-GCM
- **Key derivation**: PBKDF2 + SHA-256, 310,000 iterations (NIST 2023 recommended)
- **Encryption**: AES-256-GCM with random 12-byte IV per export
- **Format**: `[12-byte IV][ciphertext]` → base64 encoded
- **Passcode**: SHA-256 hash stored locally, never plaintext

### Usage
```typescript
import { LocalCrypto, createExport, decodeExport } from "@/lib/crypto";

// Encrypt export
const payload = await createExport(data, "your-passphrase");

// Decrypt import
const data = await decodeExport(payload, "your-passphrase");

// Hash a local passcode
const hash = await LocalCrypto.hashPasscode("1234");
const valid = await LocalCrypto.verifyPasscode("1234", hash);

// Generate strong passphrase
const pass = LocalCrypto.generatePassphrase(32);
```

---

## 📱 PWA Setup

### What's included
- `public/manifest.json` — app manifest with all icon sizes
- `public/sw.js` — service worker (cache-first + offline fallback)
- `hooks/usePWA.ts` — install prompt, online/offline detection, update management

### Install on device
1. Open app in Chrome/Safari/Edge
2. "Add to Home Screen" or click install prompt
3. App runs offline with full functionality

### Service Worker Strategy
- **Static assets** (`/_next/static/*`, `/icons/*`): Cache-first, 1-year TTL
- **App pages**: Network-first with offline fallback to cached version
- **SW updates**: Detected automatically, user prompted to reload

---

## 🔄 Auto Backup System

```typescript
// hooks/useAutoBackup.ts
const { 
  daysSinceBackup,      // number
  backupWarning,        // boolean — true after 7 days
  triggerManualBackup,  // (passphrase?: string) => Promise<void>
  backupCount,          // total backups made
} = useAutoBackup();

// Export with encryption
await triggerManualBackup("strong-passphrase");

// Export plain JSON
await triggerManualBackup();
```

### Backup triggers
- **Manual**: Data Vault panel → Export JSON / Export Encrypted
- **Warning**: After 7 days without backup — persistent banner appears
- **Session start**: Checks backup age on every app load

---

## 📁 Project Structure

```
the-game-sovereign/
├── app/
│   ├── layout.tsx                  # PWA metadata, fonts, SW registration
│   ├── globals.css                 # Global styles, CSS variables
│   ├── page.tsx                    # Root → redirect to /dashboard
│   └── (app)/
│       ├── layout.tsx              # Sidebar + status bar + install prompt
│       ├── dashboard/page.tsx      # Command center overview
│       ├── daily/page.tsx          # Daily execution logger
│       ├── skills/page.tsx         # Skill portfolio manager
│       ├── financial/page.tsx      # Financial intelligence
│       ├── network/page.tsx        # Network tracker
│       ├── constitution/page.tsx   # Personal constitution
│       └── analytics/page.tsx      # 90-day analytics
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx
│   │   ├── StatusBar.tsx           # Storage status, online/offline
│   │   ├── InstallBanner.tsx       # PWA install prompt
│   │   └── BackupWarning.tsx       # Stale backup alert
│   ├── shared/
│   │   ├── Card.tsx
│   │   ├── KPI.tsx
│   │   ├── ProgressRing.tsx
│   │   ├── Toggle.tsx
│   │   └── charts/
│   └── modals/
│       ├── DataVault.tsx           # Export/Import/Integrity panel
│       └── WarRoom.tsx             # Crisis simulation mode
├── lib/
│   ├── db.ts                       # Dexie.js schema + queries
│   └── crypto.ts                   # AES-256-GCM encryption
├── hooks/
│   ├── usePWA.ts                   # Service worker + install
│   ├── useAutoBackup.ts            # Backup scheduling
│   ├── useDailyLog.ts              # Daily log CRUD
│   ├── useSkills.ts                # Skills CRUD
│   ├── useFinancials.ts            # Financial CRUD
│   ├── useNetwork.ts               # Network CRUD
│   └── useConstitution.ts          # Constitution CRUD
├── types/
│   └── index.ts                    # All TypeScript interfaces
├── utils/
│   ├── calculations.ts             # Discipline score algorithm
│   └── projections.ts              # Financial projections
├── public/
│   ├── sw.js                       # Custom service worker
│   ├── manifest.json               # PWA manifest
│   ├── fonts/                      # Self-hosted Geist (for offline)
│   └── icons/                      # App icons (all sizes)
├── .env.local.example
├── next.config.ts
├── package.json
├── tailwind.config.ts
└── tsconfig.json
```

---

## 🚀 Setup & Deployment

### Local Development

```bash
# 1. Clone
git clone <repo-url>
cd the-game-sovereign

# 2. Install
npm install

# 3. Environment (optional — app works without any env vars)
cp .env.local.example .env.local

# 4. Run
npm run dev
# → http://localhost:3000
```

### Generate App Icons

```bash
npm install -D sharp
node scripts/generate-icons.js  # generates all icon sizes from /public/icons/icon.png
```

### Production Build

```bash
npm run build
npm start
```

### Deploy to Vercel (recommended)

```bash
npm i -g vercel
vercel

# Or connect GitHub repo → auto-deploy on push
# Add env vars in Vercel dashboard (all optional)
```

### Deploy as Static (100% serverless, no Node needed)

```typescript
// next.config.ts — uncomment:
output: "export",
```

```bash
npm run build
# Output: /out — deploy to any static host (Cloudflare Pages, Netlify, S3)
```

---

## 🧠 Discipline Score Algorithm

```
Score = 0-100

Deep Work (≥4h = max)     → 20 pts
Skill Learning (≥1h = max) → 15 pts
Cold Outreach (≥5 = max)   → 20 pts
Workout (Y/N)              → 15 pts
Reading (≥20 pages = max)  → 10 pts
Network Interactions (≥3)  → 10 pts
Revenue Generated (>$0)    → 10 pts
                            ──────
                           100 pts
```

---

## 📊 Data Sovereignty Guarantee

| Property | Status |
|----------|--------|
| Data location | 100% on your device (IndexedDB) |
| Cloud dependency | None (optional only) |
| Offline function | Full feature set |
| Encryption | AES-256-GCM (Web Crypto API) |
| Export formats | Plain JSON · Encrypted JSON |
| Data ownership | 100% yours |
| GDPR compliance | N/A — no server processes your data |
| Data loss risk | Only if device is destroyed without backup |

---

## 🔧 Integrity Checker

The Data Vault panel (built into the app) runs:
1. Schema version verification
2. Record count validation
3. IndexedDB connectivity test
4. Backup age check
5. Encryption availability test

---

*Built for operators. Not for observers. Your data is yours — always.*
