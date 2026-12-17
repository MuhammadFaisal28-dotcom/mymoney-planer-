import os
import uuid
import secrets
from datetime import datetime, date, timedelta
from flask import Flask, render_template, request, jsonify, send_from_directory, session, redirect, url_for, Response
from werkzeug.utils import secure_filename
from werkzeug.security import check_password_hash, generate_password_hash
from database import get_db, init_db, DB_PATH, UPLOAD_DIR, get_user_by_username, get_user_by_id, update_user_credentials

app = Flask(__name__)
app.config['UPLOAD_FOLDER'] = UPLOAD_DIR
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # Max 16MB file upload

def get_setting(conn, key, default=''):
    cur = conn.cursor()
    cur.execute("SELECT value FROM settings WHERE key = ?", (key,))
    row = cur.fetchone()
    return row['value'] if row else default

def set_setting(conn, key, value):
    cur = conn.cursor()
    cur.execute("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, str(value)))
    conn.commit()

# -------------------------------------------------------------
# SESSION & SECURITY CONFIGURATION
# -------------------------------------------------------------
def get_or_create_secret_key():
    with get_db() as conn:
        key = get_setting(conn, 'flask_secret_key')
        if not key:
            key = secrets.token_hex(32)
            set_setting(conn, 'flask_secret_key', key)
        return key

app.secret_key = get_or_create_secret_key()
app.config['SESSION_COOKIE_HTTPONLY'] = True
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=7)

# -------------------------------------------------------------
# BRUTE FORCE & RATE LIMITING PROTECTION FOR LOGIN
# -------------------------------------------------------------
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = 15
login_failed_attempts = {}

def get_client_ip():
    if request.headers.get('X-Forwarded-For'):
        return request.headers.get('X-Forwarded-For').split(',')[0].strip()
    return request.remote_addr or '127.0.0.1'

def is_login_rate_limited(ip_or_user):
    now = datetime.now()
    attempts = login_failed_attempts.get(ip_or_user, [])
    cutoff = now - timedelta(minutes=LOCKOUT_MINUTES)
    valid_attempts = [t for t in attempts if t > cutoff]
    login_failed_attempts[ip_or_user] = valid_attempts
    return len(valid_attempts) >= MAX_FAILED_ATTEMPTS

def record_failed_login(ip_or_user):
    now = datetime.now()
    if ip_or_user not in login_failed_attempts:
        login_failed_attempts[ip_or_user] = []
    login_failed_attempts[ip_or_user].append(now)

def reset_failed_login(ip_or_user):
    if ip_or_user in login_failed_attempts:
        del login_failed_attempts[ip_or_user]

# -------------------------------------------------------------
# GLOBAL AUTHENTICATION CHECK (URL & API PROTECTION)
# -------------------------------------------------------------
@app.before_request
def require_login():
    # 1. Allow static resources (CSS, JS, Fonts, Images)
    if request.path.startswith('/static/'):
        return None
    # 2. Allow favicon and app icon
    if request.path in ['/favicon.ico', '/MyMoney_Planner_Icon_Besar.ico']:
        return None
    # 3. Allow login page and login API
    if request.path in ['/login', '/api/login']:
        return None

    # 4. Check session login
    user_id = session.get('user_id')
    if not user_id:
        # If API request or file upload request, return 401 Unauthorized JSON
        if request.path.startswith('/api/') or request.path.startswith('/uploads/'):
            return jsonify({
                'success': False,
                'message': 'Sesi Anda telah berakhir atau belum login. Silakan masuk terlebih dahulu.',
                'redirect': '/login'
            }), 401
        # If HTML page request, redirect to login page
        return redirect('/login')

    return None

ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf'}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def parse_float(val, default=0.0):
    try:
        if val is None:
            return default
        # Handle string formatting like 1.000.000 or commas
        if isinstance(val, str):
            val = val.replace('Rp', '').replace('rp', '').replace('.', '').replace(',', '.').strip()
        return float(val)
    except (ValueError, TypeError):
        return default

# Helper for Indonesian Month names
INDONESIAN_MONTHS = [
    '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
]

def format_rupiah(val):
    try:
        val = int(round(float(val)))
        is_neg = val < 0
        val_str = f"{abs(val):,}".replace(',', '.')
        return f"-Rp{val_str}" if is_neg else f"Rp{val_str}"
    except:
        return "Rp0"

@app.route('/')
def index():
    return render_template('index.html')

# ==========================================
# AUTHENTICATION & LOGIN ROUTES
# ==========================================
@app.route('/login', methods=['GET'])
def login_page():
    # If already logged in, redirect straight to dashboard
    if session.get('user_id'):
        return redirect('/')
    return render_template('login.html')

@app.route('/api/login', methods=['POST'])
def api_login():
    ip = get_client_ip()
    data = request.get_json() or request.form or {}
    username = str(data.get('username', '')).strip()
    password = str(data.get('password', ''))

    # Check brute force rate limit
    if is_login_rate_limited(ip) or is_login_rate_limited(username):
        return jsonify({
            'success': False,
            'message': f'Terlalu banyak percobaan login yang gagal. Akun dikunci sementara selama {LOCKOUT_MINUTES} menit demi keamanan.'
        }), 429

    if not username or not password:
        return jsonify({
            'success': False,
            'message': 'Username dan password wajib diisi.'
        }), 400

    user = get_user_by_username(username)

    if not user or not check_password_hash(user['password_hash'], password):
        record_failed_login(ip)
        record_failed_login(username)
        return jsonify({
            'success': False,
            'message': 'Username atau password salah'
        }), 401

    # Login successful! Reset failed counter & create secure session
    reset_failed_login(ip)
    reset_failed_login(username)
    session.permanent = True
    session['user_id'] = user['id']
    session['username'] = user['username']

    return jsonify({
        'success': True,
        'message': 'Login berhasil! Mengalihkan ke Dashboard...',
        'redirect': '/',
        'username': user['username']
    })

@app.route('/logout', methods=['GET'])
def logout_page():
    session.clear()
    return redirect('/login')

@app.route('/api/logout', methods=['POST'])
def api_logout():
    session.clear()
    return jsonify({
        'success': True,
        'message': 'Berhasil logout.',
        'redirect': '/login'
    })

