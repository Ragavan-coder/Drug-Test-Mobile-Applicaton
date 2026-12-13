# End-to-end test procedure (to be run by you, with hardware)
1. Run `supabase/migrations/002`, `003` in the Supabase SQL editor, deploy `functions/verify-report`.
2. Create `pipeline/data/chart_ph.json` with `calibrate_chart.py` from photos of your reference chart.
3. Generate a signing key (server only): `python -c "from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey as K;from cryptography.hazmat.primitives import serialization as s;open('signing.pem','wb').write(K.generate().private_bytes(s.Encoding.PEM,s.PrivateFormat.PKCS8,s.NoEncryption()))"`
4. Start pipeline: `SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... SIGNING_KEY_PATH=signing.pem VERIFY_BASE_URL=... uvicorn chromaverdict.api:app`
5. Live data: run bridge.py with the ESP32; compare the phone to serial output; stop the bridge and confirm STALE within 30 s.
6. Light: after BH1750 is verified, set `LIGHT_SIMULATION_ONLY = false` in firmware/stage1_sensor_test and flash. Compare lux with a reference lux meter and record the difference.
7. Run strips under varied light/temperature/humidity; record results against known pH.
8. Tamper test: change one byte of a saved report PDF, upload it to the verify function; expect NO MATCH.
9. Run `python pipeline/tests/rls_test.py` with two test users (see file header).
