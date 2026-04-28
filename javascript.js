/* ============================================================
   PALENGKE CREDIT SYSTEM — javascript.js
   Full frontend logic: auth, dashboard, QR, charts, AI insights
   ============================================================ */

'use strict';

/* ─── STATE ─────────────────────────────────────────────── */
let APP = {
  user: null,          // { id, name, email, phone }
  business: null,      // { businessName, type, location, avgDailySales }
  transactions: [],    // [{ id, amount, timestamp }]
  score: null,         // { score, breakdown }
  notifications: [],
  revenueChart: null,
  predictChart: null,
  darkMode: false,
  currentSection: 'overview',
  payVendorId: null,   // for pay page
  qrInstance: null,
};

/* ─── STORAGE HELPERS ────────────────────────────────────── */
const S = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  del: k => localStorage.removeItem(k),
};

/* ─── INIT ───────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  loadTheme();
  checkAuth();
  checkPayRoute();
});

function checkPayRoute() {
  // Support ?pay=vendorId in URL (simulates /pay/:vendorId)
  const params = new URLSearchParams(location.search);
  const vid = params.get('pay');
  if (vid) {
    showPayPage(vid);
  }
}

function checkAuth() {
  const saved = S.get('palengke_session');
  if (saved && saved.user) {
    APP.user = saved.user;
    APP.business = saved.business || null;
    APP.transactions = saved.transactions || [];
    APP.notifications = saved.notifications || [];
    if (!APP.business) {
      showPage('page-setup');
    } else {
      bootDashboard();
    }
  } else {
    showPage('page-login');
  }
}

function saveSession() {
  S.set('palengke_session', {
    user: APP.user,
    business: APP.business,
    transactions: APP.transactions,
    notifications: APP.notifications,
  });
}

/* ─── PAGE ROUTING ───────────────────────────────────────── */
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const pg = document.getElementById(id);
  if (pg) pg.classList.add('active');
}

function navTo(section) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const el = document.getElementById('section-' + section);
  if (el) el.classList.add('active');

  // Highlight sidebar item
  document.querySelectorAll('.nav-item').forEach(n => {
    if (n.getAttribute('onclick') && n.getAttribute('onclick').includes("'" + section + "'")) {
      n.classList.add('active');
    }
  });

  APP.currentSection = section;

  // Close sidebar on mobile
  const sidebar = document.getElementById('sidebar');
  if (sidebar && sidebar.classList.contains('open')) toggleSidebar();

  // Lazy render per section
  if (section === 'overview') renderOverview();
  if (section === 'transactions') renderAllTransactions();
  if (section === 'credit') renderCreditScore();
  if (section === 'insights') renderInsights();
  if (section === 'qr') renderQR();
  if (section === 'reports') renderReports();
  if (section === 'leaderboard') renderLeaderboard();
}

/* ─── AUTH ───────────────────────────────────────────────── */
function doLogin() {
  const email = document.getElementById('login-email').value.trim();
  const pw = document.getElementById('login-pw').value;

  if (!email || !pw) { toast('Please fill in all fields.', 'error'); return; }
  if (!isEmail(email)) { toast('Invalid email address.', 'error'); return; }

  // Check if account exists in localStorage (multi-account support)
  const accounts = S.get('palengke_accounts') || {};
  const account = accounts[email];

  if (!account) { toast('No account found. Please sign up.', 'error'); return; }
  if (account.password !== hashPw(pw)) { toast('Incorrect password.', 'error'); return; }

  APP.user = { id: account.id, name: account.name, email: account.email, phone: account.phone };
  APP.business = account.business || null;
  APP.transactions = account.transactions || [];
  APP.notifications = account.notifications || [];
  saveSession();

  toast('Welcome back, ' + APP.user.name.split(' ')[0] + '! 👋');

  if (!APP.business) {
    showPage('page-setup');
  } else {
    bootDashboard();
  }
}

function doSignup() {
  const name  = document.getElementById('su-name').value.trim();
  const email = document.getElementById('su-email').value.trim();
  const phone = document.getElementById('su-phone').value.trim();
  const pw    = document.getElementById('su-pw').value;

  if (!name || !email || !phone || !pw) { toast('Please fill in all fields.', 'error'); return; }
  if (!isEmail(email)) { toast('Invalid email address.', 'error'); return; }
  if (pw.length < 8) { toast('Password must be at least 8 characters.', 'error'); return; }

  const accounts = S.get('palengke_accounts') || {};
  if (accounts[email]) { toast('Account already exists. Please log in.', 'error'); return; }

  const id = 'v_' + Date.now();
  accounts[email] = {
    id, name, email, phone,
    password: hashPw(pw),
    business: null,
    transactions: generateSeedTransactions(), // pre-seed demo data
    notifications: [],
  };
  S.set('palengke_accounts', accounts);

  APP.user = { id, name, email, phone };
  APP.transactions = accounts[email].transactions;
  APP.notifications = [];
  saveSession();

  toast('Account created! Let\'s set up your business 🎉');
  showPage('page-setup');
}

