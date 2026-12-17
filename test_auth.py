import unittest
import json
from app import app
from database import init_db, get_user_by_username, update_user_credentials
from werkzeug.security import generate_password_hash

class TestMyMoneyPlannerAuth(unittest.TestCase):
    def setUp(self):
        init_db()
        # Ensure default admin user is in place
        user = get_user_by_username('admin')
        if not user:
            from database import get_db
            with get_db() as conn:
                conn.cursor().execute(
                    "INSERT INTO users (username, password_hash, created_at, updated_at) VALUES (?, ?, datetime('now'), datetime('now'))",
                    ('admin', generate_password_hash('admin123'))
                )
                conn.commit()
        else:
            update_user_credentials(user['id'], 'admin', generate_password_hash('admin123'))

        self.client = app.test_client()

    def test_unauthenticated_access_blocked(self):
        # 1. Page access without login should redirect to /login
        resp = self.client.get('/', follow_redirects=False)
        self.assertEqual(resp.status_code, 302)
        self.assertTrue(resp.headers['Location'].endswith('/login'))

        # 2. API access without login should return 401 Unauthorized JSON
        api_resp = self.client.get('/api/dashboard?month=2026-11')
        self.assertEqual(api_resp.status_code, 401)
        data = json.loads(api_resp.data)
        self.assertFalse(data['success'])
        self.assertEqual(data['redirect'], '/login')

    def test_login_page_renders(self):
        resp = self.client.get('/login')
        self.assertEqual(resp.status_code, 200)
        self.assertIn(b'Selamat Datang Kembali', resp.data)
        self.assertIn(b'Masuk untuk mengelola keuangan pribadimu', resp.data)
        self.assertIn(b'MyMoney Planner', resp.data)

    def test_login_failure(self):
        # Wrong password
        resp = self.client.post('/api/login', json={
            'username': 'admin',
            'password': 'wrongpassword'
        })
        self.assertEqual(resp.status_code, 401)
        data = json.loads(resp.data)
        self.assertFalse(data['success'])
        self.assertEqual(data['message'], 'Username atau password salah')

        # Wrong username
        resp2 = self.client.post('/api/login', json={
            'username': 'nonexistent',
            'password': 'password123'
        })
        self.assertEqual(resp2.status_code, 401)
        data2 = json.loads(resp2.data)
        self.assertFalse(data2['success'])
        self.assertEqual(data2['message'], 'Username atau password salah')

    def test_login_success_and_data_preservation(self):
        # Login with correct password
        login_resp = self.client.post('/api/login', json={
            'username': 'admin',
            'password': 'admin123'
        })
        self.assertEqual(login_resp.status_code, 200)
        login_data = json.loads(login_resp.data)
        self.assertTrue(login_data['success'])
        self.assertEqual(login_data['redirect'], '/')

        # Now access dashboard page - should succeed (200 OK)
        dash_page = self.client.get('/')
        self.assertEqual(dash_page.status_code, 200)
        self.assertIn(b'MyMoney Planner', dash_page.data)

        # Access dashboard API - verify all financial data intact
        api_resp = self.client.get('/api/dashboard?month=2026-11')
        self.assertEqual(api_resp.status_code, 200)
        dash_data = json.loads(api_resp.data)
        self.assertTrue(dash_data['success'])
        self.assertEqual(dash_data['current_balance'], 9300000.0)
        self.assertEqual(dash_data['total_planned_upcoming'], 1300000.0)
        self.assertEqual(dash_data['safe_to_spend'], 8000000.0)

        # Check /api/me
        me_resp = self.client.get('/api/me')
        self.assertEqual(me_resp.status_code, 200)
        me_data = json.loads(me_resp.data)
        self.assertTrue(me_data['logged_in'])
        self.assertEqual(me_data['username'], 'admin')

    def test_logout_and_protection(self):
        # 1. Login
        self.client.post('/api/login', json={'username': 'admin', 'password': 'admin123'})

        # 2. Logout
        logout_resp = self.client.get('/logout', follow_redirects=False)
        self.assertEqual(logout_resp.status_code, 302)
        self.assertTrue(logout_resp.headers['Location'].endswith('/login'))

        # 3. Accessing / after logout must redirect to /login
        check_resp = self.client.get('/', follow_redirects=False)
        self.assertEqual(check_resp.status_code, 302)
        self.assertTrue(check_resp.headers['Location'].endswith('/login'))

        # 4. Accessing /api/dashboard after logout must return 401
        api_check = self.client.get('/api/dashboard')
        self.assertEqual(api_check.status_code, 401)

    def test_change_credentials(self):
        # 1. Login as admin
        self.client.post('/api/login', json={'username': 'admin', 'password': 'admin123'})

        # 2. Change password with wrong current password should fail
        fail_resp = self.client.post('/api/change-credentials', json={
            'current_password': 'wrongcurrentpassword',
            'new_username': 'myuser',
            'new_password': 'newpassword123',
            'confirm_password': 'newpassword123'
        })
        self.assertEqual(fail_resp.status_code, 400)
        self.assertIn('salah', json.loads(fail_resp.data)['message'].lower())

        # 3. Change password with mismatch confirm should fail
        mismatch_resp = self.client.post('/api/change-credentials', json={
            'current_password': 'admin123',
            'new_username': 'myuser',
            'new_password': 'newpassword123',
            'confirm_password': 'differentpassword'
        })
        self.assertEqual(mismatch_resp.status_code, 400)

        # 4. Valid credentials change
        ok_resp = self.client.post('/api/change-credentials', json={
            'current_password': 'admin123',
            'new_username': 'pribadi',
            'new_password': 'supersecretpass',
            'confirm_password': 'supersecretpass'
        })
        self.assertEqual(ok_resp.status_code, 200)
        self.assertTrue(json.loads(ok_resp.data)['success'])

        # 5. Logout and login with new credentials
        self.client.get('/logout')
        new_login = self.client.post('/api/login', json={
            'username': 'pribadi',
            'password': 'supersecretpass'
        })
        self.assertEqual(new_login.status_code, 200)
        self.assertTrue(json.loads(new_login.data)['success'])

        # Restore back to admin/admin123 for other tests
        user = get_user_by_username('pribadi')
        if user:
            update_user_credentials(user['id'], 'admin', generate_password_hash('admin123'))

if __name__ == '__main__':
    unittest.main()