@app.route('/api/me', methods=['GET'])
def get_current_user():
    user_id = session.get('user_id')
    user = get_user_by_id(user_id) if user_id else None
    if not user:
        return jsonify({'success': False, 'logged_in': False}), 401
    return jsonify({
        'success': True,
        'logged_in': True,
        'user_id': user['id'],
        'username': user['username']
    })

@app.route('/api/change-credentials', methods=['POST'])
def change_credentials():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({'success': False, 'message': 'Tidak terotentikasi.'}), 401

    user = get_user_by_id(user_id)
    if not user:
        return jsonify({'success': False, 'message': 'Pengguna tidak ditemukan.'}), 404

    data = request.get_json() or {}
    current_password = str(data.get('current_password', ''))
    new_username = str(data.get('new_username', user['username'])).strip()
    new_password = str(data.get('new_password', ''))
    confirm_password = str(data.get('confirm_password', ''))

    if not current_password:
        return jsonify({'success': False, 'message': 'Password saat ini harus diisi untuk konfirmasi keamanan.'}), 400

    if not check_password_hash(user['password_hash'], current_password):
        return jsonify({'success': False, 'message': 'Password saat ini yang Anda masukkan salah.'}), 400

    if not new_username:
        return jsonify({'success': False, 'message': 'Username baru tidak boleh kosong.'}), 400

    # If new password is provided, validate length and match
    if new_password:
        if len(new_password) < 6:
            return jsonify({'success': False, 'message': 'Password baru minimal harus 6 karakter.'}), 400
        if new_password != confirm_password:
            return jsonify({'success': False, 'message': 'Konfirmasi password baru tidak cocok.'}), 400
        new_hash = generate_password_hash(new_password)
    else:
        new_hash = user['password_hash']

    update_user_credentials(user_id, new_username, new_hash)
    session['username'] = new_username

    return jsonify({
        'success': True,
        'message': 'Username dan password berhasil diperbarui!',
        'new_username': new_username
    })

@app.route('/uploads/<filename>')
def uploaded_file(filename):
    return send_from_directory(app.config['UPLOAD_FOLDER'], filename)

# ==========================================
# 1. DASHBOARD & STATS API
# ==========================================
@app.route('/api/dashboard', methods=['GET'])
def get_dashboard():
    month = request.args.get('month', datetime.now().strftime('%Y-%m'))
    today_str = datetime.now().strftime('%Y-%m-%d')
    today_date = datetime.now().date()

    with get_db() as conn:
        cursor = conn.cursor()

        # 1. Saldo Awal (Initial Balance)
        initial_balance = parse_float(get_setting(conn, 'initial_balance', '0'))
        min_balance = parse_float(get_setting(conn, 'min_balance', '1000000'))
        default_monthly_budget = parse_float(get_setting(conn, 'default_monthly_budget', '2000000'))

        # 2. Total Pemasukan & Pengeluaran Sepanjang Waktu (All-time for current balance)
        cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'income'")
        all_time_income = cursor.fetchone()[0]

        cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'expense'")
        all_time_expense = cursor.fetchone()[0]

        current_balance = initial_balance + all_time_income - all_time_expense

        # 3. Pemasukan & Pengeluaran Bulan yang Dipilih (Selected Month)
        cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'income' AND strftime('%Y-%m', date) = ?", (month,))
        month_income = cursor.fetchone()[0]

        cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'expense' AND strftime('%Y-%m', date) = ?", (month,))
        month_expense = cursor.fetchone()[0]

        # 4. Batas Pengeluaran Bulanan (Monthly Expense Limit)
        cursor.execute("SELECT amount FROM monthly_budgets WHERE month = ?", (month,))
        mb_row = cursor.fetchone()
        monthly_budget = mb_row['amount'] if mb_row else default_monthly_budget

        remaining_budget = max(0.0, monthly_budget - month_expense)
        budget_percent = round((month_expense / monthly_budget * 100), 1) if monthly_budget > 0 else 0

        # Warning status calculation according to user rules:
        # 0-69% = aman (green)
        # 70-84% = waspada (yellow)
        # 85-99% = peringatan (orange)
        # >= 100% = bahaya (red)
        if budget_percent < 70:
            budget_status = 'aman'
            budget_status_label = 'Aman'
        elif budget_percent < 85:
            budget_status = 'waspada'
            budget_status_label = 'Mulai Berhati-hati'
        elif budget_percent < 100:
            budget_status = 'peringatan'
            budget_status_label = 'Hampir Mencapai Batas'
        else:
            budget_status = 'bahaya'
            budget_status_label = 'Batas Tercapai / Terlampaui'

        # 5. Rencana Pengeluaran Mendatang (Upcoming Planned Expenses)
        # Mengambil rencana yang belum diselesaikan (is_completed = 0) dan tanggalnya >= hari ini
        cursor.execute('''
            SELECT COALESCE(SUM(estimated_budget), 0) 
            FROM planned_events 
            WHERE is_completed = 0 AND date >= ?
        ''', (today_str,))
        total_planned_upcoming = cursor.fetchone()[0]

        # 6. Perkiraan Uang Aman Digunakan = Saldo saat ini - Total pengeluaran yang direncanakan
        safe_to_spend = current_balance - total_planned_upcoming

        # 7. Cek Peringatan Saldo Minimum
        is_below_min_balance = current_balance <= min_balance

        # 8. Pengeluaran Berdasarkan Kategori Bulan Ini (Chart Data)
        cursor.execute('''
            SELECT category, SUM(amount) as total 
            FROM transactions 
            WHERE type = 'expense' AND strftime('%Y-%m', date) = ?
            GROUP BY category 
            ORDER BY total DESC
        ''', (month,))
        category_expenses = [dict(row) for row in cursor.fetchall()]

        # 9. Tren Arus Kas 6 Bulan Terakhir (Cashflow Trend)
        cursor.execute('''
            SELECT strftime('%Y-%m', date) as mth,
                   SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as income,
                   SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as expense
            FROM transactions
            GROUP BY mth
            ORDER BY mth DESC
            LIMIT 6
        ''')
        trend_rows = [dict(r) for r in cursor.fetchall()]
        trend_rows.reverse()

        # 10. Transaksi Terbaru (5 transaksi terakhir)
        cursor.execute('''
            SELECT * FROM transactions 
            ORDER BY date DESC, id DESC 
            LIMIT 5
        ''')
        recent_transactions = [dict(row) for row in cursor.fetchall()]

        # 11. Kegiatan & Pengeluaran Terdekat (Upcoming Planned Events)
        cursor.execute('''
            SELECT * FROM planned_events 
            WHERE is_completed = 0 AND date >= ?
            ORDER BY date ASC, id ASC 
            LIMIT 5
        ''', (today_str,))
        upcoming_events = [dict(row) for row in cursor.fetchall()]

        # 12. Sistem Pengingat Aktif (Active Reminders)
        # reminder_offset: 0 (Hari H), 1 (H-1), 3 (H-3), 7 (H-7)
        cursor.execute('''
            SELECT * FROM planned_events 
            WHERE is_completed = 0
            ORDER BY date ASC
        ''')
        all_uncompleted = [dict(row) for row in cursor.fetchall()]
        active_reminders = []

        for ev in all_uncompleted:
            try:
                ev_date = datetime.strptime(ev['date'], '%Y-%m-%d').date()
                offset_days = int(ev.get('reminder_offset', 1))
                reminder_trigger_date = ev_date - timedelta(days=offset_days)
                days_left = (ev_date - today_date).days

                # Active if current date is within reminder window or overdue
                if today_date >= reminder_trigger_date:
                    if days_left == 0:
                        urgency_text = "Hari ini!"
                        status_color = "red"
                    elif days_left == 1:
                        urgency_text = "Besok"
                        status_color = "orange"
                    elif days_left > 1:
                        urgency_text = f"{days_left} hari lagi"
                        status_color = "yellow"
                    else:
                        urgency_text = f"Terlewat {abs(days_left)} hari"
                        status_color = "red"

                    ev_copy = dict(ev)
                    ev_copy['days_left'] = days_left
                    ev_copy['urgency_text'] = urgency_text
                    ev_copy['status_color'] = status_color
                    active_reminders.append(ev_copy)
            except Exception as e:
                continue

        # Sort reminders: overdue and today first
        active_reminders.sort(key=lambda x: x['days_left'])

        return jsonify({
            'success': True,
            'month': month,
            'current_balance': current_balance,
            'month_income': month_income,
            'month_expense': month_expense,
            'monthly_budget': monthly_budget,
            'remaining_budget': remaining_budget,
            'budget_percent': budget_percent,
            'budget_status': budget_status,
            'budget_status_label': budget_status_label,
            'total_planned_upcoming': total_planned_upcoming,
            'safe_to_spend': safe_to_spend,
            'min_balance': min_balance,
            'is_below_min_balance': is_below_min_balance,
            'category_expenses': category_expenses,
            'trend': trend_rows,
            'recent_transactions': recent_transactions,
            'upcoming_events': upcoming_events,
            'active_reminders': active_reminders
        })