function doSetup() {
  const bizName  = document.getElementById('biz-name').value.trim();
  const bizType  = document.getElementById('biz-type').value;
  const bizLoc   = document.getElementById('biz-loc').value.trim();
  const bizSales = parseFloat(document.getElementById('biz-sales').value) || 500;

  if (!bizName || !bizLoc) { toast('Please fill Business Name and Location.', 'error'); return; }

  APP.business = { businessName: bizName, type: bizType, location: bizLoc, avgDailySales: bizSales };

  // Persist to accounts store
  const accounts = S.get('palengke_accounts') || {};
  if (accounts[APP.user.email]) {
    accounts[APP.user.email].business = APP.business;
    S.set('palengke_accounts', accounts);
  }
  saveSession();

  toast('Business set up! Your QR code is ready 🔳');
  bootDashboard();
}

function doLogout() {
  // Persist transactions back to account before logout
  persistToAccount();
  APP = {
    user: null, business: null, transactions: [], score: null,
    notifications: [], revenueChart: null, predictChart: null,
    darkMode: APP.darkMode, currentSection: 'overview',
    payVendorId: null, qrInstance: null,
  };
  S.del('palengke_session');
  destroyCharts();
  showPage('page-login');
  document.getElementById('login-email').value = '';
  document.getElementById('login-pw').value = '';
}

function persistToAccount() {
  const accounts = S.get('palengke_accounts') || {};
  if (APP.user && accounts[APP.user.email]) {
    accounts[APP.user.email].transactions = APP.transactions;
    accounts[APP.user.email].notifications = APP.notifications;
    S.set('palengke_accounts', accounts);
  }
}

/* ─── DASHBOARD BOOT ─────────────────────────────────────── */
function bootDashboard() {
  showPage('page-dashboard');

  // Set nav avatar & name
  const initials = APP.user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  document.getElementById('nav-avatar').textContent = initials;
  document.getElementById('sidebar-name').textContent = APP.user.name;

  // Render default section
  navTo('overview');
  renderNotifBadge();
}

/* ─── OVERVIEW SECTION ───────────────────────────────────── */
function renderOverview() {
  if (!APP.user) return;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  document.getElementById('dash-name').textContent = APP.user.name.split(' ')[0];
  document.querySelector('.page-title').textContent = greeting + ' 👋 ' + APP.user.name.split(' ')[0];
  document.getElementById('dash-biz').textContent =
    APP.business ? APP.business.businessName + ' · ' + APP.business.location : '';

  const stats = calcStats();
  document.getElementById('s-revenue').textContent = '₱' + fmt(stats.revenue30);
  document.getElementById('s-txcount').textContent = stats.txCount30;
  document.getElementById('s-activedays').textContent = stats.activeDays;
  document.getElementById('s-avgdaily').textContent = '₱' + fmt(stats.avgDaily);
  document.getElementById('badge-tx').textContent = stats.txCount30 || '';

  // Change indicators
  document.getElementById('s-rev-change').textContent = stats.revChange;
  document.getElementById('s-tx-change').textContent = stats.txChange;

  // Loan banner
  const score = computeCreditScore();
  if (score.score >= 80 && stats.activeDays >= 20) {
    const loanAmt = Math.round(stats.avgDaily * 10);
    document.getElementById('loan-amount').textContent = '₱' + fmt(loanAmt);
    document.getElementById('loan-banner').style.display = 'flex';
  } else {
    document.getElementById('loan-banner').style.display = 'none';
  }

  renderRevenueChart(stats.dailyData);
  renderTodayInsight(stats);
  renderRecentTransactions();
}

function calcStats() {
  const now = Date.now();
  const ms30 = 30 * 86400000;
  const ms7  = 7  * 86400000;
  const txs30 = APP.transactions.filter(t => now - t.timestamp <= ms30);
  const txs7  = APP.transactions.filter(t => now - t.timestamp <= ms7);
  const prevTxs30 = APP.transactions.filter(t => now - t.timestamp > ms30 && now - t.timestamp <= 60 * 86400000);

  const revenue30 = txs30.reduce((a, t) => a + t.amount, 0);
  const prevRevenue = prevTxs30.reduce((a, t) => a + t.amount, 0);

  // Daily breakdown last 30 days
  const dailyMap = {};
  txs30.forEach(t => {
    const d = dayKey(t.timestamp);
    dailyMap[d] = (dailyMap[d] || 0) + t.amount;
  });
  const days30 = last30DayKeys();
  const dailyData = days30.map(d => ({ date: d, amount: dailyMap[d] || 0 }));

  const activeDays = Object.keys(dailyMap).length;
  const avgDaily = activeDays ? revenue30 / activeDays : 0;

  // Changes
  const revDiff = prevRevenue ? ((revenue30 - prevRevenue) / prevRevenue * 100).toFixed(1) : null;
  const revChange = revDiff !== null
    ? (revDiff >= 0 ? '▲ ' : '▼ ') + Math.abs(revDiff) + '% vs prev 30 days'
    : 'No prior data';

  const txCount30 = txs30.length;
  const txCount7 = txs7.length;
  const txChange = txCount7 > 0 ? txCount7 + ' in last 7 days' : 'No recent transactions';

  return { revenue30, txCount30, activeDays, avgDaily, dailyData, revChange, txChange };
}

