"""Exercise the security migration on isolated PostgreSQL, never live data."""
from pathlib import Path
import os
import pwd
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / "supabase/migrations/20261202013616_24c0ed6e-cd48-464d-a2ba-5d9238fc740d.sql"
OWNER = "00000000-0000-0000-0000-000000000001"
OTHER = "00000000-0000-0000-0000-000000000002"
SHOP = "00000000-0000-0000-0000-000000000010"


class SecurityAccess(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = Path(tempfile.mkdtemp(prefix="security-pg-"))
        account = pwd.getpwnam("lovable") if os.getuid() == 0 else pwd.getpwuid(os.getuid())
        cls.identity = {"user": account.pw_uid, "group": account.pw_gid, "extra_groups": []} if os.getuid() == 0 else {}
        os.chown(cls.temp, account.pw_uid, account.pw_gid)
        cls.data = cls.temp / "data"
        cls.socket = cls.temp / "socket"
        cls.socket.mkdir()
        os.chown(cls.socket, account.pw_uid, account.pw_gid)
        subprocess.run(["initdb", "-D", str(cls.data), "-A", "trust", "--no-locale"], **cls.identity, check=True, capture_output=True)
        subprocess.run(["pg_ctl", "-D", str(cls.data), "-l", str(cls.temp / "postgres.log"), "-o", f"-k {cls.socket} -p 55440 -c listen_addresses=''", "-w", "start"], **cls.identity, check=True, capture_output=True)
        cls.command = ["psql", "-X", "-q", "-h", str(cls.socket), "-p", "55440", "-U", account.pw_name, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-At"]
        setup = f"""
        CREATE ROLE authenticated;
        CREATE SCHEMA auth;
        CREATE SCHEMA storage;
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
          $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
        CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS
          $$ SELECT string_to_array($1, '/') $$;
        GRANT USAGE ON SCHEMA public, auth, storage TO authenticated;
        CREATE TABLE public.barbershops(id uuid PRIMARY KEY, owner_user_id uuid, is_active boolean);
        INSERT INTO public.barbershops VALUES ('{SHOP}', '{OWNER}', true);
        GRANT SELECT ON public.barbershops TO authenticated;
        CREATE TABLE storage.objects(bucket_id text, name text PRIMARY KEY);
        GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
        ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
        CREATE POLICY "Owners read own barbershop logos" ON storage.objects FOR SELECT TO authenticated USING (true);
        CREATE POLICY "Owners upload own barbershop logos" ON storage.objects FOR INSERT TO authenticated WITH CHECK (true);
        CREATE POLICY "Owners update own barbershop logos" ON storage.objects FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
        CREATE POLICY "Owners delete own barbershop logos" ON storage.objects FOR DELETE TO authenticated USING (true);
        CREATE TABLE public.customers(id uuid DEFAULT gen_random_uuid(), barbershop_id uuid, name text, phone text, email text, notes text, created_at timestamptz, updated_at timestamptz, user_id uuid);
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
        ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
        CREATE POLICY owner ON public.customers FOR ALL TO authenticated
          USING (EXISTS (SELECT 1 FROM public.barbershops b WHERE b.id=barbershop_id AND b.owner_user_id=auth.uid() AND b.is_active))
          WITH CHECK (EXISTS (SELECT 1 FROM public.barbershops b WHERE b.id=barbershop_id AND b.owner_user_id=auth.uid() AND b.is_active));
        CREATE FUNCTION public.test_verified_link() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS
          $$ UPDATE public.customers SET user_id=auth.uid() WHERE user_id IS NULL AND email='verified@example.test' $$;
        """
        result = cls.sql(setup + MIGRATION.read_text())
        if result.returncode:
            cls.tearDownClass()
            raise RuntimeError(result.stderr)

    @classmethod
    def sql(cls, query):
        return subprocess.run(cls.command + ["-c", query], text=True, capture_output=True, timeout=15)

    @classmethod
    def tearDownClass(cls):
        subprocess.run(["pg_ctl", "-D", str(cls.data), "-m", "immediate", "-w", "stop"], **cls.identity, check=True, capture_output=True)
        shutil.rmtree(cls.temp)

    def setUp(self):
        self.assertEqual(self.sql("TRUNCATE storage.objects, public.customers; UPDATE public.barbershops SET is_active=true;").returncode, 0)

    def as_user(self, query, user=OWNER):
        return self.sql(f"SET ROLE authenticated; SET test.uid='{user}';" + query)

    def test_suspended_logos_and_covers_cannot_be_written(self):
        for filename in ["logo.png", "cover.jpg"]:
            with self.subTest(filename=filename):
                path = f"{SHOP}/{filename}"
                self.assertEqual(self.as_user(f"INSERT INTO storage.objects VALUES ('barbershop-logos','{path}')").returncode, 0)
                self.assertEqual(self.sql("UPDATE public.barbershops SET is_active=false").returncode, 0)
                self.assertNotEqual(self.as_user(f"INSERT INTO storage.objects VALUES ('barbershop-logos','{path}.new')").returncode, 0)
                self.assertEqual(self.as_user(f"UPDATE storage.objects SET name='{path}.changed' WHERE name='{path}' RETURNING name").stdout.strip(), "")
                self.assertEqual(self.as_user(f"DELETE FROM storage.objects WHERE name='{path}' RETURNING name").stdout.strip(), "")
                self.assertEqual(self.sql(f"SELECT count(*) FROM storage.objects WHERE name='{path}'").stdout.strip(), "1")
                self.sql("UPDATE public.barbershops SET is_active=true")

    def test_active_owner_can_upload_update_and_delete(self):
        path = f"{SHOP}/logo.png"
        self.assertEqual(self.as_user(f"INSERT INTO storage.objects VALUES ('barbershop-logos','{path}'); UPDATE storage.objects SET name='{path}.updated'; DELETE FROM storage.objects;").returncode, 0)
        self.assertEqual(self.sql("SELECT count(*) FROM storage.objects").stdout.strip(), "0")

    def test_other_owner_cannot_upload(self):
        self.assertNotEqual(self.as_user(f"INSERT INTO storage.objects VALUES ('barbershop-logos','{SHOP}/logo.png')", OTHER).returncode, 0)

    def test_owner_cannot_assign_customer_account(self):
        self.assertNotEqual(self.as_user(f"INSERT INTO public.customers(barbershop_id,name,user_id) VALUES ('{SHOP}','Cliente','{OTHER}')").returncode, 0)
        self.assertEqual(self.as_user(f"INSERT INTO public.customers(barbershop_id,name,email) VALUES ('{SHOP}','Cliente','verified@example.test'); UPDATE public.customers SET name='Atualizado';").returncode, 0)
        self.assertNotEqual(self.as_user(f"UPDATE public.customers SET user_id='{OTHER}'").returncode, 0)
        self.assertEqual(self.sql("SELECT name FROM public.customers").stdout.strip(), "Atualizado")
        self.assertEqual(self.as_user("SELECT public.test_verified_link()", OTHER).returncode, 0)
        self.assertEqual(self.sql("SELECT user_id FROM public.customers").stdout.strip(), OTHER)


if __name__ == "__main__":
    unittest.main(verbosity=2)