# ==========================================
# 2. TRANSACTIONS API (Pemasukan & Pengeluaran)
# ==========================================
@app.route('/api/transactions', methods=['GET'])
def get_transactions():
    month = request.args.get('month', '')
    category = request.args.get('category', '')
    ttype = request.args.get('type', '')
    search = request.args.get('search', '').strip()

    query = "SELECT * FROM transactions WHERE 1=1"
    params = []

    if month:
        query += " AND strftime('%Y-%m', date) = ?"
        params.append(month)
    if category:
        query += " AND category = ?"
        params.append(category)
    if ttype in ['income', 'expense']:
        query += " AND type = ?"
        params.append(ttype)
    if search:
        query += " AND (title LIKE ? OR notes LIKE ?)"
        params.extend([f"%{search}%", f"%{search}%"])

    query += " ORDER BY date DESC, id DESC"

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(query, params)
        transactions = [dict(row) for row in cursor.fetchall()]

    return jsonify({'success': True, 'transactions': transactions})

@app.route('/api/transactions/export-csv', methods=['GET'])
def export_transactions_csv():
    import io, csv
    month = request.args.get('month', '')
    ttype = request.args.get('type', '')
    category = request.args.get('category', '')
    search = request.args.get('search', '').strip()

    query = "SELECT * FROM transactions WHERE 1=1"
    params = []
    if month:
        query += " AND strftime('%Y-%m', date) = ?"
        params.append(month)
    if ttype in ['income', 'expense']:
        query += " AND type = ?"
        params.append(ttype)
    if category:
        query += " AND category = ?"
        params.append(category)
    if search:
        query += " AND (title LIKE ? OR notes LIKE ?)"
        params.extend([f"%{search}%", f"%{search}%"])
    query += " ORDER BY date DESC, id DESC"

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(query, params)
        rows = cursor.fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    # UTF-8 BOM so Excel opens it with proper accents and formatting
    output.write('\ufeff')
    writer.writerow(['ID', 'Tanggal', 'Jenis', 'Nama Transaksi', 'Kategori', 'Jumlah (Rp)', 'Catatan', 'Nama Bukti'])
    for r in rows:
        kind = 'Pemasukan' if r['type'] == 'income' else 'Pengeluaran'
        writer.writerow([r['id'], r['date'], kind, r['title'], r['category'], int(r['amount']), r['notes'] or '', r['receipt_filename'] or ''])

    output.seek(0)
    filename = f"transaksi_{month or 'semua'}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

