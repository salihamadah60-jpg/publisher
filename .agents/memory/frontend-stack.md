---
name: Frontend Stack Choices
description: React+Vite frontend for the Telegram Smart Publisher
---

## Artifact
- Dir: artifacts/telegram-publisher
- Preview path: / (root)
- Port: 23899 (set via PORT env var in workflow)

## Key packages
- wouter for routing (not react-router)
- shadcn/ui + tailwind for components
- @workspace/api-client-react for all API calls (Orval-generated hooks)
- @workspace/api-zod for Zod schemas

## Pages (wouter routes)
/ → Dashboard, /sessions, /groups, /bots, /ads, /publish, /ai, /scout

## Design
- Light background (white/soft), RTL Arabic
- Vibrant purple/teal/pink gradients
- Sidebar navigation

**Why:** User explicitly requested RTL Arabic, light background, colorful gradients, no emojis.

**How to apply:** When adding new pages, add route to App.tsx, add nav item to sidebar component, use Orval hooks for data fetching.
