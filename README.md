# Kuriofind — AI affiliate media system

Curious finds, worth discovering. A product-discovery media brand that runs on:

- **Discovery engine**: Wikipedia Pageviews, Hacker News (Algolia), YouTube Data API, and Reddit API. These are official APIs only, with no scraping. It produces a Viral Product Score (0–100) with evidence and a confidence level.
- **Affiliate link manager**: structural and live redirect validation. Tracking parameters are never invented, and nothing is published without a verified link. Clicks are tracked through `/go/:slug`.
- **AI creative studio**: four style systems (luxury cinematic, tech modern, practical demo, lifestyle). Output is 1080×1920 motion videos with an original synthesized music bed, optional AI voiceover (OpenAI TTS), 4 image formats, and platform captions with disclosures. Copy uses only verified product facts. When an Anthropic key is set, Claude writes the copy.
- **QA agent**: blocks personal-testing claims, fake reviews, unsupported numbers, missing disclosures, and missing verified links.
- **Publishing** (official APIs): YouTube Data API v3 (resumable upload, `containsSyntheticMedia`), Instagram API with Instagram Login (Reels, `is_ai_generated`), and TikTok Content Posting API (`is_aigc`, branded-content toggle). There is also a manual upload workflow that verifies a post is publicly visible.
- **Earnings**: Awin, impact.com and CJ reporting APIs, plus Amazon earnings-report CSV import. Pending, approved, rejected and paid are kept separate. Revenue is never simulated.
- **Safety**: AES-256-GCM secret storage, log redaction, an audit log, an emergency STOP, posting rate limits, a user approval gate before publishing, and backup/restore.
- **Hebrew AI command center**: 9 specialized agents that share one database and one activity log.

## Run
Env: `DATABASE_URL`, `MASTER_KEY` (≥32 random chars), `MEDIA_DIR` (persistent volume), `PUBLIC_BASE_URL`.
`npm ci && npm start`. Dashboard at `/app/`. The first visit creates the admin user.

Tests: `npm test`.

Fonts: Heebo and Rubik (SIL Open Font License, see `assets/fonts/OFL.txt`).
