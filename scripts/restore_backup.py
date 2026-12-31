"""Restore a database backup. Stop the server first.

    python scripts/restore_backup.py                 (lists backups)
    python scripts/restore_backup.py quadramind-20261231-101500.db

The current database is kept next to it as quadraminds.before-restore.db.
"""
import shutil
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import config

backups = config.DATA_DIR / "backups"
if len(sys.argv) < 2:
    for f in sorted(backups.glob("quadramind-*.db"), reverse=True):
        print(f.name)
    sys.exit(0)
src = backups / Path(sys.argv[1]).name
if not src.exists():
    sys.exit(f"No such backup: {src}")
try:
    ok = sqlite3.connect(src).execute("pragma quick_check").fetchone()[0] == "ok"
except sqlite3.DatabaseError:
    ok = False
if not ok:
    sys.exit("That backup file is damaged. Nothing was changed.")
live = config.DATA_DIR / "quadraminds.db"
if live.exists():
    shutil.copy2(live, config.DATA_DIR / "quadraminds.before-restore.db")
for ext in ("-wal", "-shm"):
    (config.DATA_DIR / ("quadraminds.db" + ext)).unlink(missing_ok=True)
shutil.copy2(src, live)
print("Restored", src.name)