@app.route('/api/transactions', methods=['POST'])
def add_transaction():
    is_form = request.content_type and 'multipart/form-data' in request.content_type
    if is_form:
        data = request.form
        file = request.files.get('receipt')
    else:
        data = request.get_json() or {}
        file = None

    ttype = data.get('type')
    title = data.get('title', '').strip()
    amount = parse_float(data.get('amount'))
    date_val = data.get('date', datetime.now().strftime('%Y-%m-%d')).strip()
    category = data.get('category', '').strip()
    notes = data.get('notes', '').strip()

    if not title or amount <= 0 or ttype not in ['income', 'expense']:
        return jsonify({'success': False, 'message': 'Data tidak valid. Periksa judul, jumlah, dan jenis transaksi.'}), 400

    filename = None
    if file and allowed_file(file.filename):
        ext = file.filename.rsplit('.', 1)[1].lower()
        filename = f"receipt_{uuid.uuid4().hex[:10]}_{int(datetime.now().timestamp())}.{ext}"
        file.save(os.path.join(app.config['UPLOAD_FOLDER'], filename))

    now_str = datetime.now().isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO transactions (type, title, amount, date, category, notes, receipt_filename, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ''', (ttype, title, amount, date_val, category, notes, filename, now_str))
        conn.commit()
        new_id = cursor.lastrowid

    return jsonify({'success': True, 'id': new_id, 'message': 'Transaksi berhasil disimpan!'})

@app.route('/api/transactions/<int:tx_id>', methods=['GET'])
def get_single_transaction(tx_id):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({'success': False, 'message': 'Transaksi tidak ditemukan.'}), 404
        return jsonify({'success': True, 'transaction': dict(row)})

@app.route('/api/transactions/<int:tx_id>', methods=['PUT', 'POST'])
def update_transaction(tx_id):
    is_form = request.content_type and 'multipart/form-data' in request.content_type
    if is_form:
        data = request.form
        file = request.files.get('receipt')
    else:
        data = request.get_json() or {}
        file = None

    title = data.get('title', '').strip()
    amount = parse_float(data.get('amount'))
    date_val = data.get('date', '').strip()
    category = data.get('category', '').strip()
    notes = data.get('notes', '').strip()
    ttype = data.get('type')

    if not title or amount <= 0:
        return jsonify({'success': False, 'message': 'Data tidak valid. Periksa judul dan jumlah.'}), 400

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,))
        existing = cursor.fetchone()
        if not existing:
            return jsonify({'success': False, 'message': 'Transaksi tidak ditemukan.'}), 404

        filename = existing['receipt_filename']
        if file and allowed_file(file.filename):
            ext = file.filename.rsplit('.', 1)[1].lower()
            filename = f"receipt_{uuid.uuid4().hex[:10]}_{int(datetime.now().timestamp())}.{ext}"
            file.save(os.path.join(app.config['UPLOAD_FOLDER'], filename))

        cursor.execute('''
            UPDATE transactions 
            SET title = ?, amount = ?, date = ?, category = ?, notes = ?, type = ?, receipt_filename = ?
            WHERE id = ?
        ''', (title, amount, date_val or existing['date'], category or existing['category'], notes, ttype or existing['type'], filename, tx_id))
        conn.commit()

    return jsonify({'success': True, 'message': 'Transaksi berhasil diperbarui!'})

@app.route('/api/transactions/<int:tx_id>', methods=['DELETE'])
def delete_transaction(tx_id):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT receipt_filename FROM transactions WHERE id = ?", (tx_id,))
        row = cursor.fetchone()
        if row and row['receipt_filename']:
            file_path = os.path.join(app.config['UPLOAD_FOLDER'], row['receipt_filename'])
            if os.path.exists(file_path):
                try:
                    os.remove(file_path)
                except:
                    pass

        cursor.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
        conn.commit()

    return jsonify({'success': True, 'message': 'Transaksi berhasil dihapus.'})

# ==========================================
# 3. PLANNED EVENTS & REMINDERS API
# ==========================================
@app.route('/api/planned-events', methods=['GET'])
def get_planned_events():
    month = request.args.get('month', '')
    status = request.args.get('status', 'all') # 'all', 'pending', 'completed'

    query = "SELECT * FROM planned_events WHERE 1=1"
    params = []

    if month:
        query += " AND strftime('%Y-%m', date) = ?"
        params.append(month)
    if status == 'pending':
        query += " AND is_completed = 0"
    elif status == 'completed':
        query += " AND is_completed = 1"

    query += " ORDER BY date ASC, id ASC"

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(query, params)
        events = [dict(row) for row in cursor.fetchall()]

    return jsonify({'success': True, 'events': events})

@app.route('/api/planned-events', methods=['POST'])
def add_planned_event():
    data = request.get_json() or {}
    title = data.get('title', '').strip()
    estimated_budget = parse_float(data.get('estimated_budget'))
    date_val = data.get('date', datetime.now().strftime('%Y-%m-%d')).strip()
    category = data.get('category', 'Lainnya').strip()
    priority = data.get('priority', 'penting').strip().lower() # 'wajib', 'penting', 'opsional'
    reminder_offset = int(data.get('reminder_offset', 1))
    is_recurring = 1 if data.get('is_recurring') else 0
    recurrence_type = data.get('recurrence_type', 'none') if is_recurring else 'none'
    notes = data.get('notes', '').strip()

    if not title or estimated_budget <= 0:
        return jsonify({'success': False, 'message': 'Judul dan estimasi budget harus diisi.'}), 400

    now_str = datetime.now().isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO planned_events (title, estimated_budget, date, category, priority, reminder_offset, is_recurring, recurrence_type, notes, is_completed, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        ''', (title, estimated_budget, date_val, category, priority, reminder_offset, is_recurring, recurrence_type, notes, now_str))
        conn.commit()
        new_id = cursor.lastrowid

    return jsonify({'success': True, 'id': new_id, 'message': 'Rencana kegiatan berhasil ditambahkan!'})

