/**
 * MyMoney Planner - Core JavaScript Application
 * Kelola Keuanganmu, Rencanakan Masa Depanmu
 */

// Intercept 401 Unauthorized to auto-redirect to /login
const _originalFetch = window.fetch;
window.fetch = async (...args) => {
  const response = await _originalFetch(...args);
  if (response.status === 401) {
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
  }
  return response;
};

const App = {
  currentMonth: '',
  activeTab: 'dashboard',
  historyType: '',
  categories: [],
  dashboardData: null,

  MONTH_NAMES: [
    '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ],

  DAY_NAMES: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],

  init() {
    // Set default month to current year-month (e.g. 2026-11)
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    this.currentMonth = `${y}-${m}`;

    // Initialize UI header date
    this.updateHeaderDate();

    // Bind month picker
    const monthPicker = document.getElementById('globalMonthPicker');
    if (monthPicker) {
      monthPicker.value = this.currentMonth;
      monthPicker.addEventListener('change', (e) => {
        this.currentMonth = e.target.value;
        this.refreshCurrentView();
      });
    }

    // Bind navigation tabs
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(item => {
      item.addEventListener('click', () => {
        const tab = item.getAttribute('data-tab');
        if (tab) this.switchTab(tab);
      });
    });

    // Mobile menu toggle
    const mobileBtn = document.getElementById('mobileMenuBtn');
    const sidebar = document.getElementById('sidebar');
    if (mobileBtn && sidebar) {
      mobileBtn.addEventListener('click', () => {
        sidebar.classList.toggle('mobile-open');
      });
    }

    // Quick action buttons
    document.getElementById('btnQuickIncome')?.addEventListener('click', () => this.openAddTransactionModal('income'));
    document.getElementById('btnQuickExpense')?.addEventListener('click', () => this.openAddTransactionModal('expense'));
    document.getElementById('btnQuickPlanned')?.addEventListener('click', () => this.openAddPlannedModal());
    document.getElementById('btnToggleNotification')?.addEventListener('click', () => this.requestNotificationPermission());

    // Receipt input preview listener
    const receiptInput = document.getElementById('txReceipt');
    if (receiptInput) {
      receiptInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        const previewBox = document.getElementById('txReceiptPreview');
        const previewImg = document.getElementById('txReceiptImg');
        if (file && file.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            previewImg.src = evt.target.result;
            previewBox.style.display = 'block';
          };
          reader.readAsDataURL(file);
        } else {
          previewBox.style.display = 'none';
        }
      });
    }

    // Transaction type radio listener in modal
    document.querySelectorAll('input[name="txType"]').forEach(radio => {
      radio.addEventListener('change', (e) => {
        this.populateCategorySelect('txCategory', e.target.value);
      });
    });

    // Filter listeners
    document.getElementById('searchIncomeInput')?.addEventListener('input', () => this.loadTransactions('income'));
    document.getElementById('filterIncomeCat')?.addEventListener('change', () => this.loadTransactions('income'));
    document.getElementById('searchExpenseInput')?.addEventListener('input', () => this.loadTransactions('expense'));
    document.getElementById('filterExpenseCat')?.addEventListener('change', () => this.loadTransactions('expense'));
    document.getElementById('searchHistoryInput')?.addEventListener('input', () => this.loadHistoryTransactions());
    document.getElementById('filterHistoryCat')?.addEventListener('change', () => this.loadHistoryTransactions());
    document.getElementById('filterPlannedStatus')?.addEventListener('change', () => this.loadPlannedEvents());

    // Press Escape to close any open modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.active').forEach(m => m.classList.remove('active'));
      }
    });

    // Calendar buttons
    document.getElementById('calendarPrevBtn')?.addEventListener('click', () => this.navigateCalendarMonth(-1));
    document.getElementById('calendarNextBtn')?.addEventListener('click', () => this.navigateCalendarMonth(1));
    document.getElementById('calendarTodayBtn')?.addEventListener('click', () => {
      const n = new Date();
      this.currentMonth = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
      if (monthPicker) monthPicker.value = this.currentMonth;
      this.loadCalendar();
    });

    // Load user profile & initial categories & dashboard
    this.loadCurrentUser();
    this.loadCategories().then(() => {
      this.loadDashboard();
    });
  },

  updateHeaderDate() {
    const now = new Date();
    const dayName = this.DAY_NAMES[now.getDay()];
    const dateNum = now.getDate();
    const monthName = this.MONTH_NAMES[now.getMonth() + 1];
    const year = now.getFullYear();
    const el = document.getElementById('todayDateLabel');
    if (el) {
      el.textContent = `${dayName}, ${dateNum} ${monthName} ${year}`;
    }
  },

  formatRupiah(amount) {
    if (amount === undefined || amount === null) return 'Rp0';
    const num = Math.round(Number(amount));
    const isNegative = num < 0;
    const formatted = Math.abs(num).toLocaleString('id-ID');
    return isNegative ? `-Rp${formatted}` : `Rp${formatted}`;
  },

  formatDateIndo(dateStr) {
    if (!dateStr) return '-';
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const day = parseInt(parts[2], 10);
        const month = this.MONTH_NAMES[parseInt(parts[1], 10)];
        const year = parts[0];
        return `${day} ${month} ${year}`;
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  },

  formatMonthIndo(yearMonth) {
    if (!yearMonth) return '';
    try {
      const parts = yearMonth.split('-');
      const month = this.MONTH_NAMES[parseInt(parts[1], 10)];
      return `${month} ${parts[0]}`;
    } catch {
      return yearMonth;
    }
  },

  showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const icon = type === 'success' ? '✓' : (type === 'danger' ? '✕' : 'ℹ');
    toast.innerHTML = `<span style="font-weight: bold; font-size: 15px;">${icon}</span> <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  },

  // ==========================================
  // NAVIGATION & TAB SWITCHING
  // ==========================================
  switchTab(tabName) {
    this.activeTab = tabName;

    // Update nav classes
    document.querySelectorAll('.nav-item').forEach(el => {
      el.classList.toggle('active', el.getAttribute('data-tab') === tabName);
    });
    document.querySelectorAll('.mobile-nav-item').forEach(el => {
      el.classList.toggle('active', el.getAttribute('data-tab') === tabName);
    });

    // Update panel active
    document.querySelectorAll('.tab-panel').forEach(panel => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });

    // Close mobile sidebar if open
    document.getElementById('sidebar')?.classList.remove('mobile-open');

    // Update Title
    const titles = {
      dashboard: 'Dashboard Utama',
      income: 'Catatan Pemasukan',
      expense: 'Catatan Pengeluaran',
      history: 'Riwayat Transaksi',
      calendar: 'Kalender Keuangan',
      reminders: 'Pengingat & Rencana Kegiatan',
      budgets: 'Batas & Budget Pengeluaran',
      savings: 'Target Tabungan',
      reports: 'Laporan Keuangan Bulanan',
      settings: 'Pengaturan'
    };
    const titleEl = document.getElementById('currentTabTitle');
    if (titleEl) titleEl.textContent = titles[tabName] || 'MyMoney Planner';

    // Trigger tab loader
    this.refreshCurrentView();
  },

  refreshCurrentView() {
    switch (this.activeTab) {
      case 'dashboard':
        this.loadDashboard();
        break;
      case 'income':
        this.loadTransactions('income');
        break;
      case 'expense':
        this.loadTransactions('expense');
        break;
      case 'history':
        this.loadHistoryTransactions();
        break;
      case 'calendar':
        this.loadCalendar();
        break;
      case 'reminders':
        this.loadReminders();
        break;
      case 'budgets':
        this.loadBudgets();
        break;
      case 'savings':
        this.loadSavings();
        break;
      case 'reports':
        this.loadReports();
        break;
      case 'settings':
        this.loadSettings();
        break;
    }
  },

  // ==========================================
  // 1. DASHBOARD & ALERTS
  // ==========================================
  async loadDashboard() {
    try {
      const res = await fetch(`/api/dashboard?month=${this.currentMonth}`);
      const data = await res.json();
      if (!data.success) return;

      this.dashboardData = data;

      // Update 5 Metric Cards
      document.getElementById('cardCurrentBalance').textContent = this.formatRupiah(data.current_balance);
      document.getElementById('cardMonthIncome').textContent = this.formatRupiah(data.month_income);
      document.getElementById('cardMonthExpense').textContent = this.formatRupiah(data.month_expense);
      document.getElementById('cardRemainingBudget').textContent = this.formatRupiah(data.remaining_budget);
      document.getElementById('cardSafeToSpend').textContent = this.formatRupiah(data.safe_to_spend);

      // Subtitles
      const monthIndo = this.formatMonthIndo(data.month);
      document.getElementById('cardIncomeSubtitle').textContent = monthIndo;
      document.getElementById('cardExpenseSubtitle').textContent = monthIndo;
      document.getElementById('cardPlannedUpcomingHint').textContent = `Setelah rencana: ${this.formatRupiah(data.total_planned_upcoming)}`;

      // Budget Progress Bar in Card
      const pBar = document.getElementById('dashboardBudgetProgressBar');
      const bDetail = document.getElementById('cardBudgetDetail');
      if (pBar) {
        const pct = Math.min(data.budget_percent, 100);
        pBar.style.width = `${pct}%`;
        pBar.className = 'progress-bar';

        if (data.budget_status === 'aman') pBar.classList.add('bar-green');
        else if (data.budget_status === 'waspada') pBar.classList.add('bar-yellow');
        else if (data.budget_status === 'peringatan') pBar.classList.add('bar-orange');
        else pBar.classList.add('bar-red');

        bDetail.innerHTML = `<span><strong>${data.budget_percent}%</strong> dari batas ${this.formatRupiah(data.monthly_budget)} (${data.budget_status_label})</span>`;
      }

      // Render Dynamic Warning Banners
      this.renderAlertBanners(data);

      // Reminder Badge in Sidebar
      const badge = document.getElementById('reminderBadge');
      if (badge) {
        const count = (data.active_reminders || []).length;
        if (count > 0) {
          badge.textContent = count;
          badge.style.display = 'inline-block';
        } else {
          badge.style.display = 'none';
        }
      }

      // Charts
      document.getElementById('catChartMonthBadge').textContent = monthIndo;
      FinanceCharts.renderCashflow('cashflowTrendChart', data.trend || []);
      FinanceCharts.renderCategoryDonut('categoryDonutChart', data.category_expenses || []);

      // Recent Transactions Table
      this.renderRecentTransactions(data.recent_transactions || []);

      // Upcoming Planned Events
      this.renderUpcomingEvents(data.upcoming_events || []);

      // Check browser notifications
      this.checkAndSendBrowserNotifications(data.active_reminders || []);

    } catch (err) {
      console.error('Error loading dashboard:', err);
    }
  },

  renderAlertBanners(data) {
    const stack = document.getElementById('alertStack');
    if (!stack) return;
    stack.innerHTML = '';

    // 1. Batas Pengeluaran Alerts
    if (data.budget_percent >= 100) {
      stack.innerHTML += `
        <div class="alert-banner alert-danger">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">🚨</span>
            <div class="alert-banner-text">
              <strong>Batas Pengeluaran Telah Terlampaui!</strong>
              <span class="alert-banner-details">
                Kamu sudah menggunakan ${data.budget_percent}% dari batas bulanan. 
                Batas: ${this.formatRupiah(data.monthly_budget)} | Terpakai: ${this.formatRupiah(data.month_expense)} | Melebihi: ${this.formatRupiah(data.month_expense - data.monthly_budget)}
              </span>
            </div>
          </div>
          <button class="btn btn-sm btn-secondary" onclick="App.openSetMonthlyBudgetModal()">Ubah Batas</button>
        </div>
      `;
    } else if (data.budget_percent >= 85) {
      stack.innerHTML += `
        <div class="alert-banner alert-orange">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">⚠️</span>
            <div class="alert-banner-text">
              <strong>Kamu sudah menggunakan ${data.budget_percent}% dari batas pengeluaran bulan ini.</strong>
              <span class="alert-banner-details">
                Batas: ${this.formatRupiah(data.monthly_budget)} | Sudah digunakan: ${this.formatRupiah(data.month_expense)} | Sisa: ${this.formatRupiah(data.remaining_budget)}
              </span>
            </div>
          </div>
        </div>
      `;
    } else if (data.budget_percent >= 70) {
      stack.innerHTML += `
        <div class="alert-banner alert-warning">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">⚠️</span>
            <div class="alert-banner-text">
              <strong>Mulai Berhati-hati: Pengeluaran mencapai ${data.budget_percent}% dari batas.</strong>
              <span class="alert-banner-details">
                Sudah digunakan: ${this.formatRupiah(data.month_expense)} dari ${this.formatRupiah(data.monthly_budget)}. Sisa batas: ${this.formatRupiah(data.remaining_budget)}.
              </span>
            </div>
          </div>
        </div>
      `;
    }

    // 2. Saldo Minimum Alert
    if (data.is_below_min_balance) {
      stack.innerHTML += `
        <div class="alert-banner alert-danger">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">⚠️</span>
            <div class="alert-banner-text">
              <strong>Saldo kamu mulai menipis dan mendekati atau di bawah batas minimum!</strong>
              <span class="alert-banner-details">
                Saldo saat ini: ${this.formatRupiah(data.current_balance)} | Batas minimum yang ditentukan: ${this.formatRupiah(data.min_balance)}
              </span>
            </div>
          </div>
          <button class="btn btn-sm btn-secondary" onclick="App.switchTab('settings')">Atur Batas Minimum</button>
        </div>
      `;
    }

    // 3. Active Reminders Banner (Show top reminder if any)
    if (data.active_reminders && data.active_reminders.length > 0) {
      const topRem = data.active_reminders[0];
      stack.innerHTML += `
        <div class="alert-banner alert-info">
          <div class="alert-banner-content">
            <span class="alert-banner-icon">🔔</span>
            <div class="alert-banner-text">
              <strong>Pengingat Mendatang: ${topRem.urgency_text} - ${topRem.title}</strong>
              <span class="alert-banner-details">
                Tanggal: ${this.formatDateIndo(topRem.date)} | Estimasi Biaya: ${this.formatRupiah(topRem.estimated_budget)}
              </span>
            </div>
          </div>
          <button class="btn btn-sm btn-primary" onclick="App.openConvertModal(${topRem.id})">Catat Pengeluaran</button>
        </div>
      `;
    }
  },

  renderRecentTransactions(list) {
    const tbody = document.getElementById('dashboardRecentTxBody');
    if (!tbody) return;

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: var(--text-muted); padding: 20px;">Belum ada transaksi</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(tx => {
      const isIncome = tx.type === 'income';
      const badgeCls = isIncome ? 'badge-income' : 'badge-expense';
      const typeLabel = isIncome ? 'Pemasukan' : 'Pengeluaran';
      const amountCls = isIncome ? 'amount-income' : 'amount-expense';
      const prefix = isIncome ? '+' : '-';

      return `
        <tr>
          <td>${this.formatDateIndo(tx.date)}</td>
          <td><strong>${this.escapeHtml(tx.title)}</strong></td>
          <td><span class="badge badge-category">${this.escapeHtml(tx.category)}</span></td>
          <td class="${amountCls}">${prefix}${this.formatRupiah(tx.amount)}</td>
          <td><span class="badge ${badgeCls}">${typeLabel}</span></td>
        </tr>
      `;
    }).join('');
  },

  renderUpcomingEvents(events) {
    const container = document.getElementById('dashboardUpcomingEventsList');
    if (!container) return;

    if (events.length === 0) {
      container.innerHTML = `<p style="text-align: center; color: var(--text-muted); padding: 20px 0;">Tidak ada kegiatan mendatang yang direncanakan.</p>`;
      return;
    }

    container.innerHTML = events.map(ev => {
      const parts = ev.date.split('-');
      const dayNum = parts[2];
      const monthAbbr = this.MONTH_NAMES[parseInt(parts[1], 10)].slice(0, 3);
      const priorityBadge = ev.priority === 'wajib' 
        ? '<span class="badge badge-priority-wajib">Wajib</span>' 
        : (ev.priority === 'penting' ? '<span class="badge badge-priority-penting">Penting</span>' : '<span class="badge badge-priority-opsional">Opsional</span>');

      return `
        <div class="event-card">
          <div class="event-info">
            <div class="event-date-badge">
              <span class="day-num">${dayNum}</span>
              <span class="month-name">${monthAbbr}</span>
            </div>
            <div class="event-details">
              <h4>${this.escapeHtml(ev.title)} ${priorityBadge}</h4>
              <p>${this.escapeHtml(ev.category)} ${ev.is_recurring ? '• 🔄 Berulang' : ''}</p>
            </div>
          </div>
          <div class="event-right">
            <div class="event-budget">
              ${this.formatRupiah(ev.estimated_budget)}
              <small>Estimasi Budget</small>
            </div>
            <button class="btn btn-sm btn-primary" onclick="App.openConvertModal(${ev.id})" title="Catat sebagai pengeluaran riil">
              ✓ Realisasikan
            </button>
          </div>
        </div>
      `;
    }).join('');
  },

  // ==========================================
  // 2. TRANSACTIONS TAB (INCOME & EXPENSE)
  // ==========================================
  async loadTransactions(type) {
    const searchVal = document.getElementById(type === 'income' ? 'searchIncomeInput' : 'searchExpenseInput')?.value || '';
    const catVal = document.getElementById(type === 'income' ? 'filterIncomeCat' : 'filterExpenseCat')?.value || '';

    try {
      const url = `/api/transactions?type=${type}&month=${this.currentMonth}&search=${encodeURIComponent(searchVal)}&category=${encodeURIComponent(catVal)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!data.success) return;

      const transactions = data.transactions || [];

      // Calculate sum for tab
      const total = transactions.reduce((acc, t) => acc + t.amount, 0);
      if (type === 'income') {
        const el = document.getElementById('incomeTabTotal');
        if (el) el.textContent = this.formatRupiah(total);
        this.renderIncomeTable(transactions);
      } else {
        const el = document.getElementById('expenseTabTotal');
        if (el) el.textContent = this.formatRupiah(total);
        this.renderExpenseTable(transactions);
      }
    } catch (err) {
      console.error(`Error loading ${type} transactions:`, err);
    }
  },

  renderIncomeTable(transactions) {
    const tbody = document.getElementById('incomeTableBody');
    if (!tbody) return;

    if (transactions.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color: var(--text-muted); padding: 24px;">Tidak ada catatan pemasukan</td></tr>`;
      return;
    }

    tbody.innerHTML = transactions.map(tx => `
      <tr>
        <td>${this.formatDateIndo(tx.date)}</td>
        <td><strong>${this.escapeHtml(tx.title)}</strong></td>
        <td><span class="badge badge-category">${this.escapeHtml(tx.category)}</span></td>
        <td class="amount-income">+${this.formatRupiah(tx.amount)}</td>
        <td style="color: var(--text-muted); font-size: 12.5px;">${this.escapeHtml(tx.notes || '-')}</td>
        <td style="text-align: right;">
          <div class="action-btn-group" style="justify-content: flex-end;">
            <button class="btn-table-action" onclick="App.openEditTransactionModal(${tx.id})" title="Edit">✏️</button>
            <button class="btn-table-action btn-table-delete" onclick="App.handleDeleteTransaction(${tx.id})" title="Hapus">🗑️</button>
          </div>
        </td>
      </tr>
    `).join('');
  },

  renderExpenseTable(transactions) {
    const tbody = document.getElementById('expenseTableBody');
    if (!tbody) return;

    if (transactions.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--text-muted); padding: 24px;">Tidak ada catatan pengeluaran</td></tr>`;
      return;
    }

    tbody.innerHTML = transactions.map(tx => {
      const receiptBtn = tx.receipt_filename
        ? `<button class="btn-table-action" onclick="App.viewReceipt('${tx.receipt_filename}')" title="Lihat Struk">🧾 Lihat</button>`
        : `<span style="color: var(--text-light); font-size: 11px;">-</span>`;

      return `
        <tr>
          <td>${this.formatDateIndo(tx.date)}</td>
          <td><strong>${this.escapeHtml(tx.title)}</strong></td>
          <td><span class="badge badge-category">${this.escapeHtml(tx.category)}</span></td>
          <td class="amount-expense">-${this.formatRupiah(tx.amount)}</td>
          <td>${receiptBtn}</td>
          <td style="color: var(--text-muted); font-size: 12.5px;">${this.escapeHtml(tx.notes || '-')}</td>
          <td style="text-align: right;">
            <div class="action-btn-group" style="justify-content: flex-end;">
              <button class="btn-table-action" onclick="App.openEditTransactionModal(${tx.id})" title="Edit">✏️</button>
              <button class="btn-table-action btn-table-delete" onclick="App.handleDeleteTransaction(${tx.id})" title="Hapus">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },

  // ==========================================
  // RIWAYAT TRANSAKSI (ALL TRANSACTIONS)
  // ==========================================
  setHistoryTypeFilter(type) {
    this.historyType = type;
    document.querySelectorAll('#historyTypeFilterGroup button').forEach(btn => {
      const bType = btn.getAttribute('data-type') || '';
      btn.className = bType === type ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
    });
    this.loadHistoryTransactions();
  },

  async loadHistoryTransactions() {
    const searchVal = document.getElementById('searchHistoryInput')?.value || '';
    const catVal = document.getElementById('filterHistoryCat')?.value || '';

    try {
      const url = `/api/transactions?type=${this.historyType}&month=${this.currentMonth}&search=${encodeURIComponent(searchVal)}&category=${encodeURIComponent(catVal)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!data.success) return;

      const transactions = data.transactions || [];
      const tbody = document.getElementById('historyTableBody');
      if (!tbody) return;

      if (transactions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--text-muted); padding: 24px;">Tidak ada riwayat transaksi yang cocok dengan filter</td></tr>`;
        return;
      }

      tbody.innerHTML = transactions.map(tx => {
        const isIncome = tx.type === 'income';
        const badgeCls = isIncome ? 'badge-income' : 'badge-expense';
        const typeLabel = isIncome ? 'Pemasukan' : 'Pengeluaran';
        const amountCls = isIncome ? 'amount-income' : 'amount-expense';
        const prefix = isIncome ? '+' : '-';
        const receiptBtn = tx.receipt_filename
          ? `<button class="btn-table-action" onclick="App.viewReceipt('${tx.receipt_filename}')" title="Lihat Struk">🧾 Struk</button>`
          : `<span style="color: var(--text-light); font-size: 11px;">-</span>`;

        return `
          <tr>
            <td>${this.formatDateIndo(tx.date)}</td>
            <td><strong>${this.escapeHtml(tx.title)}</strong></td>
            <td><span class="badge badge-category">${this.escapeHtml(tx.category)}</span></td>
            <td class="${amountCls}">${prefix}${this.formatRupiah(tx.amount)}</td>
            <td><span class="badge ${badgeCls}">${typeLabel}</span></td>
            <td>${receiptBtn}</td>
            <td style="text-align: right;">
              <div class="action-btn-group" style="justify-content: flex-end;">
                <button class="btn-table-action" onclick="App.openEditTransactionModal(${tx.id})" title="Edit">✏️</button>
                <button class="btn-table-action btn-table-delete" onclick="App.handleDeleteTransaction(${tx.id})" title="Hapus">🗑️</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

    } catch (err) {
      console.error('Error loading history transactions:', err);
    }
  },

  exportTransactionsCSV() {
    const searchVal = document.getElementById('searchHistoryInput')?.value || '';
    const catVal = document.getElementById('filterHistoryCat')?.value || '';
    const url = `/api/transactions/export-csv?type=${this.historyType}&month=${this.currentMonth}&search=${encodeURIComponent(searchVal)}&category=${encodeURIComponent(catVal)}`;
    window.location.href = url;
  },

  viewReceipt(filename) {
    const modal = document.getElementById('modalReceiptViewer');
    const img = document.getElementById('receiptViewerImg');
    const pdfBox = document.getElementById('receiptViewerPdf');
    const pdfLink = document.getElementById('receiptPdfLink');

    const url = `/uploads/${filename}`;
    if (filename.toLowerCase().endsWith('.pdf')) {
      img.style.display = 'none';
      pdfBox.style.display = 'block';
      pdfLink.href = url;
    } else {
      img.style.display = 'block';
      img.src = url;
      pdfBox.style.display = 'none';
    }

    this.openModal('modalReceiptViewer');
  },

  // ==========================================
  // 3. CALENDAR TAB
  // ==========================================
  async loadCalendar() {
    const parts = this.currentMonth.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);

    const titleEl = document.getElementById('calendarMonthTitle');
    if (titleEl) {
      titleEl.textContent = `${this.MONTH_NAMES[month]} ${year}`;
    }

    try {
      const res = await fetch(`/api/calendar?month=${this.currentMonth}`);
      const data = await res.json();
      if (!data.success) return;

      this.renderCalendarGrid(year, month, data.days || {});
    } catch (err) {
      console.error('Error loading calendar:', err);
    }
  },

  navigateCalendarMonth(direction) {
    const parts = this.currentMonth.split('-');
    let y = parseInt(parts[0], 10);
    let m = parseInt(parts[1], 10) + direction;

    if (m > 12) { m = 1; y += 1; }
    if (m < 1) { m = 12; y -= 1; }

    this.currentMonth = `${y}-${String(m).padStart(2, '0')}`;
    const picker = document.getElementById('globalMonthPicker');
    if (picker) picker.value = this.currentMonth;

    this.loadCalendar();
  },

  renderCalendarGrid(year, month, daysData) {
    const grid = document.getElementById('calendarGridBody');
    if (!grid) return;
    grid.innerHTML = '';

    // First day of month (0 is Sun, 1 is Mon, etc. Adjust so Mon is 0)
    const firstDay = new Date(year, month - 1, 1).getDay();
    const startOffset = (firstDay + 6) % 7; // Monday = 0, Sunday = 6

    const daysInMonth = new Date(year, month, 0).getDate();
    const daysInPrevMonth = new Date(year, month - 1, 0).getDate();

    const todayStr = new Date().toISOString().split('T')[0];

    // Total cells: standard 35 or 42
    const totalCells = (startOffset + daysInMonth) > 35 ? 42 : 35;

    for (let i = 0; i < totalCells; i++) {
      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell';

      let cellDateStr = '';
      let dayNumber = 0;
      let isCurrentMonth = true;

      if (i < startOffset) {
        // Prev month
        dayNumber = daysInPrevMonth - startOffset + i + 1;
        isCurrentMonth = false;
        cell.classList.add('other-month');
      } else if (i >= startOffset + daysInMonth) {
        // Next month
        dayNumber = i - (startOffset + daysInMonth) + 1;
        isCurrentMonth = false;
        cell.classList.add('other-month');
      } else {
        // Current month
        dayNumber = i - startOffset + 1;
        cellDateStr = `${year}-${String(month).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
        if (cellDateStr === todayStr) cell.classList.add('today');
      }

      let eventsHtml = '';
      if (isCurrentMonth && daysData[cellDateStr]) {
        const dayInfo = daysData[cellDateStr];
        if (dayInfo.income_total > 0) {
          eventsHtml += `<div class="calendar-pill pill-income">+${this.formatRupiah(dayInfo.income_total)}</div>`;
        }
        if (dayInfo.expense_total > 0) {
          eventsHtml += `<div class="calendar-pill pill-expense">-${this.formatRupiah(dayInfo.expense_total)}</div>`;
        }
        const plannedItems = dayInfo.items.filter(it => it.kind === 'planned_event');
        if (plannedItems.length > 0) {
          eventsHtml += `<div class="calendar-pill pill-event">📅 ${plannedItems.length} Rencana</div>`;
        }
      }

      cell.innerHTML = `
        <div class="cell-top">
          <span class="day-number">${dayNumber}</span>
        </div>
        <div class="cell-events">${eventsHtml}</div>
      `;

      if (isCurrentMonth) {
        cell.addEventListener('click', () => {
          this.openCalendarDayModal(cellDateStr, daysData[cellDateStr] || { items: [] });
        });
      }

      grid.appendChild(cell);
    }
  },

  openCalendarDayModal(dateStr, dayData) {
    const modal = document.getElementById('modalCalendarDay');
    const title = document.getElementById('modalCalendarDayTitle');
    const content = document.getElementById('modalCalendarDayContent');
    const btnAddPlanned = document.getElementById('btnDayAddPlanned');

    title.textContent = `Aktivitas: ${this.formatDateIndo(dateStr)}`;

    if (btnAddPlanned) {
      btnAddPlanned.onclick = () => {
        this.closeModal('modalCalendarDay');
        this.openAddPlannedModal(dateStr);
      };
    }

    if (!dayData.items || dayData.items.length === 0) {
      content.innerHTML = `<p style="color: var(--text-muted); text-align: center; padding: 24px 0;">Tidak ada aktivitas keuangan pada tanggal ini.</p>`;
    } else {
      content.innerHTML = dayData.items.map(it => {
        if (it.kind === 'transaction') {
          const isIncome = it.type === 'income';
          const badgeClass = isIncome ? 'badge-income' : 'badge-expense';
          const amtClass = isIncome ? 'amount-income' : 'amount-expense';
          const sign = isIncome ? '+' : '-';
          return `
            <div class="event-card" style="margin-bottom: 8px;">
              <div class="event-details">
                <h4>${this.escapeHtml(it.title)} <span class="badge ${badgeClass}">${isIncome ? 'Pemasukan' : 'Pengeluaran'}</span></h4>
                <p>${this.escapeHtml(it.category)} ${it.notes ? '• ' + this.escapeHtml(it.notes) : ''}</p>
              </div>
              <div class="${amtClass}" style="font-weight: 700; font-size: 14px;">
                ${sign}${this.formatRupiah(it.amount)}
              </div>
            </div>
          `;
        } else {
          return `
            <div class="event-card" style="margin-bottom: 8px; border-left: 4px solid var(--primary);">
              <div class="event-details">
                <h4>${this.escapeHtml(it.title)} <span class="badge badge-priority-${it.priority}">${it.priority.toUpperCase()}</span></h4>
                <p>Rencana Kebutuhan: ${this.escapeHtml(it.category)}</p>
              </div>
              <div style="text-align: right;">
                <div style="font-weight: 700; font-size: 14px;">${this.formatRupiah(it.estimated_budget)}</div>
                <button class="btn btn-sm btn-primary" style="margin-top: 4px;" onclick="App.closeModal('modalCalendarDay'); App.openConvertModal(${it.id})">Realisasikan</button>
              </div>
            </div>
          `;
        }
      }).join('');
    }

    this.openModal('modalCalendarDay');
  },

  // ==========================================
  // 4. REMINDERS & PLANNED EVENTS TAB
  // ==========================================
  async loadReminders() {
    this.loadPlannedEvents();
  },

  async loadPlannedEvents() {
    const statusVal = document.getElementById('filterPlannedStatus')?.value || 'pending';
    try {
      const res = await fetch(`/api/planned-events?status=${statusVal}&month=${this.currentMonth}`);
      const data = await res.json();
      if (!data.success) return;

      const events = data.events || [];
      const listContainer = document.getElementById('allPlannedEventsList');

      if (!listContainer) return;

      if (events.length === 0) {
        listContainer.innerHTML = `<p style="text-align: center; color: var(--text-muted); padding: 20px 0;">Tidak ada rencana kegiatan dengan filter ini.</p>`;
      } else {
        listContainer.innerHTML = events.map(ev => {
          const priorityBadge = `<span class="badge badge-priority-${ev.priority}">${ev.priority.toUpperCase()}</span>`;
          const completedBadge = ev.is_completed ? `<span class="badge badge-income">Selesai / Terealisasi</span>` : '';
          const recurringBadge = ev.is_recurring ? `<span class="badge badge-category">🔄 Berulang Bulanan</span>` : '';

          return `
            <div class="event-card">
              <div class="event-info">
                <div class="event-date-badge">
                  <span class="day-num">${ev.date.split('-')[2]}</span>
                  <span class="month-name">${this.MONTH_NAMES[parseInt(ev.date.split('-')[1], 10)].slice(0, 3)}</span>
                </div>
                <div class="event-details">
                  <h4>${this.escapeHtml(ev.title)} ${priorityBadge} ${completedBadge} ${recurringBadge}</h4>
                  <p>
                    ${this.escapeHtml(ev.category)} • 
                    Pengingat: ${ev.reminder_offset === 0 ? 'Hari H' : `H-${ev.reminder_offset}`}
                    ${ev.notes ? ` • ${this.escapeHtml(ev.notes)}` : ''}
                  </p>
                </div>
              </div>
              <div class="event-right">
                <div class="event-budget">
                  ${this.formatRupiah(ev.estimated_budget)}
                  <small>Estimasi Budget</small>
                </div>
                <div class="action-btn-group">
                  ${!ev.is_completed ? `<button class="btn btn-sm btn-primary" onclick="App.openConvertModal(${ev.id})" title="Catat Pengeluaran Riil">✓ Realisasikan</button>` : ''}
                  <button class="btn-table-action" onclick="App.openEditPlannedModal(${ev.id})" title="Edit">✏️</button>
                  <button class="btn-table-action btn-table-delete" onclick="App.handleDeletePlanned(${ev.id})" title="Hapus">🗑️</button>
                </div>
              </div>
            </div>
          `;
        }).join('');
      }

      // Also render active urgent reminders
      this.renderActiveRemindersList();

    } catch (err) {
      console.error('Error loading planned events:', err);
    }
  },

  renderActiveRemindersList() {
    const container = document.getElementById('activeRemindersContainer');
    if (!container || !this.dashboardData) return;

    const list = this.dashboardData.active_reminders || [];
    if (list.length === 0) {
      container.innerHTML = `<p style="color: var(--text-muted); font-size: 13px;">Tidak ada pengingat mendesak saat ini. Semua rencana dalam kendali!</p>`;
      return;
    }

    container.innerHTML = list.map(rem => `
      <div class="event-card" style="border-left: 4px solid var(--color-${rem.status_color});">
        <div class="event-info">
          <div class="event-date-badge" style="background-color: var(--color-${rem.status_color}-bg); color: var(--color-${rem.status_color});">
            <span class="day-num">${rem.date.split('-')[2]}</span>
            <span class="month-name">${rem.urgency_text}</span>
          </div>
          <div class="event-details">
            <h4>🔔 ${this.escapeHtml(rem.title)} <span class="badge badge-priority-${rem.priority}">${rem.priority.toUpperCase()}</span></h4>
            <p>Jatuh Tempo: <strong>${this.formatDateIndo(rem.date)}</strong> (${rem.urgency_text}) • ${this.escapeHtml(rem.category)}</p>
          </div>
        </div>
        <div class="event-right">
          <div class="event-budget">
            ${this.formatRupiah(rem.estimated_budget)}
            <small>Estimasi Biaya</small>
          </div>
          <button class="btn btn-sm btn-danger" onclick="App.openConvertModal(${rem.id})">
            Catat Pengeluaran
          </button>
        </div>
      </div>
    `).join('');
  },

  // ==========================================
  // 5. BUDGETS TAB
  // ==========================================
  async loadBudgets() {
    try {
      const res = await fetch(`/api/budgets?month=${this.currentMonth}`);
      const data = await res.json();
      if (!data.success) return;

      const monthIndo = this.formatMonthIndo(data.month);
      document.getElementById('budgetMonthLabel').textContent = `Periode: ${monthIndo}`;
      document.getElementById('budgetUsageFraction').textContent = `${this.formatRupiah(data.total_expense)} / ${this.formatRupiah(data.monthly_budget)}`;
      document.getElementById('budgetTabRemaining').textContent = this.formatRupiah(data.remaining_budget);

      const pBar = document.getElementById('budgetTabProgressBar');
      const statusPill = document.getElementById('budgetTabStatusPill');

      const pct = Math.min(data.percent_used, 100);
      pBar.style.width = `${pct}%`;
      pBar.className = 'progress-bar';

      if (data.percent_used < 70) {
        pBar.classList.add('bar-green');
        statusPill.className = 'badge badge-income';
        statusPill.textContent = `Aman (${data.percent_used}%)`;
      } else if (data.percent_used < 85) {
        pBar.classList.add('bar-yellow');
        statusPill.className = 'badge badge-warning';
        statusPill.textContent = `Mulai Berhati-hati (${data.percent_used}%)`;
      } else if (data.percent_used < 100) {
        pBar.classList.add('bar-orange');
        statusPill.className = 'badge badge-warning';
        statusPill.textContent = `Hampir Batas (${data.percent_used}%)`;
      } else {
        pBar.classList.add('bar-red');
        statusPill.className = 'badge badge-expense';
        statusPill.textContent = `Batas Terlampaui (${data.percent_used}%)`;
      }

      // Render Category Budgets
      this.renderCategoryBudgets(data.category_budgets || []);

    } catch (err) {
      console.error('Error loading budgets:', err);
    }
  },

  renderCategoryBudgets(list) {
    const container = document.getElementById('categoryBudgetsList');
    if (!container) return;

    if (list.length === 0) {
      container.innerHTML = `<p style="color: var(--text-muted); padding: 20px 0; text-align: center;">Belum ada budget kategori yang diatur.</p>`;
      return;
    }

    container.innerHTML = list.map(cb => {
      let barCls = 'bar-green';
      let statusBadge = '<span class="badge badge-income">Aman</span>';
      if (cb.status === 'waspada') {
        barCls = 'bar-yellow';
        statusBadge = '<span class="badge badge-warning">Waspada</span>';
      } else if (cb.status === 'peringatan') {
        barCls = 'bar-orange';
        statusBadge = '<span class="badge badge-warning" style="background:#fed7aa; color:#9a3412;">Hampir Batas</span>';
      } else if (cb.status === 'bahaya') {
        barCls = 'bar-red';
        statusBadge = '<span class="badge badge-expense">Melebihi Batas</span>';
      }

      return `
        <div style="background-color: var(--bg-main); padding: 14px 18px; border-radius: var(--radius-md); border: 1px solid var(--border-color);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <div style="font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px;">
              <span>${this.escapeHtml(cb.category)}</span>
              ${statusBadge}
            </div>
            <div style="display: flex; align-items: center; gap: 12px;">
              <span style="font-size: 13.5px; font-weight: 600;">
                ${this.formatRupiah(cb.used)} / <span style="color: var(--text-muted);">${this.formatRupiah(cb.amount)}</span>
              </span>
              <button class="btn-table-action btn-table-delete" onclick="App.handleDeleteCategoryBudget(${cb.id})" title="Hapus Budget">🗑️</button>
            </div>
          </div>
          <div class="progress-container" style="height: 8px; margin: 6px 0;">
            <div class="progress-bar ${barCls}" style="width: ${Math.min(cb.percent, 100)}%;"></div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11.5px; color: var(--text-muted);">
            <span>${cb.percent}% terpakai</span>
            <span>Sisa: ${this.formatRupiah(cb.remaining)}</span>
          </div>
        </div>
      `;
    }).join('');
  },

  // ==========================================
  // 6. SAVINGS TAB
  // ==========================================
  async loadSavings() {
    try {
      const res = await fetch('/api/savings');
      const data = await res.json();
      if (!data.success) return;

      const grid = document.getElementById('savingsGoalsGrid');
      if (!grid) return;

      const goals = data.goals || [];
      if (goals.length === 0) {
        grid.innerHTML = `<p style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 30px;">Belum ada target tabungan. Tekan tombol di atas untuk membuat impian tabungan Anda!</p>`;
        return;
      }

      grid.innerHTML = goals.map(g => `
        <div class="savings-card">
          <div>
            <div class="savings-card-top">
              <div class="savings-card-title">
                <h4>🎯 ${this.escapeHtml(g.title)}</h4>
                <p>${g.target_date ? 'Target: ' + this.formatDateIndo(g.target_date) : 'Tanpa batas waktu'}</p>
              </div>
              <button class="btn-table-action btn-table-delete" onclick="App.handleDeleteSavings(${g.id})" title="Hapus Target">🗑️</button>
            </div>

            <div class="savings-values">
              <span class="current-saved">${this.formatRupiah(g.current_amount)}</span>
              <span class="target-saved">dari ${this.formatRupiah(g.target_amount)}</span>
            </div>

            <div class="progress-container" style="height: 10px;">
              <div class="progress-bar bar-green" style="width: ${g.percent}%;"></div>
            </div>
            <div style="font-size: 12px; font-weight: 700; color: #059669; text-align: right; margin-top: 4px;">
              ${g.actual_percent}% tercapai
            </div>

            ${g.notes ? `<p style="font-size: 12px; color: var(--text-muted); margin-top: 8px;">${this.escapeHtml(g.notes)}</p>` : ''}
          </div>

          <div class="savings-actions">
            <button class="btn btn-sm btn-success" style="flex: 1;" onclick="App.openSavingsAdjustModal(${g.id}, 'add')">
              + Simpan Uang
            </button>
            <button class="btn btn-sm btn-secondary" style="flex: 1;" onclick="App.openSavingsAdjustModal(${g.id}, 'withdraw')">
              - Tarik
            </button>
          </div>
        </div>
      `).join('');

    } catch (err) {
      console.error('Error loading savings:', err);
    }
  },

  // ==========================================
  // 7. REPORTS TAB
  // ==========================================
  async loadReports() {
    try {
      const res = await fetch(`/api/reports?month=${this.currentMonth}`);
      const data = await res.json();
      if (!data.success) return;

      const monthIndo = this.formatMonthIndo(data.month);
      document.getElementById('reportMonthHeader').textContent = `Laporan Keuangan: ${monthIndo}`;

      // Comparison Banner
      const cBanner = document.getElementById('reportComparisonBanner');
      const cMain = document.getElementById('reportComparisonMain');
      const cSub = document.getElementById('reportComparisonSub');

      cMain.textContent = data.expense_comparison_text;
      if (data.prev_month) {
        cSub.textContent = `Bulan lalu (${this.formatMonthIndo(data.prev_month)}): Pengeluaran ${this.formatRupiah(data.prev_expense)} vs Bulan ini: ${this.formatRupiah(data.month_expense)}`;
      } else {
        cSub.textContent = 'Data perbandingan membutuhkan minimal 2 bulan transaksi.';
      }

      if (data.expense_trend_type === 'increase') {
        cBanner.className = 'alert-banner alert-orange';
      } else if (data.expense_trend_type === 'decrease') {
        cBanner.className = 'alert-banner alert-success';
      } else {
        cBanner.className = 'alert-banner alert-info';
      }

      // Highlights
      document.getElementById('reportTotalIncome').textContent = this.formatRupiah(data.month_income);
      document.getElementById('reportTotalExpense').textContent = this.formatRupiah(data.month_expense);
      document.getElementById('reportNetSavings').textContent = this.formatRupiah(data.net_savings);

      if (data.top_single_expense) {
        document.getElementById('reportTopExpenseAmount').textContent = this.formatRupiah(data.top_single_expense.amount);
        document.getElementById('reportTopExpenseTitle').textContent = `${data.top_single_expense.title} (${this.formatDateIndo(data.top_single_expense.date)})`;
      } else {
        document.getElementById('reportTopExpenseAmount').textContent = 'Rp0';
        document.getElementById('reportTopExpenseTitle').textContent = '-';
      }

      if (data.top_category_expense) {
        document.getElementById('reportTopCatName').textContent = data.top_category_expense.category;
        document.getElementById('reportTopCatAmount').textContent = `${this.formatRupiah(data.top_category_expense.total)} (${data.top_category_expense.percent}%)`;
      } else {
        document.getElementById('reportTopCatName').textContent = '-';
        document.getElementById('reportTopCatAmount').textContent = 'Rp0';
      }

      // Daily Spending Chart
      FinanceCharts.renderDailyChart('dailySpendingChart', data.daily_breakdown || []);

      // Category Breakdown Table
      const catTableBody = document.getElementById('reportCategoryTableBody');
      if (catTableBody) {
        if (!data.category_breakdown || data.category_breakdown.length === 0) {
          catTableBody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 20px;">Belum ada pengeluaran di bulan ini.</td></tr>`;
        } else {
          catTableBody.innerHTML = data.category_breakdown.map(cat => `
            <tr>
              <td><strong>${this.escapeHtml(cat.category)}</strong></td>
              <td>${cat.count} transaksi</td>
              <td class="amount-expense">${this.formatRupiah(cat.total)}</td>
              <td>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <div class="progress-container" style="flex: 1; height: 6px; margin: 0;">
                    <div class="progress-bar bar-red" style="width: ${cat.percent}%;"></div>
                  </div>
                  <span style="font-size: 12px; font-weight: 600; min-width: 40px;">${cat.percent}%</span>
                </div>
              </td>
            </tr>
          `).join('');
        }
      }

    } catch (err) {
      console.error('Error loading reports:', err);
    }
  },

  // ==========================================
  // USER PROFILE & AUTHENTICATION
  // ==========================================
  async loadCurrentUser() {
    try {
      const res = await fetch('/api/me');
      const data = await res.json();
      if (data.success && data.username) {
        const sb = document.getElementById('sidebarUsername');
        if (sb) sb.textContent = data.username;
        const credUser = document.getElementById('credUsername');
        if (credUser) credUser.value = data.username;
      }
    } catch (err) {
      // 401 will redirect automatically
    }
  },

  async handleLogout() {
    if (!confirm('Apakah Anda yakin ingin keluar dari akun MyMoney Planner?')) return;
    try {
      await fetch('/api/logout', { method: 'POST' });
    } finally {
      window.location.href = '/login';
    }
  },

  async handleChangeCredentials(e) {
    e.preventDefault();
    const currentPassword = document.getElementById('credCurrentPassword').value;
    const newUsername = document.getElementById('credUsername').value.trim();
    const newPassword = document.getElementById('credNewPassword').value;
    const confirmPassword = document.getElementById('credConfirmPassword').value;

    if (newPassword && newPassword !== confirmPassword) {
      this.showToast('Konfirmasi password baru tidak cocok!', 'danger');
      return;
    }

    if (newPassword && newPassword.length < 6) {
      this.showToast('Password baru minimal harus 6 karakter!', 'danger');
      return;
    }

    try {
      const res = await fetch('/api/change-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: currentPassword,
          new_username: newUsername,
          new_password: newPassword,
          confirm_password: confirmPassword
        })
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message, 'success');
        document.getElementById('credCurrentPassword').value = '';
        document.getElementById('credNewPassword').value = '';
        document.getElementById('credConfirmPassword').value = '';
        this.loadCurrentUser();
      } else {
        this.showToast(data.message || 'Gagal memperbarui kredensial', 'danger');
      }
    } catch {
      this.showToast('Terjadi kesalahan saat menghubungi server', 'danger');
    }
  },

  // ==========================================
  // 8. SETTINGS TAB
  // ==========================================
  async loadSettings() {
    this.loadCurrentUser();
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      if (!data.success) return;

      const s = data.settings || {};
      document.getElementById('settingInitialBalance').value = s.initial_balance || 0;
      document.getElementById('settingMinBalance').value = s.min_balance || 1000000;
      document.getElementById('settingDefaultBudget').value = s.default_monthly_budget || 2000000;

      this.renderSettingsCategoryLists();
    } catch (err) {
      console.error('Error loading settings:', err);
    }
  },

  async handleSaveSettings(e) {
    e.preventDefault();
    const payload = {
      initial_balance: document.getElementById('settingInitialBalance').value,
      min_balance: document.getElementById('settingMinBalance').value,
      default_monthly_budget: document.getElementById('settingDefaultBudget').value
    };

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.loadDashboard();
      }
    } catch (err) {
      this.showToast('Gagal menyimpan pengaturan', 'danger');
    }
  },

  renderSettingsCategoryLists() {
    const incContainer = document.getElementById('settingsIncomeCatsList');
    const expContainer = document.getElementById('settingsExpenseCatsList');

    if (incContainer) {
      const incCats = this.categories.filter(c => c.type === 'income');
      incContainer.innerHTML = incCats.map(c => `
        <div style="display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: #fff; border: 1px solid var(--border-color); border-radius: var(--radius-sm);">
          <span>${c.icon} ${this.escapeHtml(c.name)}</span>
          <button class="btn-table-action btn-table-delete" onclick="App.handleDeleteCategory(${c.id})">&times;</button>
        </div>
      `).join('');
    }

    if (expContainer) {
      const expCats = this.categories.filter(c => c.type === 'expense');
      expContainer.innerHTML = expCats.map(c => `
        <div style="display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: #fff; border: 1px solid var(--border-color); border-radius: var(--radius-sm);">
          <span>${c.icon} ${this.escapeHtml(c.name)}</span>
          <button class="btn-table-action btn-table-delete" onclick="App.handleDeleteCategory(${c.id})">&times;</button>
        </div>
      `).join('');
    }
  },

  async handleAddCategory(e) {
    e.preventDefault();
    const name = document.getElementById('newCatName').value.trim();
    const type = document.getElementById('newCatType').value;
    const icon = document.getElementById('newCatIcon').value.trim() || '🏷️';

    if (!name) return;

    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type, icon })
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        document.getElementById('newCatName').value = '';
        await this.loadCategories();
        this.renderSettingsCategoryLists();
      } else {
        this.showToast(data.message, 'danger');
      }
    } catch {
      this.showToast('Gagal menambah kategori', 'danger');
    }
  },

  async handleDeleteCategory(catId) {
    if (!confirm('Hapus kategori ini?')) return;
    try {
      const res = await fetch(`/api/categories/${catId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        await this.loadCategories();
        this.renderSettingsCategoryLists();
      }
    } catch {
      this.showToast('Gagal menghapus kategori', 'danger');
    }
  },

  handleExportBackup() {
    window.location.href = '/api/export';
  },

  async handleImportBackup(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (!confirm('Memulihkan cadangan akan menggantikan data yang ada. Lanjutkan?')) {
      e.target.value = '';
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        await this.loadCategories();
        this.refreshCurrentView();
      } else {
        this.showToast(data.message, 'danger');
      }
    } catch {
      this.showToast('Gagal memulihkan cadangan', 'danger');
    } finally {
      e.target.value = '';
    }
  },

  async handleResetDatabase() {
    if (!confirm('PERINGATAN: Seluruh data transaksi, target tabungan, dan rencana kegiatan akan diatur ulang ke kondisi awal demo. Yakin ingin melanjutkan?')) {
      return;
    }

    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        await this.loadCategories();
        this.refreshCurrentView();
      }
    } catch {
      this.showToast('Gagal mereset database', 'danger');
    }
  },

  // ==========================================
  // MODALS & CRUD OPERATIONS
  // ==========================================
  openModal(modalId) {
    document.getElementById(modalId)?.classList.add('active');
  },

  closeModal(modalId) {
    document.getElementById(modalId)?.classList.remove('active');
  },

  async loadCategories() {
    try {
      const res = await fetch('/api/categories');
      const data = await res.json();
      if (data.success) {
        this.categories = data.categories || [];
        this.populateFilterDropdowns();
      }
    } catch (err) {
      console.error('Error loading categories:', err);
    }
  },

  populateFilterDropdowns() {
    const incSelect = document.getElementById('filterIncomeCat');
    const expSelect = document.getElementById('filterExpenseCat');
    const histSelect = document.getElementById('filterHistoryCat');

    if (incSelect) {
      const incCats = this.categories.filter(c => c.type === 'income');
      incSelect.innerHTML = `<option value="">Semua Kategori</option>` + 
        incCats.map(c => `<option value="${this.escapeHtml(c.name)}">${c.icon} ${this.escapeHtml(c.name)}</option>`).join('');
    }

    if (expSelect) {
      const expCats = this.categories.filter(c => c.type === 'expense');
      expSelect.innerHTML = `<option value="">Semua Kategori</option>` + 
        expCats.map(c => `<option value="${this.escapeHtml(c.name)}">${c.icon} ${this.escapeHtml(c.name)}</option>`).join('');
    }

    if (histSelect) {
      histSelect.innerHTML = `<option value="">Semua Kategori</option>` + 
        this.categories.map(c => `<option value="${this.escapeHtml(c.name)}">${c.icon} ${this.escapeHtml(c.name)}</option>`).join('');
    }
  },

  populateCategorySelect(selectId, type, selectedValue = '') {
    const select = document.getElementById(selectId);
    if (!select) return;

    const filtered = this.categories.filter(c => c.type === type);
    select.innerHTML = filtered.map(c => `
      <option value="${this.escapeHtml(c.name)}" ${c.name === selectedValue ? 'selected' : ''}>
        ${c.icon} ${this.escapeHtml(c.name)}
      </option>
    `).join('');
  },

  // TRANSACTION MODAL (ADD & EDIT)
  openAddTransactionModal(defaultType = 'expense') {
    document.getElementById('modalTxTitle').textContent = defaultType === 'income' ? 'Tambah Pemasukan' : 'Catat Pengeluaran';
    document.getElementById('txId').value = '';
    document.getElementById('txTitle').value = '';
    document.getElementById('txAmount').value = '';
    document.getElementById('txDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('txNotes').value = '';
    document.getElementById('txReceipt').value = '';
    document.getElementById('txReceiptPreview').style.display = 'none';

    if (defaultType === 'income') {
      document.getElementById('txTypeIncome').checked = true;
      this.populateCategorySelect('txCategory', 'income');
    } else {
      document.getElementById('txTypeExpense').checked = true;
      this.populateCategorySelect('txCategory', 'expense');
    }

    this.openModal('modalTransaction');
  },

  async openEditTransactionModal(txId) {
    try {
      const res = await fetch(`/api/transactions/${txId}`);
      const data = await res.json();
      if (!data.success) return;

      const tx = data.transaction;
      document.getElementById('modalTxTitle').textContent = 'Edit Transaksi';
      document.getElementById('txId').value = tx.id;
      document.getElementById('txTitle').value = tx.title;
      document.getElementById('txAmount').value = tx.amount;
      document.getElementById('txDate').value = tx.date;
      document.getElementById('txNotes').value = tx.notes || '';
      document.getElementById('txReceipt').value = '';

      if (tx.type === 'income') {
        document.getElementById('txTypeIncome').checked = true;
        this.populateCategorySelect('txCategory', 'income', tx.category);
      } else {
        document.getElementById('txTypeExpense').checked = true;
        this.populateCategorySelect('txCategory', 'expense', tx.category);
      }

      const previewBox = document.getElementById('txReceiptPreview');
      const previewImg = document.getElementById('txReceiptImg');
      if (tx.receipt_filename) {
        previewImg.src = `/uploads/${tx.receipt_filename}`;
        previewBox.style.display = 'block';
      } else {
        previewBox.style.display = 'none';
      }

      this.openModal('modalTransaction');
    } catch {
      this.showToast('Gagal memuat transaksi', 'danger');
    }
  },

  async handleSaveTransaction(e) {
    e.preventDefault();
    const txId = document.getElementById('txId').value;
    const isEdit = Boolean(txId);

    const formData = new FormData();
    const type = document.querySelector('input[name="txType"]:checked').value;
    formData.append('type', type);
    formData.append('title', document.getElementById('txTitle').value.trim());
    formData.append('amount', document.getElementById('txAmount').value);
    formData.append('date', document.getElementById('txDate').value);
    formData.append('category', document.getElementById('txCategory').value);
    formData.append('notes', document.getElementById('txNotes').value.trim());

    const receiptFile = document.getElementById('txReceipt').files[0];
    if (receiptFile) formData.append('receipt', receiptFile);

    try {
      const url = isEdit ? `/api/transactions/${txId}` : '/api/transactions';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.closeModal('modalTransaction');
        this.refreshCurrentView();
        this.loadDashboard();
      } else {
        this.showToast(data.message, 'danger');
      }
    } catch (err) {
      this.showToast('Gagal menyimpan transaksi', 'danger');
    }
  },

  async handleDeleteTransaction(txId) {
    if (!confirm('Hapus transaksi ini?')) return;
    try {
      const res = await fetch(`/api/transactions/${txId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.refreshCurrentView();
        this.loadDashboard();
      }
    } catch {
      this.showToast('Gagal menghapus transaksi', 'danger');
    }
  },

  // PLANNED EVENTS MODAL (ADD & EDIT)
  openAddPlannedModal(prefillDate = '') {
    document.getElementById('modalPlannedTitle').textContent = 'Rencana Kegiatan & Pengeluaran Mendatang';
    document.getElementById('plannedId').value = '';
    document.getElementById('plannedTitle').value = '';
    document.getElementById('plannedBudget').value = '';
    document.getElementById('plannedDate').value = prefillDate || new Date().toISOString().split('T')[0];
    document.getElementById('plannedPriority').value = 'penting';
    document.getElementById('plannedReminderOffset').value = '1';
    document.getElementById('plannedRecurring').checked = false;
    document.getElementById('plannedNotes').value = '';

    this.populateCategorySelect('plannedCategory', 'expense');
    this.openModal('modalPlanned');
  },

  async openEditPlannedModal(id) {
    try {
      const res = await fetch(`/api/planned-events?status=all`);
      const data = await res.json();
      const event = (data.events || []).find(e => e.id === id);
      if (!event) return;

      document.getElementById('modalPlannedTitle').textContent = 'Edit Rencana Kegiatan';
      document.getElementById('plannedId').value = event.id;
      document.getElementById('plannedTitle').value = event.title;
      document.getElementById('plannedBudget').value = event.estimated_budget;
      document.getElementById('plannedDate').value = event.date;
      document.getElementById('plannedPriority').value = event.priority;
      document.getElementById('plannedReminderOffset').value = event.reminder_offset;
      document.getElementById('plannedRecurring').checked = Boolean(event.is_recurring);
      document.getElementById('plannedNotes').value = event.notes || '';

      this.populateCategorySelect('plannedCategory', 'expense', event.category);
      this.openModal('modalPlanned');
    } catch {
      this.showToast('Gagal memuat rencana kegiatan', 'danger');
    }
  },

  async handleSavePlanned(e) {
    e.preventDefault();
    const plannedId = document.getElementById('plannedId').value;
    const isEdit = Boolean(plannedId);

    const payload = {
      title: document.getElementById('plannedTitle').value.trim(),
      estimated_budget: document.getElementById('plannedBudget').value,
      date: document.getElementById('plannedDate').value,
      category: document.getElementById('plannedCategory').value,
      priority: document.getElementById('plannedPriority').value,
      reminder_offset: document.getElementById('plannedReminderOffset').value,
      is_recurring: document.getElementById('plannedRecurring').checked,
      recurrence_type: document.getElementById('plannedRecurring').checked ? 'monthly' : 'none',
      notes: document.getElementById('plannedNotes').value.trim()
    };

    try {
      const url = isEdit ? `/api/planned-events/${plannedId}` : '/api/planned-events';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.closeModal('modalPlanned');
        this.refreshCurrentView();
        this.loadDashboard();
      } else {
        this.showToast(data.message, 'danger');
      }
    } catch {
      this.showToast('Gagal menyimpan rencana', 'danger');
    }
  },

  async handleDeletePlanned(id) {
    if (!confirm('Hapus rencana kegiatan ini?')) return;
    try {
      const res = await fetch(`/api/planned-events/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.refreshCurrentView();
        this.loadDashboard();
      }
    } catch {
      this.showToast('Gagal menghapus rencana', 'danger');
    }
  },

  // CONVERT PLANNED EVENT TO REAL EXPENSE
  async openConvertModal(eventId) {
    try {
      const res = await fetch(`/api/planned-events?status=all`);
      const data = await res.json();
      const event = (data.events || []).find(e => e.id === eventId);
      if (!event) return;

      document.getElementById('convertEventId').value = event.id;
      document.getElementById('convertEventTitle').textContent = `${event.title} (Estimasi: ${this.formatRupiah(event.estimated_budget)})`;
      document.getElementById('convertAmount').value = event.estimated_budget;
      document.getElementById('convertDate').value = new Date().toISOString().split('T')[0];
      document.getElementById('convertNotes').value = event.notes || '';
      document.getElementById('convertReceipt').value = '';

      const recurNotice = document.getElementById('convertRecurringNotice');
      if (recurNotice) {
        recurNotice.style.display = event.is_recurring ? 'block' : 'none';
      }

      this.openModal('modalConvert');
    } catch {
      this.showToast('Gagal membuka modal realisasi', 'danger');
    }
  },

  async handleConvertPlanned(e) {
    e.preventDefault();
    const eventId = document.getElementById('convertEventId').value;
    const formData = new FormData();
    formData.append('amount', document.getElementById('convertAmount').value);
    formData.append('date', document.getElementById('convertDate').value);
    formData.append('notes', document.getElementById('convertNotes').value.trim());

    const receipt = document.getElementById('convertReceipt').files[0];
    if (receipt) formData.append('receipt', receipt);

    try {
      const res = await fetch(`/api/planned-events/${eventId}/convert`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.closeModal('modalConvert');
        this.refreshCurrentView();
        this.loadDashboard();
      } else {
        this.showToast(data.message, 'danger');
      }
    } catch {
      this.showToast('Gagal merealisasikan kegiatan', 'danger');
    }
  },

  // BUDGETS MODALS
  openSetMonthlyBudgetModal() {
    document.getElementById('inputMonthlyBudgetMonth').value = this.currentMonth;
    if (this.dashboardData) {
      document.getElementById('inputMonthlyBudgetAmount').value = this.dashboardData.monthly_budget;
    }
    this.openModal('modalMonthlyBudget');
  },

  async handleSaveMonthlyBudget(e) {
    e.preventDefault();
    const month = document.getElementById('inputMonthlyBudgetMonth').value;
    const amount = document.getElementById('inputMonthlyBudgetAmount').value;

    try {
      const res = await fetch('/api/budgets/monthly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, amount })
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.closeModal('modalMonthlyBudget');
        this.loadBudgets();
        this.loadDashboard();
      }
    } catch {
      this.showToast('Gagal menyimpan batas pengeluaran', 'danger');
    }
  },

  openAddCategoryBudgetModal() {
    this.populateCategorySelect('selectBudgetCategory', 'expense');
    document.getElementById('inputCategoryBudgetAmount').value = '';
    this.openModal('modalCategoryBudget');
  },

  async handleSaveCategoryBudget(e) {
    e.preventDefault();
    const category = document.getElementById('selectBudgetCategory').value;
    const amount = document.getElementById('inputCategoryBudgetAmount').value;

    try {
      const res = await fetch('/api/budgets/category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, amount })
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.closeModal('modalCategoryBudget');
        this.loadBudgets();
      }
    } catch {
      this.showToast('Gagal menyimpan budget kategori', 'danger');
    }
  },

  async handleDeleteCategoryBudget(cbId) {
    if (!confirm('Hapus budget kategori ini?')) return;
    try {
      const res = await fetch(`/api/budgets/category/${cbId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.loadBudgets();
      }
    } catch {
      this.showToast('Gagal menghapus budget kategori', 'danger');
    }
  },

  // SAVINGS MODALS
  openAddSavingsModal() {
    document.getElementById('savingsTitle').value = '';
    document.getElementById('savingsTargetAmount').value = '';
    document.getElementById('savingsCurrentAmount').value = '0';
    document.getElementById('savingsTargetDate').value = '';
    document.getElementById('savingsNotes').value = '';
    this.openModal('modalSavings');
  },

  async handleSaveSavings(e) {
    e.preventDefault();
    const payload = {
      title: document.getElementById('savingsTitle').value.trim(),
      target_amount: document.getElementById('savingsTargetAmount').value,
      current_amount: document.getElementById('savingsCurrentAmount').value,
      target_date: document.getElementById('savingsTargetDate').value || null,
      notes: document.getElementById('savingsNotes').value.trim()
    };

    try {
      const res = await fetch('/api/savings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.closeModal('modalSavings');
        this.loadSavings();
      }
    } catch {
      this.showToast('Gagal menyimpan target tabungan', 'danger');
    }
  },

  openSavingsAdjustModal(goalId, action = 'add') {
    document.getElementById('adjustGoalId').value = goalId;
    document.getElementById('adjustAction').value = action;
    document.getElementById('adjustAmount').value = '';

    const titleEl = document.getElementById('modalSavingsAdjustTitle');
    const labelEl = document.getElementById('adjustAmountLabel');
    const btnEl = document.getElementById('btnSubmitAdjust');

    if (action === 'add') {
      titleEl.textContent = 'Simpan Uang ke Tabungan';
      labelEl.textContent = 'Nominal Tambahan Tabungan (Rp)';
      btnEl.textContent = '+ Setor Tabungan';
      btnEl.className = 'btn btn-success';
    } else {
      titleEl.textContent = 'Tarik Dana Tabungan';
      labelEl.textContent = 'Nominal Penarikan (Rp)';
      btnEl.textContent = '- Tarik Dana';
      btnEl.className = 'btn btn-danger';
    }

    this.openModal('modalSavingsAdjust');
  },

  async handleSavingsAdjust(e) {
    e.preventDefault();
    const goalId = document.getElementById('adjustGoalId').value;
    const action = document.getElementById('adjustAction').value;
    const amount = document.getElementById('adjustAmount').value;

    try {
      const res = await fetch(`/api/savings/${goalId}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, amount })
      });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.closeModal('modalSavingsAdjust');
        this.loadSavings();
      }
    } catch {
      this.showToast('Gagal memperbarui tabungan', 'danger');
    }
  },

  async handleDeleteSavings(goalId) {
    if (!confirm('Hapus target tabungan ini?')) return;
    try {
      const res = await fetch(`/api/savings/${goalId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        this.showToast(data.message);
        this.loadSavings();
      }
    } catch {
      this.showToast('Gagal menghapus target tabungan', 'danger');
    }
  },

  // ==========================================
  // BROWSER NOTIFICATIONS
  // ==========================================
  requestNotificationPermission() {
    if (!('Notification' in window)) {
      this.showToast('Browser Anda tidak mendukung Web Notification.', 'warning');
      return;
    }

    Notification.requestPermission().then(permission => {
      if (permission === 'granted') {
        this.showToast('Notifikasi browser aktif! Anda akan mendapatkan pengingat tepat waktu.', 'success');
        new Notification('MyMoney Planner', {
          body: 'Notifikasi berhasil diaktifkan. Anda akan diingatkan untuk kegiatan mendatang!',
          icon: '/static/icons/favicon.ico'
        });
      } else {
        this.showToast('Izin notifikasi ditolak.', 'warning');
      }
    });
  },

  checkAndSendBrowserNotifications(reminders) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (!reminders || reminders.length === 0) return;

    // Send notification for events today or tomorrow if not already notified in this session
    reminders.forEach(r => {
      const key = `notified_${r.id}_${r.days_left}`;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        const notifText = r.days_left === 0 
          ? `Hari ini ada kegiatan: ${r.title} (Estimasi: ${this.formatRupiah(r.estimated_budget)})`
          : `Besok ada kegiatan: ${r.title} (Estimasi: ${this.formatRupiah(r.estimated_budget)})`;

        new Notification('Pengingat MyMoney Planner 🔔', {
          body: notifText,
          icon: '/static/icons/favicon.ico'
        });
      }
    });
  },

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
};

// Start application on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});

