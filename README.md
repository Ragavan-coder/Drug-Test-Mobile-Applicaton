# CHROMAVERDICT mobile + evidence system (Stage 2-7 build)
Layout: `mobile/` Expo app · `pipeline/` Python vision/report service · `supabase/` migrations + edge function · `docs/`.
Put these folders into your existing repo next to `firmware/`, `bridge/`, `database/`, `web/`. Nothing existing is modified.

## Run
- Pipeline tests: `cd pipeline && pip install -r requirements.txt && python -m unittest discover -s tests -v`
- Pipeline server: see `docs/TEST_PROCEDURE.md` step 4.
- Mobile: `cd mobile && cp .env.example .env` (fill values) `&& npm install && npx expo install --fix && npx expo run:android`
- Android APK: `npx eas build -p android --profile preview` (needs a free Expo account).

## Rules enforced in code
No fabricated readings or confidence · SIM/HOLD light labelled · unsupported strip => "analysis unavailable" · no service-role key anywhere · no environmental correction · every result carries the "presumptive research output" disclaimer.

## What has and has not been verified
See the status table in the chat summary / `docs/pipeline_test_output.txt`. Short version: Python pipeline tested (16 tests pass); mobile TypeScript, SQL, edge function and FastAPI app were written but NOT executed here (no network, no Expo/Postgres/FastAPI available).