@app.route('/api/planned-events/<int:event_id>', methods=['PUT'])
def update_planned_event(event_id):
    data = request.get_json() or {}
    title = data.get('title', '').strip()
    estimated_budget = parse_float(data.get('estimated_budget'))
    date_val = data.get('date', '').strip()
    category = data.get('category', '').strip()
    priority = data.get('priority', 'penting').strip().lower()
    reminder_offset = int(data.get('reminder_offset', 1))
    is_recurring = 1 if data.get('is_recurring') else 0
    recurrence_type = data.get('recurrence_type', 'none') if is_recurring else 'none'
    notes = data.get('notes', '').strip()
    is_completed = 1 if data.get('is_completed') else 0

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE planned_events
            SET title = ?, estimated_budget = ?, date = ?, category = ?, priority = ?, reminder_offset = ?, is_recurring = ?, recurrence_type = ?, notes = ?, is_completed = ?
            WHERE id = ?
        ''', (title, estimated_budget, date_val, category, priority, reminder_offset, is_recurring, recurrence_type, notes, is_completed, event_id))
        conn.commit()

    return jsonify({'success': True, 'message': 'Rencana kegiatan berhasil diperbarui!'})

@app.route('/api/planned-events/<int:event_id>/convert', methods=['POST'])
def convert_planned_event(event_id):
    """
    Ketika user benar-benar mengeluarkan uang untuk rencana ini:
    1. Otomatis catat sebagai pengeluaran riil di tabel transactions.
    2. Tandai rencana kegiatan sebagai selesai (is_completed = 1).
    3. Jika kegiatan berulang bulanan (is_recurring == 1), otomatis buat rencana untuk bulan berikutnya!
    """
    is_form = request.content_type and 'multipart/form-data' in request.content_type
    if is_form:
        data = request.form
        file = request.files.get('receipt')
    else:
        data = request.get_json() or {}
        file = None

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM planned_events WHERE id = ?", (event_id,))
        event = cursor.fetchone()
        if not event:
            return jsonify({'success': False, 'message': 'Rencana kegiatan tidak ditemukan.'}), 404

        actual_amount = parse_float(data.get('amount', event['estimated_budget']))
        actual_date = data.get('date', event['date'])
        notes = data.get('notes', event['notes'] or '')

        filename = None
        if file and allowed_file(file.filename):
            ext = file.filename.rsplit('.', 1)[1].lower()
            filename = f"receipt_{uuid.uuid4().hex[:10]}_{int(datetime.now().timestamp())}.{ext}"
            file.save(os.path.join(app.config['UPLOAD_FOLDER'], filename))

        now_str = datetime.now().isoformat()

        # 1. Catat transaksi pengeluaran
        cursor.execute('''
            INSERT INTO transactions (type, title, amount, date, category, notes, receipt_filename, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ''', ('expense', event['title'], actual_amount, actual_date, event['category'], f"Realisasi rencana: {notes}".strip(), filename, now_str))
        tx_id = cursor.lastrowid

        # 2. Update status rencana menjadi selesai
        cursor.execute('''
            UPDATE planned_events 
            SET is_completed = 1, converted_transaction_id = ?
            WHERE id = ?
        ''', (tx_id, event_id))

        # 3. Tangani kegiatan berulang (Recurring Events)
        new_recurring_event_id = None
        if event['is_recurring'] == 1 and event['recurrence_type'] == 'monthly':
            try:
                curr_dt = datetime.strptime(event['date'], '%Y-%m-%d')
                # Tambah 1 bulan
                if curr_dt.month == 12:
                    next_month_dt = curr_dt.replace(year=curr_dt.year + 1, month=1)
                else:
                    # handle month end days
                    try:
                        next_month_dt = curr_dt.replace(month=curr_dt.month + 1)
                    except ValueError:
                        next_month_dt = (curr_dt.replace(day=1) + timedelta(days=32)).replace(day=curr_dt.day)

                next_date_str = next_month_dt.strftime('%Y-%m-%d')
                cursor.execute('''
                    INSERT INTO planned_events (title, estimated_budget, date, category, priority, reminder_offset, is_recurring, recurrence_type, notes, is_completed, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 1, 'monthly', ?, 0, ?)
                ''', (event['title'], event['estimated_budget'], next_date_str, event['category'], event['priority'], event['reminder_offset'], event['notes'], now_str))
                new_recurring_event_id = cursor.lastrowid
            except Exception as e:
                pass

        conn.commit()

    msg = 'Kegiatan berhasil direalisasikan dan dicatat sebagai pengeluaran!'
    if new_recurring_event_id:
        msg += ' Pengingat otomatis untuk bulan berikutnya telah dibuat.'

    return jsonify({'success': True, 'transaction_id': tx_id, 'message': msg})

@app.route('/api/planned-events/<int:event_id>', methods=['DELETE'])
def delete_planned_event(event_id):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM planned_events WHERE id = ?", (event_id,))
        conn.commit()
    return jsonify({'success': True, 'message': 'Rencana kegiatan berhasil dihapus.'})

# ==========================================
# 4. BUDGETS API (Batas Bulanan & Kategori)
# ==========================================
@app.route('/api/budgets', methods=['GET'])
def get_budgets():
    month = request.args.get('month', datetime.now().strftime('%Y-%m'))
    with get_db() as conn:
        cursor = conn.cursor()
        default_monthly_budget = parse_float(get_setting(conn, 'default_monthly_budget', '2000000'))

        # Batas bulanan
        cursor.execute("SELECT * FROM monthly_budgets WHERE month = ?", (month,))
        mb_row = cursor.fetchone()
        monthly_limit = mb_row['amount'] if mb_row else default_monthly_budget

        # Realisasi pengeluaran bulan ini
        cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'expense' AND strftime('%Y-%m', date) = ?", (month,))
        total_expense = cursor.fetchone()[0]

        # Budget per kategori
        cursor.execute("SELECT * FROM category_budgets ORDER BY category ASC")
        cat_budgets = [dict(r) for r in cursor.fetchall()]

        # Hitung pengeluaran per kategori untuk bulan ini
        cursor.execute('''
            SELECT category, SUM(amount) as used 
            FROM transactions 
            WHERE type = 'expense' AND strftime('%Y-%m', date) = ?
            GROUP BY category
        ''', (month,))
        cat_expenses = {r['category']: r['used'] for r in cursor.fetchall()}

        category_budget_list = []
        for cb in cat_budgets:
            cat_name = cb['category']
            limit_amt = cb['amount']
            used_amt = cat_expenses.get(cat_name, 0.0)
            rem_amt = max(0.0, limit_amt - used_amt)
            pct = round((used_amt / limit_amt * 100), 1) if limit_amt > 0 else 0

            if pct < 70:
                c_status = 'aman'
            elif pct < 85:
                c_status = 'waspada'
            elif pct < 100:
                c_status = 'peringatan'
            else:
                c_status = 'bahaya'

            category_budget_list.append({
                'id': cb['id'],
                'category': cat_name,
                'amount': limit_amt,
                'used': used_amt,
                'remaining': rem_amt,
                'percent': pct,
                'status': c_status
            })

    return jsonify({
        'success': True,
        'month': month,
        'monthly_budget': monthly_limit,
        'total_expense': total_expense,
        'remaining_budget': max(0.0, monthly_limit - total_expense),
        'percent_used': round((total_expense / monthly_limit * 100), 1) if monthly_limit > 0 else 0,
        'category_budgets': category_budget_list
    })

@app.route('/api/budgets/monthly', methods=['POST'])
def set_monthly_budget():
    data = request.get_json() or {}
    month = data.get('month', datetime.now().strftime('%Y-%m'))
    amount = parse_float(data.get('amount'))

    if amount < 0:
        return jsonify({'success': False, 'message': 'Batas pengeluaran tidak boleh negatif.'}), 400

    now_str = datetime.now().isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO monthly_budgets (month, amount, created_at)
            VALUES (?, ?, ?)
            ON CONFLICT(month) DO UPDATE SET amount = excluded.amount
        ''', (month, amount, now_str))
        conn.commit()

    return jsonify({'success': True, 'message': f'Batas pengeluaran bulan {month} berhasil disimpan!'})

