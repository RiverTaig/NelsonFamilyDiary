# Nelson Family Diary

A responsive React diary reader with full-text search, a scan-first image carousel, and family editing through a server-verified shared passcode. No user accounts are needed.

## Local preview

Requires Node.js 24. Run `npm ci`, then `npm run dev`. Without Supabase environment variables the site displays an explicitly labeled preview; it contains no invented diary transcription. Run `npm test` and `npm run build` to validate.

## Supabase setup

The diary uses the existing **Three on Three** Supabase project (`qdorxglcqiphogbdktdy`), as authorized on December 25, 2026. Reading and search are public; changes require the family passcode. Far Point is unchanged, and no additional Supabase project or paid plan was created.

The diary migration, `diary-images` bucket, and `diary-editor` function are deployed. The local `.env.local` connects the React app to this project. The archive starts empty, ready for actual scans and transcriptions. All diary tables and database functions use a `diary_` prefix. Existing application objects are not altered. The passcode and allowed browser origins are configured as Edge Function secrets.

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

Upload the phone scans to the assistant in batches of 5–10, in page order (or copy them to a local folder and supply its path). Use clear, uncropped color photographs or scans with the page lying flat; JPEG or PNG works well. Preserve original files separately. Transcribe from the supplied material, mark uncertain words `[unclear]`, and have a family member review them. The first saved transcription becomes the protected original.

Use **Family access → Add a diary page** to paste a transcription and attach its scan. Each page has an explicit page number and a flexible date field; dates need not be guessed. Additional photographs are always displayed after the scan. JPEG, PNG, and WebP uploads up to 12 MB are supported. Export phone HEIC images as JPEG first. If an upload is interrupted after creating a page, that page is retained; add its scan from the reader rather than creating it again. An abandoned pending scan can be retried after two hours when its signed URL expires.

## GitHub and publishing

Create the repository at `RiverTaig/NelsonFamilyDiary` without a README or initial commit, then push this project. GitHub SSH is available locally; creating/configuring a repository also requires working GitHub API credentials or a manual setup on GitHub.

In the repository:

1. Under **Settings → Pages → Build and deployment**, select **GitHub Actions**.
2. Under **Settings → Secrets and variables → Actions → Variables**, add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_BASE_PATH=/NelsonFamilyDiary/`.
3. The included workflow checks PRs and deploys automatically on pushes to `main`, including merged PRs. Protect `main` with a PR requirement if desired.

The initial free address is `https://rivertaig.github.io/NelsonFamilyDiary/`. GitHub Free supports Pages for public repositories; private-repository Pages requires an eligible paid plan. Store only code in the repository, not diary scans, private transcripts, or credentials.

### Custom domain

GitHub Pages hosting does not include a free `.com` registration. Purchase `NelsonFamilyDiary.com` from a registrar if it is available. After purchase, configure that domain in repository **Settings → Pages**, follow GitHub’s current DNS instructions, enable HTTPS, and set `VITE_BASE_PATH=/` before deploying again. Domain availability has not been confirmed. Do not add a custom domain until you own it.

GitHub guidance: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages and https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages
