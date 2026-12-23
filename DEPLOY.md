# Deepvoice ko free internet par deploy karna — Aasan Hinglish Guide

Is guide me aap **GitHub Pages** (website) + **Supabase** (free database, login aur neural voice function) use karke Deepvoice ko bilkul free me online daal sakte ho, aur saath hi apne PC par local mode bhi chalate rah sakte ho.

**Time:** 10–15 minute · **Cost:** ₹0 (dono ke free plan)

---

## Pehle ye 4 cheezein samajh lo

1. **Website (sundar UI + Studio + Library)** GitHub Pages par jayegi — free, `https://<aapka-username>.github.io/deepvoice/` jaise address par.
2. **Aapka workspace** (takes, projects, custom voices) Supabase ke `workspaces` table me save hoga. Har visitor ko ek private anonymous account milta hai (row-level security se protect).
3. **Neural voices (300+)** Supabase Edge Function `tts` se render hongi — asli MP3.
4. **Aapke PC par `Deepvoice.bat`** hamesha **local desktop mode** me hi chalega (Windows voices + ffmpeg, offline). `config.js` me cloud keys dalne se local desktop par koi asar nahi padta.

> Zaroori: `service_role` key kabhi mat paste karna. Sirf **Project URL** aur **anon / publishable** key use karni hai.

---

## PART 1 — Supabase setup (5–7 min)

