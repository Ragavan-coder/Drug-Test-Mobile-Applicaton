# Migration log
| # | File | Adds | Touches existing tables? | Status |
|---|------|------|--------------------------|--------|
| 001 | database/schema.sql (your repo) | devices, readings, RPCs | n/a | existing |
| 002 | supabase/migrations/002_sessions.sql | strip_types, test_sessions, test_images, session_env_context, analysis_results, quality_thresholds, private `evidence` bucket + policies | No | NOT RUN against a database yet |
| 003 | supabase/migrations/003_evidence.sql | locations, session_evidence, report_signatures, evidence_audit (append-only), report_shares, verify_report() | No | NOT RUN against a database yet |
| 004 | 004_restrict_readings_read.sql.OPTIONAL | restrict public read on readings | Yes | NOT applied: needs your decision (breaks public Vercel dashboard) |
