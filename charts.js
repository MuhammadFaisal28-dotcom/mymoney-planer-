/**
 * MyMoney Planner - Charts Engine
 * Hybrid: Uses Chart.js if available, or renders pure HTML5 Canvas charts natively with zero dependencies.
 */

const FinanceCharts = {
  // Color palettes
  colors: {
    income: '#10b981',
    incomeLight: 'rgba(16, 185, 129, 0.2)',
    expense: '#ef4444',
    expenseLight: 'rgba(239, 68, 68, 0.2)',
    primary: '#2563eb',
    piePalette: [
      '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', 
      '#ec4899', '#06b6d4', '#14b8a6', '#f97316', '#64748b'
    ]
  },

  instances: {},

  destroy(canvasId) {
    if (this.instances[canvasId]) {
      if (typeof this.instances[canvasId].destroy === 'function') {
        this.instances[canvasId].destroy();
      }
      delete this.instances[canvasId];
    }
  },

  // 1. CASHFLOW CHART (Pemasukan vs Pengeluaran per Bulan)
  renderCashflow(canvasId, trendData) {
    this.destroy(canvasId);
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const labels = trendData.map(d => {
      const parts = d.mth.split('-');
      const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      return `${monthNames[parseInt(parts[1], 10)]} '${parts[0].slice(2)}`;
    });
    const incomeData = trendData.map(d => d.income);
    const expenseData = trendData.map(d => d.expense);

    // If Chart.js CDN is loaded
    if (typeof Chart !== 'undefined') {
      const ctx = canvas.getContext('2d');
      this.instances[canvasId] = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Pemasukan',
              data: incomeData,
              backgroundColor: '#10b981',
              borderRadius: 6
            },
            {
              label: 'Pengeluaran',
              data: expenseData,
              backgroundColor: '#ef4444',
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'top',
              labels: { font: { family: 'Inter', size: 12 } }
            },
            tooltip: {
              callbacks: {
                label: function(context) {
                  const val = context.raw || 0;
                  return `${context.dataset.label}: Rp${val.toLocaleString('id-ID')}`;
                }
              }
            }
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                callback: function(value) {
                  if (value >= 1000000) return (value / 1000000) + 'jt';
                  if (value >= 1000) return (value / 1000) + 'rb';
                  return value;
                }
              }
            }
          }
        }
      });
      return;
    }

    // Fallback: Native HTML5 Canvas Bar Chart
    this.renderNativeBarChart(canvas, labels, incomeData, expenseData);
  },

  // 2. CATEGORY DONUT CHART (Pengeluaran per Kategori)
  renderCategoryDonut(canvasId, categoryExpenses) {
    this.destroy(canvasId);
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    if (!categoryExpenses || categoryExpenses.length === 0) {
      this.renderEmptyState(canvas, 'Belum ada data pengeluaran');
      return;
    }

    const labels = categoryExpenses.map(c => c.category);
    const data = categoryExpenses.map(c => c.total);

    if (typeof Chart !== 'undefined') {
      const ctx = canvas.getContext('2d');
      this.instances[canvasId] = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: labels,
          datasets: [{
            data: data,
            backgroundColor: this.colors.piePalette.slice(0, data.length),
            borderWidth: 2,
            borderColor: '#ffffff'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: { boxWidth: 12, font: { family: 'Inter', size: 11 } }
            },
            tooltip: {
              callbacks: {
                label: function(context) {
                  const val = context.raw || 0;
                  return `${context.label}: Rp${val.toLocaleString('id-ID')}`;
                }
              }
            }
          },
          cutout: '65%'
        }
      });
      return;
    }

    // Fallback: Native HTML5 Canvas Donut Chart
    this.renderNativeDonutChart(canvas, labels, data);
  },

  // 3. DAILY EXPENSES CHART (Laporan Harian)
  renderDailyChart(canvasId, dailyData) {
    this.destroy(canvasId);
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    if (!dailyData || dailyData.length === 0) {
      this.renderEmptyState(canvas, 'Belum ada transaksi di bulan ini');
      return;
    }

    const labels = dailyData.map(d => d.date.split('-')[2]);
    const expenses = dailyData.map(d => d.expense);
    const incomes = dailyData.map(d => d.income);

    if (typeof Chart !== 'undefined') {
      const ctx = canvas.getContext('2d');
      this.instances[canvasId] = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Pengeluaran',
              data: expenses,
              backgroundColor: '#ef4444',
              borderRadius: 4
            },
            {
              label: 'Pemasukan',
              data: incomes,
              backgroundColor: '#10b981',
              borderRadius: 4
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { title: { display: true, text: 'Tanggal' } },
            y: {
              beginAtZero: true,
              ticks: {
                callback: function(v) {
                  return (v >= 1000000) ? (v/1000000) + 'jt' : (v >= 1000 ? (v/1000) + 'rb' : v);
                }
              }
            }
          }
        }
      });
      return;
    }

    this.renderNativeBarChart(canvas, labels, incomes, expenses);
  },

  // -------------------------------------------------------------
  // PURE NATIVE HTML5 CANVAS FALLBACK IMPLEMENTATION
  // -------------------------------------------------------------
  renderNativeBarChart(canvas, labels, setA, setB) {
    const ctx = canvas.getContext('2d');
    const width = canvas.parentElement.clientWidth || 400;
    const height = 240;
    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);

    const padding = { top: 30, right: 20, bottom: 40, left: 55 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxVal = Math.max(...setA, ...setB, 100000);
    const numGroups = labels.length;
    const groupW = chartW / numGroups;
    const barW = Math.min(groupW * 0.35, 24);

    // Draw grid lines
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '10px Inter, sans-serif';

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const y = padding.top + (chartH / steps) * i;
      const val = Math.round(maxVal - (maxVal / steps) * i);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();

      const labelText = val >= 1000000 ? (val / 1000000).toFixed(1) + 'jt' : (val >= 1000 ? (val / 1000).toFixed(0) + 'rb' : val);
      ctx.fillText(labelText, 8, y + 3);
    }

    // Draw Bars
    labels.forEach((label, idx) => {
      const groupX = padding.left + idx * groupW + groupW / 2;

      // Income bar
      const valA = setA[idx] || 0;
      const hA = (valA / maxVal) * chartH;
      const yA = padding.top + chartH - hA;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(groupX - barW - 2, yA, barW, hA, [4, 4, 0, 0]);
      ctx.fill();

      // Expense bar
      const valB = setB[idx] || 0;
      const hB = (valB / maxVal) * chartH;
      const yB = padding.top + chartH - hB;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(groupX + 2, yB, barW, hB, [4, 4, 0, 0]);
      ctx.fill();

      // X Label
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'center';
      ctx.fillText(label, groupX, height - 15);
    });

    // Legend
    ctx.fillStyle = '#10b981';
    ctx.fillRect(width / 2 - 80, 10, 12, 12);
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'left';
    ctx.fillText('Pemasukan', width / 2 - 62, 20);

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(width / 2 + 10, 10, 12, 12);
    ctx.fillStyle = '#334155';
    ctx.fillText('Pengeluaran', width / 2 + 28, 20);
  },

  renderNativeDonutChart(canvas, labels, data) {
    const ctx = canvas.getContext('2d');
    const width = canvas.parentElement.clientWidth || 320;
    const height = 240;
    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);

    const total = data.reduce((a, b) => a + b, 0);
    if (total <= 0) {
      this.renderEmptyState(canvas, 'Data Kosong');
      return;
    }

    const centerX = width / 2;
    const centerY = height / 2 - 10;
    const radius = Math.min(centerX, centerY) - 20;
    const innerRadius = radius * 0.62;

    let startAngle = -Math.PI / 2;

    data.forEach((val, i) => {
      const sliceAngle = (val / total) * 2 * Math.PI;
      const endAngle = startAngle + sliceAngle;
      const color = this.colors.piePalette[i % this.colors.piePalette.length];

      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, startAngle, endAngle);
      ctx.arc(centerX, centerY, innerRadius, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      startAngle = endAngle;
    });

    // Inner text: Total
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Total', centerX, centerY - 8);

    ctx.fillStyle = '#64748b';
    ctx.font = '11px Inter, sans-serif';
    ctx.fillText('Rp' + Math.round(total).toLocaleString('id-ID'), centerX, centerY + 10);
  },

  renderEmptyState(canvas, message) {
    const ctx = canvas.getContext('2d');
    const width = canvas.parentElement.clientWidth || 300;
    const height = 180;
    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, width / 2, height / 2);
  }
};

