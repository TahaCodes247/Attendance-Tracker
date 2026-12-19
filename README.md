# Smart Attendance Manager

A clean, Google Calendar-inspired personal attendance manager for college students.

## Current Status: Phase 0 (Project Setup & Shell)

Included in this phase:
- React + TypeScript + Vite project foundation
- Tailwind CSS v4 + minimalist shadcn/ui primitives
- Responsive app shell (desktop sidebar + mobile bottom navigation)
- Supabase client initialization with graceful unconfigured state
- Email/password authentication (sign in, sign up, sign out, route guard)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create your local environment file:
   Copy `.env.example` to `.env.local`, then fill in your Supabase project values from **Supabase Dashboard → Project Settings → API**:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```

3. Start the dev server:
   ```bash
   npm run dev
   ```

> **Tip:** Before adding `.env.local`, you can still open `/preview` from the login screen to inspect the responsive desktop and mobile shell layout.

## Scripts

- `npm run dev` — Start local development server
- `npm run typecheck` — Run strict TypeScript type checking
- `npm run build` — Type-check and build production bundle into `dist/`
- `npm run preview` — Preview the production build locally
