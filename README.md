# Nelson Family Diary

A responsive React diary reader with full-text search, an image carousel that places family photos first and the original scan last, and family editing through a server-verified shared passcode. No user accounts are needed.

At widths of 800px or less, the diary opens directly to the text with separate **Read entry** and **Photos & scan** views. A sticky header and fixed Previous / Page / Next bar keep navigation available while reading. **Browse entries** opens a searchable, vertically scrolling entry picker with native modal focus handling. Mobile is read-only; resizing an unlocked desktop editor to this width closes editing and clears family access. Desktop retains the introduction, sidebar, side-by-side images and text, and editing controls.

## Local preview

Requires Node.js 24. Run `npm ci`, then `npm run dev`. The app connects to the diary backend using the public settings in `src/backend-config.ts`; optional environment variables override them. No diary transcription is invented. Run `npm test` and `npm run build` to validate.

## Supabase setup

The diary uses the existing **Three on Three** Supabase project (`qdorxglcqiphogbdktdy`), as authorized on December 25, 2026. Reading and search are public; changes require the family passcode. Far Point is unchanged, and no additional Supabase project or paid plan was created.

The diary migrations, `diary-images` bucket, and `diary-editor` function are deployed. The local `.env.local` connects the React app to this project. All 120 distinct scanned pages have been transcribed and published, with protected initial transcripts and a checked reading version. `scans/transcription-progress.json` records local progress without committing family material. All diary tables and database functions use a `diary_` prefix. Existing application objects are not altered. The passcode and allowed browser origins are configured as Edge Function secrets.

The instructions below document setup for a fresh environment. **Do not rerun the initial migration against Three on Three:** those objects already exist. Use new, incremental migrations for future changes.

1. Run `supabase/migrations/202612250001_diary.sql` once using the Supabase SQL editor or CLI. It is additive and transactional; do not run a database reset against an existing project.
2. Deploy only `diary-editor`: `supabase functions deploy diary-editor --project-ref YOUR_PROJECT_REF --no-verify-jwt`. The function performs its own passcode check.
3. Set Edge Function secrets `DIARY_PASSCODE` to the family’s requested code and `DIARY_ALLOWED_ORIGINS` to a comma-separated list of exact origins, initially `http://127.0.0.1:5173,http://localhost:5173,https://rivertaig.github.io`. Add `https://nelsonfamilydiary.com,https://www.nelsonfamilydiary.com` when the domain is in use. Set these in Supabase rather than committing them.
4. Copy `.env.example` to `.env.local`, then supply the project URL and **anon/publishable** key. Never put the service-role key or passcode in any `VITE_` variable.

Database tests run the actual migration in embedded PostgreSQL and verify public read access, denied anonymous writes, protected original transcripts, append-only revision history, conflicting edit protection, scan uniqueness, and persistent throttling.

### Preservation and access

Original transcriptions and every subsequent revision are stored separately. Family editors can read the original through the function but cannot overwrite it. Original scans cannot be replaced through the site. This protects against changes made through the editor; it is not an off-site backup or protection against compromise of the Supabase administrator account. Export the database and download the `diary-images` bucket periodically to separate storage.

The passcode is checked server-side with a persistent per-IP limit of 60 requests per ten minutes. Reading is public. A shared six-digit code gives everyone who knows it the same editing privileges. It stays only in browser memory during the visit. CORS allows only configured website origins for browsers; authentication is enforced independently.

### Add diary pages

The December 25, 2026 import covers printed pages 1–118 and the two unnumbered continuations 3a and 3b. The duplicate photograph `IMG_1319.HEIC` is retained locally but not imported twice. Labels 26 and 41 are inferred from the scans and reading order. All entries are flagged for family review; `[unclear]` and the transcription notes identify unresolved readings. Page 28 (`IMG_1369.HEIC`) needs a replacement photograph because its bottom line is partly cut off. No missing whole page was confirmed within the supplied sequence.

