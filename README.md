# Activepad APK Download Website

A minimal white Next.js website starter for official Activepad / Octapad APK downloads.

## Included
- Public landing page with current release information
- Support ticket submission form
- Optional WhatsApp support link
- Admin sign-in screen and APK release publishing UI
- Privacy policy placeholder
- Supabase database schema

## Important security and setup notes
This is a starter scaffold, not a production-ready admin system yet. Before publishing:
1. Create a Supabase project.
2. Run `supabase/schema.sql` in SQL Editor.
3. Create a Storage bucket named `apk-releases`.
4. Configure Storage policies so only an authenticated admin can upload; public users may download published APKs.
5. Create the admin account from Supabase Authentication dashboard. Disable public sign-ups.
6. Add `.env.local` based on `.env.example`.
7. Set `NEXT_PUBLIC_WHATSAPP_NUMBER` to your support number in international format, without `+`.
8. Complete the privacy policy.
9. Add server-side admin authorization and protected admin-only database/storage operations before production. Do not expose the Supabase service-role key in browser code.

## Run locally
```bash
npm install
cp .env.example .env.local
npm run dev
```
Open http://localhost:3000.

## Free-first deployment
- Frontend: Vercel Hobby (subject to current plan terms).
- Database/auth: Supabase Free (subject to quotas and file-size limits).
- APK storage: Supabase Storage for a small initial release, or GitHub Releases / another object-storage provider if APK size or bandwidth exceeds free quotas.

## Release workflow
Build a signed release APK in Android Studio/Gradle. Do not distribute a debug APK. Keep your Android signing keystore and passwords private and backed up. Upload the signed APK from the admin panel and publish its version and release notes.

## Before going live
The included admin page is a functional UI starter, but release publishing and ticket administration need server-side authorization hardening. Do not deploy with public database write permissions for releases. Add admin-only RLS policies / server routes, upload size validation, rate limiting, CAPTCHA or abuse protection for public ticket submissions, and a real ticket inbox/status/reply interface.
