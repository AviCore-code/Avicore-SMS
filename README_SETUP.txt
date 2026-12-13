AviCore SMS Enterprise v1.0

1) BACKUP
Backup your old project folder first.

2) INSTALL
Copy this project to:
C:\AviCore_SMS_Core

Open terminal:
cd C:\AviCore_SMS_Core
npm install

3) SUPABASE DATABASE
Supabase Dashboard > SQL Editor
Run:
supabase/schema.sql

4) ENVIRONMENT
Copy .env.example to .env
Insert:
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY

5) CREATE USERS
Supabase Dashboard > Authentication > Users > Add user
After creating a user, update the role in Table Editor > profiles.
Recommended first admin role:
ADMIN

6) EDGE FUNCTIONS
Install Supabase CLI, login and link the project.

Deploy:
supabase functions deploy ai-safety-analysis
supabase functions deploy send-gatekeeper-email

Set secrets:
supabase secrets set OPENAI_API_KEY=YOUR_KEY
supabase secrets set RESEND_API_KEY=YOUR_KEY
supabase secrets set GATEKEEPER_EMAIL=gatekeeper@yourcompany.com
supabase secrets set FROM_EMAIL="AviCore SMS <sms@yourverifieddomain.com>"

7) TEST
npm run dev

8) DEPLOY FIREBASE
Double-click:
Deploy_AviCore_SMS.bat

Production URL:
https://avicore-sms.web.app

IMPORTANT
AI requires a valid OpenAI API key.
Email requires a valid Resend account and verified sender/domain.