@app.route('/api/budgets/category', methods=['POST'])
def set_category_budget():
    data = request.get_json() or {}
    category = data.get('category', '').strip()
    amount = parse_float(data.get('amount'))

    if not category or amount <= 0:
        return jsonify({'success': False, 'message': 'Kategori dan jumlah budget harus diisi.'}), 400

    now_str = datetime.now().isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO category_budgets (category, amount, created_at)
            VALUES (?, ?, ?)
            ON CONFLICT(category) DO UPDATE SET amount = excluded.amount
        ''', (category, amount, now_str))
        conn.commit()

    return jsonify({'success': True, 'message': f'Budget kategori {category} berhasil disimpan!'})

@app.route('/api/budgets/category/<int:cb_id>', methods=['DELETE'])
def delete_category_budget(cb_id):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM category_budgets WHERE id = ?", (cb_id,))
        conn.commit()
    return jsonify({'success': True, 'message': 'Budget kategori berhasil dihapus.'})

# ==========================================
# 5. SAVINGS GOALS API (Target Tabungan)
# ==========================================
@app.route('/api/savings', methods=['GET'])
def get_savings():
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM savings_goals ORDER BY id ASC")
        goals = []
        for r in cursor.fetchall():
            item = dict(r)
            target = item['target_amount']
            curr = item['current_amount']
            pct = round((curr / target * 100), 1) if target > 0 else 0
            item['percent'] = min(pct, 100.0)
            item['actual_percent'] = pct
            goals.append(item)
    return jsonify({'success': True, 'goals': goals})

@app.route('/api/savings', methods=['POST'])
def add_savings():
    data = request.get_json() or {}
    title = data.get('title', '').strip()
    target_amount = parse_float(data.get('target_amount'))
    current_amount = parse_float(data.get('current_amount', 0))
    target_date = data.get('target_date', '').strip() or None
    notes = data.get('notes', '').strip()

    if not title or target_amount <= 0:
        return jsonify({'success': False, 'message': 'Nama target dan jumlah target harus diisi.'}), 400

    now_str = datetime.now().isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO savings_goals (title, target_amount, current_amount, target_date, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
        ''', (title, target_amount, current_amount, target_date, notes, now_str))
        conn.commit()
        new_id = cursor.lastrowid

    return jsonify({'success': True, 'id': new_id, 'message': 'Target tabungan berhasil ditambahkan!'})

@app.route('/api/savings/<int:goal_id>/adjust', methods=['POST'])
def adjust_savings(goal_id):
    """Tambah atau kurangi dana pada tabungan tertentu"""
    data = request.get_json() or {}
    action = data.get('action', 'add') # 'add' or 'withdraw'
    amount = parse_float(data.get('amount'))

    if amount <= 0:
        return jsonify({'success': False, 'message': 'Jumlah harus lebih besar dari 0.'}), 400

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM savings_goals WHERE id = ?", (goal_id,))
        goal = cursor.fetchone()
        if not goal:
            return jsonify({'success': False, 'message': 'Target tidak ditemukan.'}), 404

        current = goal['current_amount']
        new_amount = current + amount if action == 'add' else max(0.0, current - amount)

        cursor.execute("UPDATE savings_goals SET current_amount = ? WHERE id = ?", (new_amount, goal_id))
        conn.commit()

    return jsonify({'success': True, 'current_amount': new_amount, 'message': 'Tabungan berhasil diperbarui!'})

@app.route('/api/savings/<int:goal_id>', methods=['DELETE'])
def delete_savings(goal_id):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM savings_goals WHERE id = ?", (goal_id,))
        conn.commit()
    return jsonify({'success': True, 'message': 'Target tabungan berhasil dihapus.'})

# ==========================================
# 6. CALENDAR API (Kalender Keuangan)
# ==========================================
@app.route('/api/calendar', methods=['GET'])
def get_calendar():
    month = request.args.get('month', datetime.now().strftime('%Y-%m'))
    with get_db() as conn:
        cursor = conn.cursor()

        # 1. Transaksi pada bulan tersebut
        cursor.execute('''
            SELECT * FROM transactions 
            WHERE strftime('%Y-%m', date) = ?
            ORDER BY date ASC, id ASC
        ''', (month,))
        transactions = [dict(r) for r in cursor.fetchall()]

        # 2. Rencana kegiatan pada bulan tersebut
        cursor.execute('''
            SELECT * FROM planned_events 
            WHERE strftime('%Y-%m', date) = ?
            ORDER BY date ASC, id ASC
        ''', (month,))
        events = [dict(r) for r in cursor.fetchall()]

    # Kelompokkan berdasarkan tanggal (YYYY-MM-DD)
    calendar_days = {}

    for tx in transactions:
        d = tx['date']
        if d not in calendar_days:
            calendar_days[d] = {'income_total': 0.0, 'expense_total': 0.0, 'items': []}
        if tx['type'] == 'income':
            calendar_days[d]['income_total'] += tx['amount']
        else:
            calendar_days[d]['expense_total'] += tx['amount']
        calendar_days[d]['items'].append({
            'kind': 'transaction',
            'type': tx['type'],
            'title': tx['title'],
            'amount': tx['amount'],
            'category': tx['category'],
            'notes': tx['notes'],
            'receipt_filename': tx['receipt_filename'],
            'id': tx['id']
        })

    for ev in events:
        d = ev['date']
        if d not in calendar_days:
            calendar_days[d] = {'income_total': 0.0, 'expense_total': 0.0, 'items': []}
        calendar_days[d]['items'].append({
            'kind': 'planned_event',
            'type': 'planned',
            'title': ev['title'],
            'estimated_budget': ev['estimated_budget'],
            'category': ev['category'],
            'priority': ev['priority'],
            'notes': ev['notes'],
            'is_completed': ev['is_completed'],
            'id': ev['id']
        })

    return jsonify({
        'success': True,
        'month': month,
        'days': calendar_days
    })

# ==========================================
# 7. REPORTS API (Laporan Keuangan Bulanan)
# ==========================================
@app.route('/api/reports', methods=['GET'])
def get_reports():
    month = request.args.get('month', datetime.now().strftime('%Y-%m'))
    try:
        curr_dt = datetime.strptime(f"{month}-01", '%Y-%m-%d')
        # Previous month
        first_day_curr = curr_dt.replace(day=1)
        prev_month_dt = first_day_curr - timedelta(days=1)
        prev_month = prev_month_dt.strftime('%Y-%m')
    except:
        prev_month = None

    with get_db() as conn:
        cursor = conn.cursor()

        # Bulan Ini: Total Income & Expense
        cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'income' AND strftime('%Y-%m', date) = ?", (month,))
        month_income = cursor.fetchone()[0]

        cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'expense' AND strftime('%Y-%m', date) = ?", (month,))
        month_expense = cursor.fetchone()[0]

        net_savings = month_income - month_expense

        # Bulan Sebelumnya: Total Income & Expense
        prev_income = 0.0
        prev_expense = 0.0
        if prev_month:
            cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'income' AND strftime('%Y-%m', date) = ?", (prev_month,))
            prev_income = cursor.fetchone()[0]

            cursor.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type = 'expense' AND strftime('%Y-%m', date) = ?", (prev_month,))
            prev_expense = cursor.fetchone()[0]

        diff_expense = month_expense - prev_expense
        diff_income = month_income - prev_income

        # Pesan perbandingan pengeluaran
        if prev_month:
            if diff_expense > 0:
                expense_comparison_text = f"Pengeluaran meningkat {format_rupiah(diff_expense)} dibanding bulan sebelumnya."
                expense_trend_type = "increase"
            elif diff_expense < 0:
                expense_comparison_text = f"Pengeluaran lebih hemat {format_rupiah(abs(diff_expense))} dibanding bulan sebelumnya."
                expense_trend_type = "decrease"
            else:
                expense_comparison_text = "Pengeluaran sama persis dengan bulan sebelumnya."
                expense_trend_type = "same"
        else:
            expense_comparison_text = "Data bulan sebelumnya belum tersedia."
            expense_trend_type = "same"

        # Pengeluaran Terbesar (Single transaction)
        cursor.execute('''
            SELECT * FROM transactions 
            WHERE type = 'expense' AND strftime('%Y-%m', date) = ?
            ORDER BY amount DESC 
            LIMIT 1
        ''', (month,))
        top_single_expense = cursor.fetchone()
        top_single_expense = dict(top_single_expense) if top_single_expense else None

        # Pengeluaran Terbesar per Kategori
        cursor.execute('''
            SELECT category, SUM(amount) as total, COUNT(*) as count 
            FROM transactions 
            WHERE type = 'expense' AND strftime('%Y-%m', date) = ?
            GROUP BY category 
            ORDER BY total DESC
        ''', (month,))
        cat_rows = cursor.fetchall()

        category_breakdown = []
        for r in cat_rows:
            pct = round((r['total'] / month_expense * 100), 1) if month_expense > 0 else 0
            category_breakdown.append({
                'category': r['category'],
                'total': r['total'],
                'count': r['count'],
                'percent': pct
            })

        top_category_expense = category_breakdown[0] if category_breakdown else None

        # Breakdown pengeluaran per hari dalam sebulan
        cursor.execute('''
            SELECT date, 
                   SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as income,
                   SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as expense
            FROM transactions
            WHERE strftime('%Y-%m', date) = ?
            GROUP BY date
            ORDER BY date ASC
        ''', (month,))
        daily_breakdown = [dict(r) for r in cursor.fetchall()]

    return jsonify({
        'success': True,
        'month': month,
        'prev_month': prev_month,
        'month_income': month_income,
        'month_expense': month_expense,
        'net_savings': net_savings,
        'prev_income': prev_income,
        'prev_expense': prev_expense,
        'diff_expense': diff_expense,
        'diff_income': diff_income,
        'expense_comparison_text': expense_comparison_text,
        'expense_trend_type': expense_trend_type,
        'top_single_expense': top_single_expense,
        'top_category_expense': top_category_expense,
        'category_breakdown': category_breakdown,
        'daily_breakdown': daily_breakdown
    })

# ==========================================
# 8. CATEGORIES & SETTINGS API
# ==========================================
@app.route('/api/categories', methods=['GET'])
def get_categories():
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM categories ORDER BY type ASC, name ASC")
        rows = [dict(r) for r in cursor.fetchall()]
    return jsonify({'success': True, 'categories': rows})

@app.route('/api/categories', methods=['POST'])
def add_category():
    data = request.get_json() or {}
    name = data.get('name', '').strip()
    ctype = data.get('type', 'expense').strip()
    icon = data.get('icon', '🏷️').strip()

    if not name:
        return jsonify({'success': False, 'message': 'Nama kategori tidak boleh kosong.'}), 400

    with get_db() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute("INSERT INTO categories (type, name, icon) VALUES (?, ?, ?)", (ctype, name, icon))
            conn.commit()
        except sqlite3.IntegrityError:
            return jsonify({'success': False, 'message': 'Kategori dengan nama tersebut sudah ada.'}), 400

    return jsonify({'success': True, 'message': 'Kategori berhasil ditambahkan!'})

@app.route('/api/categories/<int:cat_id>', methods=['DELETE'])
def delete_category(cat_id):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM categories WHERE id = ?", (cat_id,))
        conn.commit()
    return jsonify({'success': True, 'message': 'Kategori berhasil dihapus.'})

@app.route('/api/settings', methods=['GET'])
def get_all_settings():
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT key, value FROM settings")
        settings_dict = {r['key']: r['value'] for r in cursor.fetchall()}
    return jsonify({'success': True, 'settings': settings_dict})

@app.route('/api/settings', methods=['POST'])
def update_settings():
    data = request.get_json() or {}
    with get_db() as conn:
        for k, v in data.items():
            set_setting(conn, k, v)
    return jsonify({'success': True, 'message': 'Pengaturan berhasil disimpan!'})

@app.route('/api/export', methods=['GET'])
def export_backup():
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM settings")
        settings = [dict(r) for r in cursor.fetchall()]
        cursor.execute("SELECT * FROM categories")
        categories = [dict(r) for r in cursor.fetchall()]
        cursor.execute("SELECT * FROM transactions")
        transactions = [dict(r) for r in cursor.fetchall()]
        cursor.execute("SELECT * FROM monthly_budgets")
        monthly_budgets = [dict(r) for r in cursor.fetchall()]
        cursor.execute("SELECT * FROM category_budgets")
        category_budgets = [dict(r) for r in cursor.fetchall()]
        cursor.execute("SELECT * FROM planned_events")
        planned_events = [dict(r) for r in cursor.fetchall()]
        cursor.execute("SELECT * FROM savings_goals")
        savings_goals = [dict(r) for r in cursor.fetchall()]

    data = {
        'version': '1.0',
        'export_date': datetime.now().isoformat(),
        'settings': settings,
        'categories': categories,
        'transactions': transactions,
        'monthly_budgets': monthly_budgets,
        'category_budgets': category_budgets,
        'planned_events': planned_events,
        'savings_goals': savings_goals
    }
    return jsonify(data)

@app.route('/api/import', methods=['POST'])
def import_backup():
    file = request.files.get('file')
    if not file:
        return jsonify({'success': False, 'message': 'File cadangan tidak ditemukan.'}), 400

    import json
    try:
        content = json.load(file)
    except Exception as e:
        return jsonify({'success': False, 'message': f'Gagal membaca file JSON: {str(e)}'}), 400

    with get_db() as conn:
        cursor = conn.cursor()
        # Reset and restore
        cursor.execute("DELETE FROM transactions")
        cursor.execute("DELETE FROM planned_events")
        cursor.execute("DELETE FROM monthly_budgets")
        cursor.execute("DELETE FROM category_budgets")
        cursor.execute("DELETE FROM savings_goals")

        for s in content.get('settings', []):
            cursor.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (s['key'], s['value']))

        for c in content.get('categories', []):
            cursor.execute("INSERT OR IGNORE INTO categories (id, type, name, icon) VALUES (?, ?, ?, ?)",
                           (c.get('id'), c['type'], c['name'], c.get('icon', '🏷️')))

        for t in content.get('transactions', []):
            cursor.execute('''
                INSERT INTO transactions (id, type, title, amount, date, category, notes, receipt_filename, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (t.get('id'), t['type'], t['title'], t['amount'], t['date'], t['category'], t.get('notes'), t.get('receipt_filename'), t.get('created_at', '')))

        for mb in content.get('monthly_budgets', []):
            cursor.execute('''
                INSERT INTO monthly_budgets (id, month, amount, created_at)
                VALUES (?, ?, ?, ?)
            ''', (mb.get('id'), mb['month'], mb['amount'], mb.get('created_at', '')))

        for cb in content.get('category_budgets', []):
            cursor.execute('''
                INSERT INTO category_budgets (id, category, amount, created_at)
                VALUES (?, ?, ?, ?)
            ''', (cb.get('id'), cb['category'], cb['amount'], cb.get('created_at', '')))

        for pe in content.get('planned_events', []):
            cursor.execute('''
                INSERT INTO planned_events (id, title, estimated_budget, date, category, priority, reminder_offset, is_recurring, recurrence_type, notes, is_completed, converted_transaction_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (pe.get('id'), pe['title'], pe['estimated_budget'], pe['date'], pe['category'], pe.get('priority', 'penting'), pe.get('reminder_offset', 1), pe.get('is_recurring', 0), pe.get('recurrence_type', 'none'), pe.get('notes'), pe.get('is_completed', 0), pe.get('converted_transaction_id'), pe.get('created_at', '')))

        for sg in content.get('savings_goals', []):
            cursor.execute('''
                INSERT INTO savings_goals (id, title, target_amount, current_amount, target_date, notes, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ''', (sg.get('id'), sg['title'], sg['target_amount'], sg.get('current_amount', 0), sg.get('target_date'), sg.get('notes'), sg.get('created_at', '')))

        conn.commit()

    return jsonify({'success': True, 'message': 'Data cadangan berhasil dipulihkan!'})

@app.route('/api/reset', methods=['POST'])
def reset_database():
    """Hapus data dan pasang ulang data demo default"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DROP TABLE IF EXISTS transactions")
        cursor.execute("DROP TABLE IF EXISTS planned_events")
        cursor.execute("DROP TABLE IF EXISTS monthly_budgets")
        cursor.execute("DROP TABLE IF EXISTS category_budgets")
        cursor.execute("DROP TABLE IF EXISTS savings_goals")
        cursor.execute("DROP TABLE IF EXISTS categories")
        cursor.execute("DROP TABLE IF EXISTS settings")
        conn.commit()
    init_db()
    return jsonify({'success': True, 'message': 'Database telah diatur ulang ke kondisi awal.'})

if __name__ == '__main__':
    init_db()
    print("MyMoney Planner server berjalan di http://localhost:5000")
    app.run(host='0.0.0.0', port=5000, debug=True)

