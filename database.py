import os
import sqlite3
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), 'mymoney.db')
UPLOAD_DIR = os.path.join(os.path.dirname(__file__), 'uploads')

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn

def init_db():
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    with get_db() as conn:
        cursor = conn.cursor()

        # 1. Settings Table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
        ''')

        # 2. Categories Table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                type TEXT NOT NULL, -- 'income' or 'expense'
                name TEXT NOT NULL UNIQUE,
                icon TEXT DEFAULT '🏷️'
            )
        ''')

        # 3. Transactions Table (Pemasukan & Pengeluaran)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                type TEXT NOT NULL, -- 'income' or 'expense'
                title TEXT NOT NULL,
                amount REAL NOT NULL,
                date TEXT NOT NULL, -- YYYY-MM-DD
                category TEXT NOT NULL,
                notes TEXT,
                receipt_filename TEXT,
                created_at TEXT NOT NULL
            )
        ''')

        # 4. Monthly Budgets (Batas Pengeluaran Bulanan)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS monthly_budgets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                month TEXT NOT NULL UNIQUE, -- YYYY-MM
                amount REAL NOT NULL,
                created_at TEXT NOT NULL
            )
        ''')

        # 5. Category Budgets (Budget per Kategori)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS category_budgets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL UNIQUE,
                amount REAL NOT NULL,
                created_at TEXT NOT NULL
            )
        ''')

        # 6. Planned Events / Activities (Rencana Kegiatan & Pengeluaran Mendatang)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS planned_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                estimated_budget REAL NOT NULL,
                date TEXT NOT NULL, -- YYYY-MM-DD
                category TEXT NOT NULL,
                priority TEXT NOT NULL DEFAULT 'penting', -- 'wajib', 'penting', 'opsional'
                reminder_offset INTEGER NOT NULL DEFAULT 1, -- 0 (Hari H), 1 (H-1), 3 (H-3), 7 (H-7)
                is_recurring INTEGER NOT NULL DEFAULT 0, -- 0 or 1
                recurrence_type TEXT DEFAULT 'none', -- 'monthly' or 'none'
                notes TEXT,
                is_completed INTEGER NOT NULL DEFAULT 0,
                converted_transaction_id INTEGER,
                created_at TEXT NOT NULL,
                FOREIGN KEY (converted_transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
            )
        ''')

        # 7. Savings Goals (Target Tabungan)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS savings_goals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                target_amount REAL NOT NULL,
                current_amount REAL NOT NULL DEFAULT 0,
                target_date TEXT,
                notes TEXT,
                created_at TEXT NOT NULL
            )
        ''')

        # 8. Users Table (Akun Administrator Pribadi)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

        conn.commit()

        # Seed initial default settings and data if empty
        seed_default_data(conn)

def seed_default_data(conn):
    cursor = conn.cursor()
    now_str = datetime.now().isoformat()
    current_month = datetime.now().strftime('%Y-%m')

    # Seed default settings
    default_settings = [
        ('initial_balance', '0'),
        ('min_balance', '1000000'),             # Rp1.000.000 minimum balance alert
        ('default_monthly_budget', '2000000'),  # Rp2.000.000 monthly expense limit
        ('app_name', 'MyMoney Planner'),
        ('tagline', 'Kelola Keuanganmu, Rencanakan Masa Depanmu')
    ]
    for key, val in default_settings:
        cursor.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (key, val))

    # Seed default categories
    default_income_cats = [
        ('income', 'Kiriman uang', '💸'),
        ('income', 'Gaji', '💼'),
        ('income', 'Kerja sampingan', '💻'),
        ('income', 'Bonus', '🎁'),
        ('income', 'Lainnya', '🏷️')
    ]
    default_expense_cats = [
        ('expense', 'Makanan', '🍜'),
        ('expense', 'Transportasi', '🛵'),
        ('expense', 'Kos atau kontrakan', '🏠'),
        ('expense', 'Kuliah', '🎓'),
        ('expense', 'Servis kendaraan', '🔧'),
        ('expense', 'Kesehatan', '💊'),
        ('expense', 'Pulsa dan internet', '📱'),
        ('expense', 'Belanja', '🛍️'),
        ('expense', 'Hiburan', '🎮'),
        ('expense', 'Lainnya', '🏷️')
    ]
    for ctype, name, icon in default_income_cats + default_expense_cats:
        cursor.execute("INSERT OR IGNORE INTO categories (type, name, icon) VALUES (?, ?, ?)", (ctype, name, icon))

    # Seed default category budgets
    default_cat_budgets = [
        ('Makanan', 1000000),
        ('Transportasi', 500000),
        ('Kos atau kontrakan', 800000)
    ]
    for cat, amt in default_cat_budgets:
        cursor.execute("INSERT OR IGNORE INTO category_budgets (category, amount, created_at) VALUES (?, ?, ?)", (cat, amt, now_str))

    # Seed monthly budget for current month if not exists
    cursor.execute("INSERT OR IGNORE INTO monthly_budgets (month, amount, created_at) VALUES (?, ?, ?)", (current_month, 2000000, now_str))

    # Seed default admin user if users table is empty
    cursor.execute("SELECT COUNT(*) FROM users")
    if cursor.fetchone()[0] == 0:
        from werkzeug.security import generate_password_hash
        default_user = os.environ.get('MYMONEY_ADMIN_USER', 'admin')
        default_pass = os.environ.get('MYMONEY_ADMIN_PASS', 'admin123')
        pwd_hash = generate_password_hash(default_pass)
        cursor.execute('''
            INSERT INTO users (username, password_hash, created_at, updated_at)
            VALUES (?, ?, ?, ?)
        ''', (default_user, pwd_hash, now_str, now_str))

    # Check if transactions table is empty, seed initial sample data as requested in prompt!
    cursor.execute("SELECT COUNT(*) FROM transactions")
    if cursor.fetchone()[0] == 0:
        # Initial balance setup via setting or seed transaction
        cursor.execute("UPDATE settings SET value = '8325000' WHERE key = 'initial_balance'")

        # 1. Pemasukan contoh: Kiriman uang — Rp1.000.000 — 5 November 2026 (or current month)
        sample_income = [
            ('income', 'Kiriman uang orang tua', 1000000, f"{current_month}-05", 'Kiriman uang', 'Kiriman bulanan awal bulan', None, now_str),
        ]
        for row in sample_income:
            cursor.execute('''
                INSERT INTO transactions (type, title, amount, date, category, notes, receipt_filename, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''', row)

        # 2. Pengeluaran contoh: Makan — Rp25.000
        sample_expenses = [
            ('expense', 'Makan siang & es teh', 25000, f"{current_month}-08", 'Makanan', 'Warung prasmanan', None, now_str),
        ]
        for row in sample_expenses:
            cursor.execute('''
                INSERT INTO transactions (type, title, amount, date, category, notes, receipt_filename, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''', row)

        # 3. Rencana Kegiatan Mendatang contoh:
        # - Servis Motor: Rp300.000 (15 November)
        # - Bayar Kos: Rp800.000 (25 November, bulanan berulang)
        # - Kegiatan Kampus: Rp200.000 (28 November)
        # Total rencana = Rp1.300.000
        # Saldo = Rp8.325.000 + 1.000.000 - 25.000 = Rp9.300.000!
        # Uang Aman Digunakan = Rp9.300.000 - Rp1.300.000 = Rp8.000.000! Exactly matching user prompt specification!
        sample_planned = [
            ('Servis Motor', 300000, f"{current_month}-15", 'Servis kendaraan', 'wajib', 1, 0, 'none', 'Ganti oli dan servis rutin bengkel resmi', 0, None, now_str),
            ('Bayar Kos', 800000, f"{current_month}-25", 'Kos atau kontrakan', 'wajib', 3, 1, 'monthly', 'Pembayaran sewa kos bulanan ke ibu kos', 0, None, now_str),
            ('Kegiatan Kampus', 200000, f"{current_month}-28", 'Kuliah', 'penting', 1, 0, 'none', 'Iuran kepanitiaan seminar kampus', 0, None, now_str)
        ]
        for row in sample_planned:
            cursor.execute('''
                INSERT INTO planned_events (title, estimated_budget, date, category, priority, reminder_offset, is_recurring, recurrence_type, notes, is_completed, converted_transaction_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', row)

        # 4. Target Tabungan contoh:
        # Laptop Baru - Target: Rp10.000.000, Tabungan saat ini: Rp4.500.000 (45% tercapai)
        # Dana Darurat - Target: Rp5.000.000, Tabungan saat ini: Rp2.500.000
        sample_savings = [
            ('Laptop Baru', 10000000, 4500000, '2027-06-30', 'Untuk upgrade alat kuliah dan tugas akhir coding', now_str),
            ('Dana Darurat', 5000000, 2500000, '2027-12-31', 'Simpanan jaga-jaga minimal 3 bulan pengeluaran', now_str)
        ]
        for row in sample_savings:
            cursor.execute('''
                INSERT INTO savings_goals (title, target_amount, current_amount, target_date, notes, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', row)

    conn.commit()

def get_user_by_username(username):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", (username.strip(),))
        row = cursor.fetchone()
        return dict(row) if row else None

def get_user_by_id(user_id):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE id = ?", (user_id,))
        row = cursor.fetchone()
        return dict(row) if row else None

def update_user_credentials(user_id, new_username, new_password_hash):
    now_str = datetime.now().isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE users 
            SET username = ?, password_hash = ?, updated_at = ?
            WHERE id = ?
        ''', (new_username.strip(), new_password_hash, now_str, user_id))
        conn.commit()

if __name__ == '__main__':
    init_db()
    print("Database initialized successfully at:", DB_PATH)