function renderRevenueChart(dailyData) {
  const ctx = document.getElementById('revenue-chart');
  if (!ctx) return;
  if (APP.revenueChart) { APP.revenueChart.destroy(); APP.revenueChart = null; }

  const labels = dailyData.map(d => shortDate(d.date));
  const data   = dailyData.map(d => d.amount);

  APP.revenueChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Revenue',
        data,
        backgroundColor: 'rgba(0,229,160,0.25)',
        borderColor: '#00e5a0',
        borderWidth: 2,
        borderRadius: 6,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#4a6080', font: { size: 10 }, maxRotation: 45 }, grid: { display: false } },
        y: { ticks: { color: '#4a6080', callback: v => '₱' + fmt(v) }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

function renderTodayInsight(stats) {
  const el = document.getElementById('today-insight');
  if (!el) return;
  const insights = generateDailyInsights(stats);
  el.innerHTML = insights.slice(0, 2).map(i => `
    <div class="insight-item">
      <div class="insight-icon">${i.icon}</div>
      <div class="insight-text">${i.text}</div>
    </div>`).join('');
}

function renderRecentTransactions() {
  const tbody = document.getElementById('recent-tx-body');
  if (!tbody) return;
  const recent = [...APP.transactions].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  if (!recent.length) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text3);padding:24px">No transactions yet</td></tr>';
    return;
  }
  tbody.innerHTML = recent.map((t, i) => `
    <tr>
      <td><span style="font-family:var(--font-mono);color:var(--text3)">#${i + 1}</span></td>
      <td><span style="color:var(--accent);font-weight:700">₱${fmt(t.amount)}</span></td>
      <td style="color:var(--text2);font-size:0.85rem">${fmtDate(t.timestamp)}</td>
    </tr>`).join('');
}

/* ─── TRANSACTIONS SECTION ───────────────────────────────── */
function renderAllTransactions(filtered) {
  const tbody = document.getElementById('all-tx-body');
  if (!tbody) return;
  const txs = (filtered || APP.transactions).sort((a, b) => b.timestamp - a.timestamp);
  if (!txs.length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text3);padding:24px">No transactions found</td></tr>';
    return;
  }
  tbody.innerHTML = txs.map((t, i) => `
    <tr>
      <td><span style="font-family:var(--font-mono);color:var(--text3)">${i + 1}</span></td>
      <td><span style="color:var(--accent);font-weight:700">₱${fmt(t.amount)}</span></td>
      <td style="color:var(--text2)">${dateOnly(t.timestamp)}</td>
      <td style="color:var(--text3);font-family:var(--font-mono);font-size:0.8rem">${timeOnly(t.timestamp)}</td>
    </tr>`).join('');
}

function filterTx() {
  const from = document.getElementById('filter-from').value;
  const to   = document.getElementById('filter-to').value;
  if (!from && !to) { renderAllTransactions(); return; }
  const fromMs = from ? new Date(from).getTime() : 0;
  const toMs   = to   ? new Date(to).getTime() + 86399999 : Date.now();
  const filtered = APP.transactions.filter(t => t.timestamp >= fromMs && t.timestamp <= toMs);
  renderAllTransactions(filtered);
  toast('Showing ' + filtered.length + ' transaction(s)');
}

function clearFilter() {
  document.getElementById('filter-from').value = '';
  document.getElementById('filter-to').value = '';
  renderAllTransactions();
}

/* ─── CREDIT SCORE SECTION ───────────────────────────────── */
function computeCreditScore() {
  const txs = APP.transactions;
  if (!txs.length) return { score: 0, breakdown: { consistency: 0, volume: 0, frequency: 0, stability: 0 } };

  const now = Date.now();
  const ms30 = 30 * 86400000;
  const txs30 = txs.filter(t => now - t.timestamp <= ms30);

  const dailyMap = {};
  txs30.forEach(t => {
    const d = dayKey(t.timestamp);
    dailyMap[d] = (dailyMap[d] || 0) + t.amount;
  });
  const activeDays = Object.keys(dailyMap).length;
  const totalDays = 30;
  const dailyAmounts = Object.values(dailyMap);
  const avgDaily = dailyAmounts.length ? dailyAmounts.reduce((a, b) => a + b, 0) / dailyAmounts.length : 0;

  // Normalise metrics to 0–1
  const consistency = Math.min(activeDays / totalDays, 1);                     // 0-1
  const volume      = Math.min(avgDaily / 5000, 1);                             // cap at ₱5000/day = 1.0
  const frequency   = Math.min(txs30.length / (totalDays * 5), 1);             // cap 5 tx/day = 1.0
  const stdDev      = calcStdDev(dailyAmounts);
  const stability   = avgDaily > 0 ? Math.max(0, 1 - (stdDev / avgDaily) / 2) : 0;

  const score = Math.round((consistency * 0.25 + volume * 0.25 + frequency * 0.25 + stability * 0.25) * 100);

  return {
    score: Math.min(score, 100),
    breakdown: {
      consistency: Math.round(consistency * 100),
      volume:      Math.round(volume * 100),
      frequency:   Math.round(frequency * 100),
      stability:   Math.round(stability * 100),
    }
  };
}

function renderCreditScore() {
  const { score, breakdown } = computeCreditScore();
  APP.score = { score, breakdown };

  // Animate ring
  const circle = document.getElementById('score-circle');
  if (circle) {
    const circumference = 402;
    const offset = circumference - (score / 100) * circumference;
    circle.style.strokeDashoffset = offset;
  }

  document.getElementById('score-num').textContent = score;

  // Tier
  const tier = score >= 80 ? '🟢 Excellent' : score >= 60 ? '🟡 Good' : score >= 40 ? '🟠 Fair' : '🔴 Building';
  document.getElementById('score-tier').textContent = tier;

  // Bars
  const barsEl = document.getElementById('score-bars');
  if (barsEl) {
    barsEl.innerHTML = [
      { label: 'Consistency', key: 'consistency', icon: '📅' },
      { label: 'Volume',      key: 'volume',      icon: '💰' },
      { label: 'Frequency',   key: 'frequency',   icon: '🔄' },
      { label: 'Stability',   key: 'stability',   icon: '📊' },
    ].map(m => `
      <div style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px">
          <span style="font-size:0.85rem;color:var(--text2)">${m.icon} ${m.label}</span>
          <span style="font-family:var(--font-mono);font-size:0.82rem;color:var(--accent)">${breakdown[m.key]}</span>
        </div>
        <div style="height:6px;background:var(--border);border-radius:10px;overflow:hidden">
          <div style="height:100%;width:${breakdown[m.key]}%;background:var(--accent);border-radius:10px;transition:width 0.8s ease"></div>
        </div>
      </div>`).join('');
  }

  // Description
  const descEl = document.getElementById('score-desc');
  if (descEl) {
    const descs = {
      80: 'Your credit score is <strong style="color:var(--accent)">Excellent</strong>. You qualify for loan products and have demonstrated strong, consistent business activity. Keep up the great work!',
      60: 'Your credit score is <strong style="color:var(--gold)">Good</strong>. You\'re building a solid track record. Increase your daily transaction frequency to reach Excellent.',
      40: 'Your credit score is <strong style="color:var(--warn)">Fair</strong>. Keep accepting QR payments consistently and your score will improve over the next few weeks.',
      0:  'Your credit score is <strong style="color:var(--danger)">Building</strong>. Accept your first QR payments to start building your score. It improves automatically!',
    };
    const key = score >= 80 ? 80 : score >= 60 ? 60 : score >= 40 ? 40 : 0;
    descEl.innerHTML = descs[key];
  }
}

/* ─── AI INSIGHTS SECTION ────────────────────────────────── */
async function renderInsights() {
  renderPredictChart();
  await generateAIInsights();
}

function renderPredictChart() {
  const ctx = document.getElementById('predict-chart');
  if (!ctx) return;
  if (APP.predictChart) { APP.predictChart.destroy(); APP.predictChart = null; }

  const stats = calcStats();
  const dailyAmts = stats.dailyData.map(d => d.amount);
  const predicted = predictNext7(dailyAmts);
  const labels = ['Day 1','Day 2','Day 3','Day 4','Day 5','Day 6','Day 7'];

  APP.predictChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Predicted Revenue',
        data: predicted,
        borderColor: '#00b5ff',
        backgroundColor: 'rgba(0,181,255,0.1)',
        borderWidth: 2,
        pointBackgroundColor: '#00b5ff',
        pointRadius: 5,
        tension: 0.4,
        fill: true,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#4a6080' }, grid: { display: false } },
        y: { ticks: { color: '#4a6080', callback: v => '₱' + fmt(v) }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

function predictNext7(dailyAmts) {
  // Simple linear regression on last 14 days
  const data = dailyAmts.slice(-14).filter(v => v > 0);
  if (data.length < 2) {
    const avg = data.length ? data[0] : 500;
    return Array(7).fill(0).map((_, i) => Math.round(avg * (1 + (Math.random() - 0.5) * 0.2)));
  }
  const n = data.length;
  const sumX = n * (n - 1) / 2;
  const sumX2 = data.reduce((a, _, i) => a + i * i, 0);
  const sumY = data.reduce((a, v) => a + v, 0);
  const sumXY = data.reduce((a, v, i) => a + i * v, 0);
  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX) || 0;
  const intercept = (sumY - slope * sumX) / n;

  return Array(7).fill(0).map((_, i) => {
    const base = Math.round(intercept + slope * (n + i));
    const noise = Math.round((Math.random() - 0.45) * base * 0.15);
    return Math.max(0, base + noise);
  });
}

async function generateAIInsights() {
  const listEl = document.getElementById('ai-insights-list');
  const loadingCard = document.getElementById('ai-loading-card');
  if (!listEl) return;

  listEl.innerHTML = '';
  if (loadingCard) loadingCard.style.display = 'block';

  try {
    const stats = calcStats();
    const score = computeCreditScore();
    const summary = buildDataSummary(stats, score);

    const prompt = `You are a financial advisor AI for Filipino market vendors using the Palengke Credit System.
Given this vendor's business data:
${summary}

Generate exactly 4 smart business insights in JSON format. Respond ONLY with a JSON array, no markdown, no preamble.
Each insight has: icon (emoji), text (HTML string, max 2 sentences, may include <strong> tags).
Focus on: sales trends, consistency, growth opportunities, actionable advice for a market vendor in the Philippines.`;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    const data = await response.json();
    const raw = data.content.map(c => c.text || '').join('');
    const clean = raw.replace(/```json|```/g, '').trim();
    const insights = JSON.parse(clean);

    if (loadingCard) loadingCard.style.display = 'none';
    listEl.innerHTML = insights.map(i => `
      <div class="insight-item">
        <div class="insight-icon">${i.icon}</div>
        <div class="insight-text">${i.text}</div>
      </div>`).join('');

  } catch (err) {
    if (loadingCard) loadingCard.style.display = 'none';
    // Fallback to local insights
    const stats = calcStats();
    const score = computeCreditScore();
    const fallback = generateLocalInsights(stats, score);
    listEl.innerHTML = fallback.map(i => `
      <div class="insight-item">
        <div class="insight-icon">${i.icon}</div>
        <div class="insight-text">${i.text}</div>
      </div>`).join('');
  }
}

async function regenInsights() {
  await generateAIInsights();
  renderPredictChart();
  toast('Insights refreshed ✨');
}

function buildDataSummary(stats, score) {
  return `Business: ${APP.business?.businessName || 'Unknown'} (${APP.business?.type || 'Vendor'})
Location: ${APP.business?.location || 'Market'}
30-day revenue: ₱${fmt(stats.revenue30)}
Transactions (30 days): ${stats.txCount30}
Active days: ${stats.activeDays}/30
Avg daily revenue: ₱${fmt(stats.avgDaily)}
Credit score: ${score.score}/100
Score breakdown - Consistency: ${score.breakdown.consistency}, Volume: ${score.breakdown.volume}, Frequency: ${score.breakdown.frequency}, Stability: ${score.breakdown.stability}`;
}

function generateLocalInsights(stats, score) {
  const insights = [];
  const { revenue30, txCount30, activeDays, avgDaily } = stats;

  if (activeDays >= 20) {
    insights.push({ icon: '🌟', text: `<strong>Outstanding consistency!</strong> You've been active ${activeDays} out of 30 days. This reliability is what builds your credit score and earns customer trust.` });
  } else {
    insights.push({ icon: '📅', text: `You were active <strong>${activeDays} days</strong> this month. Try to accept payments daily — even small ones — to boost your consistency score and qualify for loans.` });
  }

  if (avgDaily > 1000) {
    insights.push({ icon: '💰', text: `Your average daily revenue of <strong>₱${fmt(Math.round(avgDaily))}</strong> is strong! Consider setting aside 10% as savings to prepare for slow market days.` });
  } else {
    insights.push({ icon: '💡', text: `Your daily average is <strong>₱${fmt(Math.round(avgDaily))}</strong>. Displaying your QR code prominently and reminding regular customers to pay digitally can increase your volume.` });
  }

  if (score.score >= 80) {
    insights.push({ icon: '🎉', text: `Your credit score of <strong>${score.score}/100</strong> qualifies you for loan products! You can access estimated loan of <strong>₱${fmt(Math.round(avgDaily * 10))}</strong> to grow your business.` });
  } else {
    insights.push({ icon: '📈', text: `Your credit score is <strong>${score.score}/100</strong>. Increase transaction frequency — aim for at least 3 payments per active day to reach the 80-point loan eligibility threshold.` });
  }

  if (txCount30 > 30) {
    insights.push({ icon: '🔄', text: `<strong>${txCount30} transactions</strong> in 30 days shows strong customer engagement. Consider offering small discounts for repeat QR payers to retain loyal customers.` });
  } else {
    insights.push({ icon: '📣', text: `You've had <strong>${txCount30} transactions</strong> this month. Share your QR payment link on Facebook or Viber groups to attract more digital-paying customers.` });
  }

  return insights;
}

function generateDailyInsights(stats) {
  const now = Date.now();
  const todayKey = dayKey(now);
  const yesterKey = dayKey(now - 86400000);

  const todayTx = APP.transactions.filter(t => dayKey(t.timestamp) === todayKey);
  const yesterTx = APP.transactions.filter(t => dayKey(t.timestamp) === yesterKey);
  const todayAmt = todayTx.reduce((a, t) => a + t.amount, 0);
  const yesterAmt = yesterTx.reduce((a, t) => a + t.amount, 0);

  const insights = [];

  if (todayTx.length > yesterTx.length) {
    insights.push({ icon: '📈', text: `<strong>More transactions today</strong> than yesterday (${todayTx.length} vs ${yesterTx.length}). Great momentum!` });
  } else if (todayTx.length === 0) {
    insights.push({ icon: '⏳', text: `No transactions yet today. <strong>Share your QR code</strong> to start accepting payments!` });
  } else {
    insights.push({ icon: '💳', text: `You've had <strong>${todayTx.length} transaction(s)</strong> today worth ₱${fmt(todayAmt)}.` });
  }

  if (todayAmt > yesterAmt && yesterAmt > 0) {
    insights.push({ icon: '🔥', text: `Today's revenue <strong>₱${fmt(todayAmt)}</strong> is ahead of yesterday's ₱${fmt(yesterAmt)}. You're on a roll!` });
  } else {
    insights.push({ icon: '💡', text: `Your 30-day average is <strong>₱${fmt(Math.round(stats.avgDaily))}/day</strong>. Consistency is key to improving your credit score!` });
  }

  return insights;
}

/* ─── QR CODE SECTION ────────────────────────────────────── */
function renderQR() {
  if (!APP.user) return;
  const qrEl = document.getElementById('qr-canvas');
  if (!qrEl) return;

  qrEl.innerHTML = '';
  const payUrl = buildPayUrl(APP.user.id);
  document.getElementById('qr-url-text').textContent = payUrl;
  document.getElementById('qr-vid').textContent = APP.user.id;

  try {
    APP.qrInstance = new QRCode(qrEl, {
      text: payUrl,
      width: 200,
      height: 200,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.H,
    });
  } catch (e) {
    qrEl.innerHTML = '<div style="padding:20px;color:var(--text2)">QR library loading...</div>';
  }

  // Stats
  const stats = calcStats();
  document.getElementById('qr-scans').textContent = APP.transactions.length;
  document.getElementById('qr-total').textContent = '₱' + fmt(APP.transactions.reduce((a, t) => a + t.amount, 0));
}

function buildPayUrl(vendorId) {
  const base = location.origin + location.pathname;
  return base + '?pay=' + vendorId;
}

function downloadQR() {
  const img = document.querySelector('#qr-canvas img');
  if (!img) { toast('QR not ready yet.', 'error'); return; }
  const a = document.createElement('a');
  a.href = img.src;
  a.download = 'palengke-qr-' + APP.user.id + '.png';
  a.click();
  toast('QR code downloaded! 📥');
}

function printQR() {
  const img = document.querySelector('#qr-canvas img');
  if (!img) { toast('QR not ready yet.', 'error'); return; }
  const win = window.open('', '_blank');
  win.document.write(`<!DOCTYPE html>
<html><head><title>Print QR — ${APP.business?.businessName || APP.user.name}</title>
<style>
  body { font-family: sans-serif; text-align: center; padding: 40px; background: #fff; color: #000; }
  h1 { font-size: 2rem; margin-bottom: 8px; }
  p { font-size: 1rem; color: #555; margin: 4px 0; }
  img { margin: 24px auto; display: block; border: 2px solid #eee; border-radius: 8px; padding: 12px; }
  .url { font-family: monospace; font-size: 0.75rem; color: #888; word-break: break-all; margin-top: 12px; }
  .tagline { font-size: 1rem; margin-top: 16px; color: #333; }
  @media print { button { display: none; } }
</style></head>
<body>
  <h1>${APP.business?.businessName || APP.user.name}</h1>
  <p>${APP.business?.type || ''} · ${APP.business?.location || ''}</p>
  <img src="${img.src}" width="220" height="220">
  <div class="tagline">📱 Scan to pay via Palengke Credit</div>
  <div class="url">${buildPayUrl(APP.user.id)}</div>
  <br>
  <button onclick="window.print()">🖨 Print</button>
</body></html>`);
  win.document.close();
}

function copyPayLink() {
  const url = buildPayUrl(APP.user.id);
  navigator.clipboard.writeText(url).then(() => {
    toast('Payment link copied! 🔗');
  }).catch(() => {
    prompt('Copy this link:', url);
  });
}

/* ─── PAY PAGE ───────────────────────────────────────────── */
function showPayPage(vendorId) {
  APP.payVendorId = vendorId;
  showPage('page-pay');

  if (vendorId === 'demo') {
    document.getElementById('pay-avatar').textContent = 'D';
    document.getElementById('pay-vname').textContent = 'Demo Vendor';
    document.getElementById('pay-vbiz').textContent = 'Palengke Demo · Test Market';
    return;
  }

  // Look up vendor from accounts
  const accounts = S.get('palengke_accounts') || {};
  const account = Object.values(accounts).find(a => a.id === vendorId);

  if (account) {
    const initials = account.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    document.getElementById('pay-avatar').textContent = initials;
    document.getElementById('pay-vname').textContent = account.name;
    document.getElementById('pay-vbiz').textContent =
      account.business ? account.business.businessName + ' · ' + account.business.location : 'Palengke Vendor';
  } else {
    // If paying to current user (self-test)
    if (APP.user && APP.user.id === vendorId) {
      const initials = APP.user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
      document.getElementById('pay-avatar').textContent = initials;
      document.getElementById('pay-vname').textContent = APP.user.name;
      document.getElementById('pay-vbiz').textContent = APP.business?.businessName || 'Your Business';
    } else {
      document.getElementById('pay-vname').textContent = 'Unknown Vendor';
      document.getElementById('pay-vbiz').textContent = 'Vendor ID: ' + vendorId;
    }
  }
}

function submitPayment() {
  const amtInput = document.getElementById('pay-amount');
  const amount = parseFloat(amtInput.value);
  if (!amount || amount < 1) { toast('Please enter a valid amount (min ₱1).', 'error'); return; }

  const vendorId = APP.payVendorId;

  // Add transaction to vendor's account
  const tx = { id: 'tx_' + Date.now(), amount, timestamp: Date.now() };

  const accounts = S.get('palengke_accounts') || {};
  const account = Object.values(accounts).find(a => a.id === vendorId);

  if (account) {
    account.transactions = account.transactions || [];
    account.transactions.push(tx);
    account.notifications = account.notifications || [];
    account.notifications.unshift({
      id: Date.now(),
      text: 'New payment received: ₱' + fmt(amount),
      icon: '💳',
      time: Date.now(),
    });
    S.set('palengke_accounts', accounts);

    // If paying self (logged in as the vendor)
    if (APP.user && APP.user.id === vendorId) {
      APP.transactions.push(tx);
      APP.notifications.unshift({ id: Date.now(), text: 'New payment: ₱' + fmt(amount), icon: '💳', time: Date.now() });
      saveSession();
    }
  } else if (APP.user && APP.user.id === vendorId) {
    APP.transactions.push(tx);
    APP.notifications.unshift({ id: Date.now(), text: 'New payment: ₱' + fmt(amount), icon: '💳', time: Date.now() });
    saveSession();
  }

  amtInput.value = '';

  // Success UI
  const btn = document.querySelector('#page-pay .btn-primary');
  if (btn) {
    btn.textContent = '✅ Payment Sent!';
    btn.disabled = true;
    setTimeout(() => { btn.textContent = '💳 Pay Now'; btn.disabled = false; }, 3000);
  }
  toast('Payment of ₱' + fmt(amount) + ' sent successfully! 🎉');
}

/* ─── REPORTS SECTION ────────────────────────────────────── */
function renderReports() {
  const stats = calcStats();
  const summaryEl = document.getElementById('biz-summary');
  if (!summaryEl) return;

  const total = APP.transactions.reduce((a, t) => a + t.amount, 0);
  summaryEl.innerHTML = [
    { label: 'Total All-Time Revenue', value: '₱' + fmt(total) },
    { label: 'Total Transactions', value: APP.transactions.length },
    { label: 'Active Days (30d)', value: stats.activeDays },
    { label: 'Credit Score', value: computeCreditScore().score + ' / 100' },
    { label: 'Business Type', value: APP.business?.type || '—' },
    { label: 'Location', value: APP.business?.location || '—' },
  ].map(r => `
    <div style="display:flex;justify-content:space-between;padding:12px 16px;background:var(--bg3);border-radius:10px">
      <span style="color:var(--text2);font-size:0.88rem">${r.label}</span>
      <span style="font-weight:600;color:var(--accent);font-size:0.88rem">${r.value}</span>
    </div>`).join('');

  // Default date range
  const today = new Date().toISOString().split('T')[0];
  const from30 = new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0];
  document.getElementById('rpt-from').value = from30;
  document.getElementById('rpt-to').value = today;
}

function exportCSV(filtered) {
  const txs = (filtered || APP.transactions).sort((a, b) => b.timestamp - a.timestamp);
  if (!txs.length) { toast('No transactions to export.', 'warn'); return; }

  const header = ['#', 'Amount (PHP)', 'Date', 'Time', 'Timestamp'];
  const rows = txs.map((t, i) => [
    i + 1,
    t.amount.toFixed(2),
    dateOnly(t.timestamp),
    timeOnly(t.timestamp),
    t.timestamp,
  ]);

  const csv = [header, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'palengke-transactions-' + new Date().toISOString().split('T')[0] + '.csv';
  a.click();
  URL.revokeObjectURL(url);
  toast('CSV exported! ⬇');
}

function exportCSVRange() {
  const from = document.getElementById('rpt-from').value;
  const to   = document.getElementById('rpt-to').value;
  const fromMs = from ? new Date(from).getTime() : 0;
  const toMs   = to   ? new Date(to).getTime() + 86399999 : Date.now();
  const filtered = APP.transactions.filter(t => t.timestamp >= fromMs && t.timestamp <= toMs);
  exportCSV(filtered);
}

/* ─── LEADERBOARD SECTION ────────────────────────────────── */
function renderLeaderboard() {
  const el = document.getElementById('leaderboard-list');
  if (!el) return;

  const accounts = S.get('palengke_accounts') || {};
  const vendors = Object.values(accounts)
    .filter(a => a.business)
    .map(a => {
      const txs = a.transactions || [];
      const revenue = txs.reduce((s, t) => s + t.amount, 0);
      // Compute score locally for each vendor
      const ms30 = 30 * 86400000;
      const now = Date.now();
      const txs30 = txs.filter(t => now - t.timestamp <= ms30);
      const dailyMap = {};
      txs30.forEach(t => { const d = dayKey(t.timestamp); dailyMap[d] = (dailyMap[d] || 0) + t.amount; });
      const activeDays = Object.keys(dailyMap).length;
      const dailyAmts = Object.values(dailyMap);
      const avgD = dailyAmts.length ? dailyAmts.reduce((x, y) => x + y, 0) / dailyAmts.length : 0;
      const consistency = Math.min(activeDays / 30, 1);
      const volume      = Math.min(avgD / 5000, 1);
      const freq        = Math.min(txs30.length / 150, 1);
      const std         = calcStdDev(dailyAmts);
      const stab        = avgD > 0 ? Math.max(0, 1 - (std / avgD) / 2) : 0;
      const score       = Math.min(Math.round((consistency + volume + freq + stab) * 25), 100);
      return { name: a.name, business: a.business.businessName, type: a.business.type, score, revenue };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  if (!vendors.length) {
    el.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🏆</div><div class="empty-state-text">No other vendors yet. Invite friends to join!</div></div>';
    return;
  }

  const rankEmoji = ['🥇', '🥈', '🥉'];
  const rankClass = ['r1', 'r2', 'r3'];
  el.innerHTML = vendors.map((v, i) => `
    <div class="leader-item ${v.name === APP.user?.name ? 'style="border:1px solid var(--accent)"' : ''}">
      <div class="leader-rank ${rankClass[i] || ''}">${rankEmoji[i] || (i + 1)}</div>
      <div class="leader-info">
        <div class="leader-name">${v.name} ${v.name === APP.user?.name ? '(You)' : ''}</div>
        <div class="leader-biz">${v.business} · ${v.type}</div>
      </div>
      <div class="leader-score">${v.score}/100</div>
    </div>`).join('');
}

/* ─── NOTIFICATIONS ──────────────────────────────────────── */
function toggleNotif() {
  const panel = document.getElementById('notif-panel');
  if (!panel) return;
  const isOpen = panel.classList.contains('open');
  panel.classList.toggle('open', !isOpen);
  panel.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) renderNotifList();
}

function renderNotifList() {
  const list = document.getElementById('notif-list');
  if (!list) return;
  if (!APP.notifications.length) {
    list.innerHTML = '<div class="empty-state" style="padding:24px"><div class="empty-state-icon">🔔</div><div class="empty-state-text">No notifications yet</div></div>';
    return;
  }
  list.innerHTML = APP.notifications.slice(0, 20).map(n => `
    <div style="padding:14px 20px;border-bottom:1px solid var(--border);display:flex;gap:12px;align-items:flex-start">
      <span style="font-size:1.1rem">${n.icon || '🔔'}</span>
      <div>
        <div style="font-size:0.88rem">${n.text}</div>
        <div style="font-size:0.75rem;color:var(--text3);margin-top:4px">${timeAgo(n.time)}</div>
      </div>
    </div>`).join('');
}

function renderNotifBadge() {
  const badge = document.getElementById('notif-badge');
  if (badge) badge.classList.toggle('show', APP.notifications.length > 0);
}

function clearNotifs() {
  APP.notifications = [];
  saveSession();
  renderNotifList();
  renderNotifBadge();
  toast('Notifications cleared');
}

function addNotification(text, icon = '🔔') {
  APP.notifications.unshift({ id: Date.now(), text, icon, time: Date.now() });
  saveSession();
  renderNotifBadge();
}

/* ─── DARK MODE ──────────────────────────────────────────── */
function toggleDark() {
  APP.darkMode = !APP.darkMode;
  document.body.classList.toggle('light', !APP.darkMode);
  const track = document.getElementById('dark-track');
  if (track) track.classList.toggle('on', APP.darkMode);
  S.set('palengke_dark', APP.darkMode);
}

function loadTheme() {
  const saved = S.get('palengke_dark');
  APP.darkMode = saved !== null ? saved : true; // default dark
  document.body.classList.toggle('light', !APP.darkMode);
  const track = document.getElementById('dark-track');
  if (track) track.classList.toggle('on', APP.darkMode);
}

/* ─── SIDEBAR (MOBILE) ───────────────────────────────────── */
function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  if (!sidebar) return;
  const open = sidebar.classList.toggle('open');
  if (overlay) overlay.style.display = open ? 'block' : 'none';
}

/* ─── TOAST SYSTEM ───────────────────────────────────────── */
function toast(msg, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const icons = { success: '✅', error: '❌', warn: '⚠️' };
  const el = document.createElement('div');
  el.className = 'toast ' + (type === 'error' ? 'error' : type === 'warn' ? 'warn' : '');
  el.innerHTML = `
    <span class="toast-icon">${icons[type] || '🔔'}</span>
    <span class="toast-text">${msg}</span>
    <button class="toast-close" onclick="this.parentElement.remove()">✕</button>`;
  container.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 4000);
}

/* ─── HELPERS ────────────────────────────────────────────── */
function fmt(n) {
  if (n === undefined || n === null) return '0';
  return Number(n).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function last30DayKeys() {
  const keys = [];
  for (let i = 29; i >= 0; i--) {
    keys.push(dayKey(Date.now() - i * 86400000));
  }
  return keys;
}

function shortDate(dateStr) {
  const [, m, d] = dateStr.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return months[parseInt(m) - 1] + ' ' + parseInt(d);
}

function fmtDate(ts) {
  return new Date(ts).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function dateOnly(ts) {
  return new Date(ts).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}

function timeOnly(ts) {
  return new Date(ts).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });
}

function timeAgo(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
  if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
  return Math.floor(diff / 86400000) + 'd ago';
}

function isEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function hashPw(pw) {
  // Simple deterministic hash for demo (not for production)
  let h = 0;
  for (let i = 0; i < pw.length; i++) {
    h = (Math.imul(31, h) + pw.charCodeAt(i)) | 0;
  }
  return 'h_' + Math.abs(h).toString(36);
}

function calcStdDev(arr) {
  if (!arr.length) return 0;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

function destroyCharts() {
  if (APP.revenueChart) { APP.revenueChart.destroy(); APP.revenueChart = null; }
  if (APP.predictChart) { APP.predictChart.destroy(); APP.predictChart = null; }
}

/* ─── SEED DATA (new signups get realistic demo data) ──── */
function generateSeedTransactions() {
  const txs = [];
  const now = Date.now();
  // Generate 45 days of varied transactions
  for (let day = 44; day >= 0; day--) {
    const active = Math.random() > 0.25; // 75% active days
    if (!active) continue;
    const numTx = Math.floor(Math.random() * 6) + 1;
    for (let t = 0; t < numTx; t++) {
      const baseAmt = 80 + Math.random() * 920; // ₱80–₱1000
      const offset = (day * 86400000) + Math.floor(Math.random() * 86400000);
      txs.push({
        id: 'tx_seed_' + day + '_' + t,
        amount: Math.round(baseAmt * 100) / 100,
        timestamp: now - offset,
      });
    }
  }
  return txs;
}

/* ─── CLOSE NOTIF PANEL ON OUTSIDE CLICK ─────────────────── */
document.addEventListener('click', e => {
  const panel = document.getElementById('notif-panel');
  const notifBtn = document.querySelector('.topbar-notif');
  if (panel && panel.style.display === 'block' && !panel.contains(e.target) && !notifBtn?.contains(e.target)) {
    panel.style.display = 'none';
    panel.classList.remove('open');
  }
});
