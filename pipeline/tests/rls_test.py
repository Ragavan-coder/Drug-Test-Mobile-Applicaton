"""RLS isolation test. Needs two real test users in YOUR Supabase project. NOT RUN in the build environment.
env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, USER_A_EMAIL, USER_A_PW, USER_B_EMAIL, USER_B_PW
Uses only the publishable key + user logins (no service-role key). Requires: pip install supabase"""
import os, sys
from supabase import create_client
url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_PUBLISHABLE_KEY"]
def login(e, p):
    c = create_client(url, key); c.auth.sign_in_with_password({"email": os.environ[e], "password": os.environ[p]}); return c
a, b = login("USER_A_EMAIL", "USER_A_PW"), login("USER_B_EMAIL", "USER_B_PW")
fails = []
def check(name, ok): print(("PASS " if ok else "FAIL ") + name); (not ok) and fails.append(name)
s = a.table("test_sessions").insert({"strip_type": "ph"}).execute().data[0]
check("B cannot read A's session", b.table("test_sessions").select("*").eq("id", s["id"]).execute().data == [])
try: b.table("test_sessions").update({"lot_number": "x"}).eq("id", s["id"]).execute(); ok = a.table("test_sessions").select("lot_number").eq("id", s["id"]).execute().data[0]["lot_number"] != "x"
except Exception: ok = True
check("B cannot update A's session", ok)
try: b.table("test_images").insert({"session_id": s["id"], "kind": "original", "storage_path": "x", "sha256": "0"*64}).execute(); ok = False
except Exception: ok = True
check("B cannot attach image to A's session", ok)
try: b.storage.from_("evidence").upload(f"{a.auth.get_user().user.id}/x/y.txt", b"x"); ok = False
except Exception: ok = True
check("B cannot write into A's storage folder", ok)
try: a.table("evidence_audit").insert({"session_id": s["id"], "event": "view"}).execute(); a.table("evidence_audit").update({"event": "export"}).eq("session_id", s["id"]).execute(); ok = False
except Exception: ok = True
check("audit rows cannot be updated", ok)
sys.exit(1 if fails else 0)