Local backups are in `scans/transcripts/`: one text file and source record per page, a combined `Nelson-Family-Diary.md`, and `import-verification.json`. Every protected initial transcript was compared with its local source, and all 120 published scan files were verified. Estimated API usage for the transcription and checks was $6.72. The temporary OCR worker, its import secret, and 360 temporary online image crops were removed after completion; the website does not depend on that worker.

Upload the phone scans to the assistant in batches of 5–10, in page order (or copy them to a local folder and supply its path). Use clear, uncropped color photographs or scans with the page lying flat; JPEG or PNG works well. Preserve original files separately. Transcribe from the supplied material, mark uncertain words `[unclear]`, and have a family member review them. The first saved transcription becomes the protected original.

Use **Family access → Add a diary page** to paste a transcription and attach its scan. Each page has an explicit reading order, an optional original page label, and a flexible date field; dates need not be guessed. Imported continuations 3a and 3b retain their place between 3 and 4. Additional photographs appear first, in upload order; the original scan is the last carousel image. A scan-only page has one image. JPEG, PNG, WebP, HEIC, and HEIF uploads are supported. HEIC/HEIF photos are converted to JPEG in a background browser worker before upload; no external conversion service or AI call is used. Both the selected file and the converted JPEG must be at most 12 MB. The decoder loads only when needed, and a failed conversion does not create an upload record or a diary page. If an upload is interrupted after creating a page, that page is retained; add its scan from the reader rather than creating it again. An abandoned pending scan can be retried after two hours when its signed URL expires.

## GitHub and publishing

The public repository is `https://github.com/RiverTaig/NelsonFamilyDiary`. The source is pushed over SSH to `main`. The original scans and local working files are excluded from Git. GitHub Pages is enabled with GitHub Actions as the source. Build, tests, and deployment succeeded on December 25, 2026 (run `51828328528`). The live site was verified in desktop and phone browsers, including the Supabase connection and family passcode unlock/relock.

In the repository:

1. Under **Settings → Pages → Build and deployment**, select **GitHub Actions**.
2. The deployed site uses the public browser settings committed in `src/backend-config.ts`. No GitHub secrets are required. Optional **Actions → Variables** named `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_BASE_PATH` override these defaults. The workflow reads the current Pages base path automatically: `/NelsonFamilyDiary/` for the free address, or `/` for a custom domain. Leave the `VITE_BASE_PATH` variable unset to use this behavior.
3. The included workflow checks PRs and deploys automatically on pushes to `main`, including merged PRs. Protect `main` with a PR requirement if desired.

The live free address is `https://rivertaig.github.io/NelsonFamilyDiary/`. GitHub Free supports Pages for public repositories; private-repository Pages requires an eligible paid plan. Store only code in the repository, not diary scans, private transcripts, or credentials.

The Supabase anon key is public browser configuration, not an administrator credential. The database enforces read-only public access with row-level security. The passcode, Supabase service-role key, and management credentials stay outside the repository.

### Custom domain

`nelsonfamilydiary.com` was purchased through Cloudflare on December 25, 2026. To connect it:

1. In repository **Settings → Pages → Custom domain**, save `nelsonfamilydiary.com` before adding DNS records.
2. In Cloudflare DNS, add four `A` records named `@`, pointing individually to `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, and `185.199.111.153`. Add a `CNAME` named `www` pointing to `rivertaig.github.io`. Set all five records to **DNS only** (gray cloud), with automatic TTL. Replace any conflicting parking records for these same names; preserve unrelated records.
3. Run **Actions → Build and deploy diary → Run workflow** after saving the custom domain. The build automatically uses the root path; no `CNAME` file is needed for the Actions deployment.
4. Enable **Enforce HTTPS** in GitHub Pages when its certificate is ready. DNS and certificate issuance can take up to 24 hours. Verify both the apex domain and `www`, along with family access and image uploads.

The editor must allow `https://nelsonfamilydiary.com` and `https://www.nelsonfamilydiary.com` in its `DIARY_ALLOWED_ORIGINS` secret, alongside the existing GitHub Pages and local development origins. The domain registration does not change GitHub Actions deployment or Supabase storage.

GitHub guidance: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages and https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages
