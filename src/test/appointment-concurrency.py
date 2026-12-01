"""Real PostgreSQL exclusion tests, isolated from the connected Supabase."""
import os
from pathlib import Path
import pwd
import shutil
import subprocess
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / "supabase/migrations/20261201012532_ac168066-82e7-4da5-82a1-bba3e39f4f39.sql"
BARBER = "00000000-0000-0000-0000-000000000001"
OTHER = "00000000-0000-0000-0000-000000000002"


class AppointmentConcurrency(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = Path(tempfile.mkdtemp(prefix="appointment-pg-"))
        cls.identity = {}
        cls.username = pwd.getpwuid(os.getuid()).pw_name
        if os.getuid() == 0:
            account = pwd.getpwnam("lovable")
            os.chown(cls.temp, account.pw_uid, account.pw_gid)
            cls.identity = {"user": account.pw_uid, "group": account.pw_gid, "extra_groups": []}
            cls.username = account.pw_name
        cls.data = cls.temp / "data"
        cls.socket = cls.temp / "socket"
        cls.socket.mkdir()
        if os.getuid() == 0:
            os.chown(cls.socket, account.pw_uid, account.pw_gid)
        subprocess.run(["initdb", "-D", str(cls.data), "-A", "trust", "--no-locale"], **cls.identity, check=True, capture_output=True)
        subprocess.run(["pg_ctl", "-D", str(cls.data), "-l", str(cls.temp / "postgres.log"), "-o", f"-k {cls.socket} -p 55439 -c listen_addresses=''", "-w", "start"], **cls.identity, check=True, capture_output=True)
        cls.command = ["psql", "-X", "-h", str(cls.socket), "-p", "55439", "-U", cls.username, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-At"]
        setup = """
          CREATE EXTENSION btree_gist;
          CREATE TABLE public.appointments (
            id integer PRIMARY KEY,
            barber_id uuid,
            starts_at timestamptz NOT NULL,
            ends_at timestamptz NOT NULL,
            status text NOT NULL,
            CHECK (ends_at > starts_at)
          );
        """
        for query in [setup, "BEGIN;" + MIGRATION.read_text() + "COMMIT;"]:
            result = cls.sql(query)
            if result.returncode != 0:
                cls.tearDownClass()
                raise RuntimeError(result.stderr)

    @classmethod
    def tearDownClass(cls):
        subprocess.run(["pg_ctl", "-D", str(cls.data), "-m", "immediate", "-w", "stop"], **cls.identity, check=True, capture_output=True)
        shutil.rmtree(cls.temp)

    @classmethod
    def sql(cls, query):
        return subprocess.run(cls.command + ["-c", query], capture_output=True, text=True, timeout=15)

    def setUp(self):
        self.assertEqual(self.sql("TRUNCATE appointments").returncode, 0)

    def insert(self, ident, start="09:00", end="09:30", barber=BARBER, status="confirmado"):
        return f"INSERT INTO appointments VALUES ({ident},'{barber}','2026-12-02 {start}-03','2026-12-02 {end}-03','{status}');"

    def assertConflict(self, result):
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("appointments_no_overlapping_with_gap", result.stderr)

    def test_overlapping_reservation_is_rejected(self):
        self.assertEqual(self.sql(self.insert(1)).returncode, 0)
        self.assertConflict(self.sql(self.insert(2, "09:15", "09:45")))

    def test_four_minute_gap_is_rejected(self):
        self.assertEqual(self.sql(self.insert(1)).returncode, 0)
        self.assertConflict(self.sql(self.insert(2, "09:34", "10:04")))

    def test_exactly_five_minute_gap_is_allowed_in_both_insert_orders(self):
        self.assertEqual(self.sql(self.insert(2, "09:35", "10:05") + self.insert(1)).returncode, 0)
        self.assertEqual(self.sql("SELECT count(*) FROM appointments").stdout.strip(), "2")

    def test_different_barbers_can_work_simultaneously(self):
        self.assertEqual(self.sql(self.insert(1) + self.insert(2, barber=OTHER)).returncode, 0)
        self.assertEqual(self.sql("SELECT count(*) FROM appointments").stdout.strip(), "2")

    def test_cancelled_reservations_do_not_occupy_time(self):
        self.assertEqual(self.sql(self.insert(1, status="cancelado") + self.insert(2)).returncode, 0)

    def test_reactivation_cannot_restore_an_occupied_time(self):
        self.assertEqual(self.sql(self.insert(1, status="cancelado") + self.insert(2)).returncode, 0)
        self.assertConflict(self.sql("UPDATE appointments SET status='confirmado' WHERE id=1"))
        self.assertEqual(self.sql("SELECT status FROM appointments WHERE id=1").stdout.strip(), "cancelado")

    def test_edit_cannot_move_to_occupied_time(self):
        self.assertEqual(self.sql(self.insert(1) + self.insert(2, "10:00", "10:30")).returncode, 0)
        self.assertConflict(self.sql("UPDATE appointments SET starts_at='2026-12-02 09:15-03',ends_at='2026-12-02 09:45-03' WHERE id=2"))

    def test_two_concurrent_writers_only_one_commits(self):
        first = subprocess.Popen(self.command + ["-c", "SET application_name='appointment_race_first'; BEGIN;" + self.insert(1) + "SELECT pg_sleep(2); COMMIT;"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                if self.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='appointment_race_first' AND wait_event='PgSleep'").stdout.strip() == "1":
                    break
                time.sleep(0.02)
            else:
                self.fail("First writer never reached its uncommitted reservation")
            second = self.sql(self.insert(2))
            first.communicate(timeout=10)
            self.assertEqual(first.returncode, 0)
            self.assertConflict(second)
            self.assertEqual(self.sql("SELECT count(*) FROM appointments").stdout.strip(), "1")
        finally:
            if first.poll() is None:
                first.kill()
                first.communicate()


if __name__ == "__main__":
    unittest.main(verbosity=2)