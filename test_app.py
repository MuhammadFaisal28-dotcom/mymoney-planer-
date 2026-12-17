import unittest
import json
from app import app
from database import init_db

class TestMyMoneyPlanner(unittest.TestCase):
    def setUp(self):
        init_db()
        self.client = app.test_client()
        # Log in with the administrator account
        self.client.post('/api/login', json={'username': 'admin', 'password': 'admin123'})

    def test_index_page(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertIn(b'MyMoney Planner', response.data)
        self.assertIn(b'Kelola Keuanganmu, Rencanakan Masa Depanmu', response.data)

    def test_dashboard_api(self):
        response = self.client.get('/api/dashboard?month=2026-11')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        self.assertTrue(data['success'])
        
        # Verify core math required in prompt
        # Saldo: 8.325.000 + 1.000.000 - 25.000 = 9.300.000
        self.assertEqual(data['current_balance'], 9300000.0)
        
        # Rencana: 300.000 (Servis Motor) + 800.000 (Kos) + 200.000 (Kampus) = 1.300.000
        self.assertEqual(data['total_planned_upcoming'], 1300000.0)
        
        # Perkiraan Uang Aman Digunakan = 9.300.000 - 1.300.000 = 8.000.000
        self.assertEqual(data['safe_to_spend'], 8000000.0)

        # Monthly income & expense
        self.assertEqual(data['month_income'], 1000000.0)
        self.assertEqual(data['month_expense'], 25000.0)

        # Monthly budget
        self.assertEqual(data['monthly_budget'], 2000000.0)
        self.assertEqual(data['remaining_budget'], 1975000.0)
        self.assertEqual(data['budget_status'], 'aman')

    def test_transactions_crud(self):
        # 1. Add income
        resp = self.client.post('/api/transactions', json={
            'type': 'income',
            'title': 'Gaji Part Time',
            'amount': 500000,
            'date': '2026-11-10',
            'category': 'Gaji',
            'notes': 'Tambahan'
        })
        self.assertEqual(resp.status_code, 200)
        tx_id = json.loads(resp.data)['id']

        # 2. Get transaction
        resp = self.client.get(f'/api/transactions/{tx_id}')
        self.assertEqual(resp.status_code, 200)
        tx = json.loads(resp.data)['transaction']
        self.assertEqual(tx['amount'], 500000.0)

        # 3. Delete transaction
        resp = self.client.delete(f'/api/transactions/{tx_id}')
        self.assertEqual(resp.status_code, 200)

    def test_planned_events_and_convert(self):
        # Add planned event
        resp = self.client.post('/api/planned-events', json={
            'title': 'Beli Buku Catatan',
            'estimated_budget': 50000,
            'date': '2026-11-20',
            'category': 'Kuliah',
            'priority': 'opsional',
            'reminder_offset': 1,
            'is_recurring': 0,
            'notes': 'Toko buku'
        })
        self.assertEqual(resp.status_code, 200)
        ev_id = json.loads(resp.data)['id']

        # Convert to real expense
        resp = self.client.post(f'/api/planned-events/{ev_id}/convert', json={
            'amount': 48000,
            'date': '2026-11-20',
            'notes': 'Diskon 2000'
        })
        self.assertEqual(resp.status_code, 200)
        res_data = json.loads(resp.data)
        self.assertTrue(res_data['success'])

        # Clean up created expense
        tx_id = res_data['transaction_id']
        self.client.delete(f'/api/transactions/{tx_id}')
        self.client.delete(f'/api/planned-events/{ev_id}')

    def test_calendar_and_reports(self):
        # Test calendar
        resp = self.client.get('/api/calendar?month=2026-11')
        self.assertEqual(resp.status_code, 200)
        c_data = json.loads(resp.data)
        self.assertTrue(c_data['success'])

        # Test reports
        resp = self.client.get('/api/reports?month=2026-11')
        self.assertEqual(resp.status_code, 200)
        r_data = json.loads(resp.data)
        self.assertTrue(r_data['success'])
        self.assertEqual(r_data['month_income'], 1000000.0)
        self.assertEqual(r_data['month_expense'], 25000.0)

if __name__ == '__main__':
    unittest.main()