1. [supabase.com](https://supabase.com) par jao → **Sign in** (GitHub account se kar sakte ho) → **New project**.
2. Project name: `deepvoice` · Database password: koi strong password (ya **Generate** dabao, safe jagah note kar lo) · Region: sabse paas wala (jaise **Mumbai / Singapore**).
   - **Create new project** dabao aur 1–2 minute wait karo jab tak project ready ho.
3. **Database table banao (SQL):**
   - Left menu me **SQL Editor** → **New query**.
   - Is project ke folder `supabase/schema.sql` ki **poori file** copy karke paste karo.
   - **Run** dabao. Neeche **Success** aana chahiye.
4. **Anonymous login on karo:**
   - Left menu **Authentication** → **Sign In / Providers** (ya **Providers**) → **Anonymous sign-ins** ko **ON** karo → **Save**.
5. **Voice function deploy karo (`tts`):**
   - Left menu **Edge Functions** → **Deploy a new function**.
   - Name: `tts` (bilkul chhote akshar me `tts`).
   - **Via Editor** chuno, aur is project ke `supabase/functions/tts/index.ts` ki **poori file** paste karo (pehle se jo code hai use hata do).
   - **Verify JWT** ko **ON** hi rehne do.
   - **Deploy** dabao → 1–2 minute me **Deployed** dikhega.
   - *(Sirf developers ke liye CLI option: `supabase functions deploy tts`)*
6. **Apni API keys copy karo:**
   - Neeche **Project Settings** (⚙) → **API** (ya **API Keys**) kholo.
   - **Project URL** copy karo — dikhega `https://xxxxxxxx.supabase.co`.
   - **anon public** key (ya **Publishable key** jo `sb_publishable_...` se shuru hoti hai) copy karo.

---

## PART 2 — `public/config.js` me keys dalo

1. File kholo: `C:\Users\pald3\deepvoice\public\config.js`
2. Dono lines me apni values daalo (quotes ke andar):

```js
window.DEEPVOICE_CONFIG = {
  supabaseUrl: 'https://xxxxxxxx.supabase.co',
  supabaseAnonKey: 'eyJhbGciOi...yahaan-apni-anon-ya-publishable-key...',
  ttsFunction: 'tts',
};
```

3. Save karo. Bas! Cloud mode yahin se ON hota hai.
   - **Local desktop (`Deepvoice.bat`) par asar nahi padega** — local server `config.js` ko ignore karke local mode me hi chalata hai. (Agar kabhi localhost par cloud mode test karna ho to: `DEEPVOICE_CLOUD_CONFIG=1` set karke server chalao.)

---

## PART 3 — GitHub par upload (5 min)

Project folder me git repo pehle se ready hai (`main` branch, pehla commit ho chuka hai). Neeche do tarike hain — **Tarika A sabse aasan hai**.

### Tarika A — GitHub Desktop (recommended, koi command nahi)

1. [desktop.github.com](https://desktop.github.com) se **GitHub Desktop** install karo aur apne GitHub account se sign in karo.
2. **File → Add Local Repository…** → folder chuno: `C:\Users\pald3\deepvoice` → **Add Repository**.
3. Agar `public/config.js` me aapne keys daali hain, GitHub Desktop unhe changes me dikhayega — neeche summary likho (jaise `Add Supabase config`) aur **Commit to main** dabao. (Agar keys nahi daali to ye step skip karo.)
4. Upar **Publish repository** button dabao.
   - Name: `deepvoice`
   - **Keep this code private** ko **unchecked** karo (public repo chahiye free GitHub Pages ke liye).
   - **Publish repository** dabao → files upload ho jayengi (1–2 min).

### Tarika B — Command line se (agar GitHub Desktop nahi chahiye)

1. [github.com/new](https://github.com/new) par naya **public** repo banao: naam `deepvoice`, **README / .gitignore / license kuch mat add karo** → **Create repository**.
2. PowerShell kholo aur chalao (apna username daalna):

```powershell
cd C:\Users\pald3\deepvoice
git add -A
git commit -m "Add Supabase cloud config"
git remote add origin https://github.com/<aapka-username>/deepvoice.git
git push -u origin main
```

3. Pehli baar browser me GitHub login popup aa sakta hai — sign in kar lena.

> `git commit` tab hi karo jab aapne `public/config.js` me keys daali hon. Agar keys baad me daalni hain to sirf `git push -u origin main` chala do (pehla commit pehle se ready hai); keys daalne ke baad phir `git add -A`, `git commit -m "Add Supabase config"`, `git push` karna.

> **Kya upload hota hai?** `public/`, `supabase/`, `scripts/`, `server.mjs`, `package.json`, `README.md`, `DEPLOY.md`, `.github/workflows/pages.yml`, `public/config.js`. Aapka personal `data/` folder `.gitignore` ki wajah se upload **nahi** hota — aapke local takes private rehte hain.

---

## PART 4 — GitHub Pages ON karo

1. GitHub par apna repo kholo → **Settings** → left me **Pages**.
2. **Build and deployment** → **Source** me **GitHub Actions** chuno (already selected ho to theek).
3. Ab repo ke **Actions** tab par jao. Wahan **Deploy Deepvoice to GitHub Pages** workflow dikhega.
   - Jo push aapne pehle kiya tha uski run **yellow/red** ho sakti hai (kyunki us waqt tak Pages ON nahi tha) — ye normal hai.
   - Us run par click karo → upar right me **Re-run all jobs** dabao (ya GitHub Desktop se koi bhi chhota change karke commit + push kar do).
   - Ab 1–3 minute wait karo jab tak **green tick** na aa jaye.
4. Green tick ke baad apna site kholo:

```
https://<aapka-username>.github.io/deepvoice/
```

> Repo ka naam `deepvoice` ke alawa kuch aur hai to URL me wahi naam aayega. Har naye commit/push ke baad site apne aap 1–2 minute me update ho jati hai.

---

## PART 5 — Online site par test karo (2 min)

1. Site kholo — sidebar me **Personal studio · CLOUD WORKSPACE** aur **Saved to your cloud workspace** dikhna chahiye.
2. **Settings** kholo → **Cloud sync & neural voices** section me **Connected** aur aapka workspace ID dikhna chahiye. Nahi dikha to neeche troubleshooting dekho.
3. **Voices** kholo:
   - Language `English` → Accent `British` → 7 British voices dikhengi. Kisi ki **Preview** dabao — asli MP3 bajna chahiye.
   - Language `Hindi` → **Madhur** / **Swara** preview karo.
4. **Use voice** dabao → **Studio** me script likho → **Generate speech** → **MP3 ready** aana chahiye.
5. **Download MP3** aur **Save to folder** try karo:
   - Download: browser ke Downloads folder me `.mp3`.
   - Save to folder: Chrome/Edge me **Save As** dialog khulega (ya Firefox/Safari me Downloads me chala jayega).
6. Page refresh karo — aapka take, favourites aur custom voices wapas aane chahiye (Supabase se load hote hain).

---

## Kya kaam kaise karta hai (short me)

| Cheez | Local desktop (`Deepvoice.bat`) | Online (GitHub Pages) |
| --- | --- | --- |
| Address | `http://127.0.0.1:4180/` | `https://<user>.github.io/deepvoice/` |
| Config | `config.js` ignore (hamesha local mode) | `public/config.js` ki Supabase keys |
| Workspace data | `data\state.json` (+ backups) | Supabase `workspaces` table (private anonymous account) + browser mirror |
| Neural voices (300+) | `server.mjs` → Edge neural TTS (online), offline par Windows voice fallback | Supabase Edge Function `tts` → Edge neural TTS |
| Original 10 studio voices | Windows voices (Ravi/Heera) + ffmpeg → MP3 | Neural voice mapping (jaise Aarav → Prabhat) |
| Save to folder | `Music\Deepvoice` + File Explorer | Browser **Save As** dialog / Downloads |
| Sound effects | Browser me synthesize (WAV) | Browser me synthesize (WAV) |

---

## Problem aaye to (Troubleshooting)

| Problem / message | Kya karo |
| --- | --- |
| Site par **404** ya purana page | Repo **Settings → Pages → Source = GitHub Actions** check karo. **Actions** tab me workflow green tick hona chahiye. `public/index.html` repo me hai ya nahi dekho. |
| Site khulti hai par **CSS/design nahi** | Workflow `public` folder upload karta hai. Branch se direct deploy mat karo; **GitHub Actions** hi use karo. |
| **"Anonymous sign-ins are disabled in Supabase"** | Supabase → **Authentication → Sign In / Providers → Anonymous sign-ins** ON karke Save karo, phir site refresh karo. |
| **"Cloud table missing — run supabase/schema.sql..."** | SQL Editor me `supabase/schema.sql` dobara poora run karo. |
| **"Supabase anon key looks wrong"** / sign-in fail | `public/config.js` me `supabaseUrl` aur `supabaseAnonKey` sahi copy hue hain? `service_role` key galti se mat dalna. Keys badli to commit + push karna mat bhoolo. |
| **"Cloud voice function was not found"** | Edge Function ka naam exactly `tts` hona chahiye aur deploy **Completed** hona chahiye. `config.js` me `ttsFunction: 'tts'`. |
| **"Missing sign-in token"** ya function 401/403 | Edge Function `tts` me **Verify JWT ON** rakho (recommended). Site refresh karke dobara try karo taaki naya token mile. |
| **"Neural voice unavailable right now"** | Free neural voice service kabhi busy/throttle hoti hai — 1 minute baad dobara try karo. |
| **Changes save nahi ho rahe** ("Cloud sync failed") | Internet check karo; `schema.sql` me RLS policies aur grants run hue hain? Settings page par Cloud status dekho. Aapka data browser me safe rehta hai. |
| **Free Supabase project pause ho gaya** | Supabase free projects ~1 week inactive rehne par pause hote hain — dashboard me **Restore** daba do, data wapas aa jata hai. |
| **Local desktop par cloud mode aa gaya?** | Nahi aana chahiye — local server `config.js` ignore karta hai. Phir bhi aaye to server restart karo (`Deepvoice.bat`). |

---

## Free plan limits (Supabase)

- **Edge Functions:** 5 lakh (500,000) invocations / month free; agar khatam ho jaye to agle mahine reset ya paid plan.
- **Database:** 500 MB (workspace JSON bahut chhota hota hai, lakhon saves ke liye kaafi).
- **Bandwidth:** 5 GB / month.
- **Project pause:** ~7 din inactive rahne par pause ho sakta hai (dashboard se restore).
- Neural voice service ek free public endpoint hai (koi paid API key nahi chahiye), isliye ye kabhi bhi slow ho sakti hai ya badal sakti hai — tab offline/fallback ya baad me retry karo.

---

## Dusre free hosting options (same Supabase backend)

GitHub Pages ke alawa aap yahi `public/` folder in par bhi free host kar sakte ho (koi build step nahi, bas `public` ko output/publish directory set karo):

- **Vercel** — New Project → import GitHub repo → Framework Preset: Other → Output Directory: `public` → Deploy.
- **Netlify** — Add new site → Import from Git → Publish directory: `public` → Deploy.
- **Cloudflare Pages** — Create project → Direct Upload / Git → Build output directory: `public`.

`public/config.js` me wahi Supabase URL + anon key rehne dete hain. GitHub Pages sabse simple hai kyunki project me workflow already taiyar hai.

---

## Sirf developers ke liye (optional CLI)

```powershell
# Supabase CLI se function deploy (pehli baar login + link karna padega)
# Note: database table ke liye SQL Editor me supabase/schema.sql run karo.
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy tts          # supabase/functions/tts/index.ts + deno.json se
```
