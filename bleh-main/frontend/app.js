/* ===== Smart AI Journal — Frontend App ===== */

// ⚠️ Update this to your Railway backend URL after deploying
const API_URL = "https://sjournal-production.up.railway.app";
const TOKEN_KEY = 'saj_token';
const EMOTIONS = {
  joy: { emoji: '😊', color: '#F7B731' },
  sadness: { emoji: '😢', color: '#4A90D9' },
  anger: { emoji: '😠', color: '#E74C3C' },
  fear: { emoji: '😰', color: '#9B59B6' },
  disgust: { emoji: '🤢', color: '#2ECC71' },
  neutral: { emoji: '😐', color: '#95A5A6' },
};

let entries = [];
let currentAudio = null;
let currentPlayingId = null;
let calendarDate = new Date();
let selectedDate = null;
let mediaRecorder = null;
let audioChunks = [];
let recordingTimer = null;
let moodChart = null;

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  initAuth();
  initEntryPanel();
  initCalendar();
  initDashboardTabs();
  checkAuth();
});

// ===== API HELPER =====
async function apiFetch(path, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = { ...options.headers };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (!(options.body instanceof ArrayBuffer) && !(options.body instanceof Blob)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }
  try {
    const res = await fetch(`${API_URL}${path}`, { ...options, headers });
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      showView('auth');
      showToast('Session expired. Please log in again.', 'error');
      throw new Error('Unauthorized');
    }
    const contentType = res.headers.get('content-type');
    if (contentType && contentType.includes('audio')) return res;
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  } catch (err) {
    if (err.message === 'Failed to fetch') {
      showToast('Connection error. Please check your internet.', 'error');
    }
    throw err;
  }
}

// ===== VIEW ROUTING =====
function showView(view) {
  document.getElementById('auth-view').classList.toggle('hidden', view !== 'auth');
  document.getElementById('dashboard-view').classList.toggle('hidden', view !== 'dashboard');
}

function checkAuth() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.exp * 1000 < Date.now()) { localStorage.removeItem(TOKEN_KEY); showView('auth'); return; }
      document.getElementById('user-email').textContent = payload.email;
      showView('dashboard');
      loadEntries();
    } catch { localStorage.removeItem(TOKEN_KEY); showView('auth'); }
  } else { showView('auth'); }
}

// ===== AUTH =====
function initAuth() {
  let mode = 'login';
  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  const submitText = document.getElementById('auth-submit-text');
  const form = document.getElementById('auth-form');
  const errorEl = document.getElementById('auth-error');
  const togglePw = document.getElementById('toggle-password');
  const pwInput = document.getElementById('auth-password');

  function setMode(m) {
    mode = m;
    tabLogin.classList.toggle('auth-tab--active', m === 'login');
    tabSignup.classList.toggle('auth-tab--active', m === 'signup');
    submitText.textContent = m === 'login' ? 'Log In' : 'Sign Up';
    errorEl.textContent = '';
  }
  tabLogin.addEventListener('click', () => setMode('login'));
  tabSignup.addEventListener('click', () => setMode('signup'));
  togglePw.addEventListener('click', () => {
    const show = pwInput.type === 'password';
    pwInput.type = show ? 'text' : 'password';
    togglePw.querySelector('.eye-icon').textContent = show ? '🙈' : '👁';
  });
  document.getElementById('logout-btn').addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY);
    showView('auth');
    entries = [];
    showToast('Logged out successfully', 'success');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    if (!email || !password) { errorEl.textContent = 'Please fill in all fields'; return; }
    if (mode === 'signup' && password.length < 6) { errorEl.textContent = 'Password must be at least 6 characters'; return; }

    setLoading('auth', true);
    try {
      const data = await apiFetch(`/api/${mode}`, { method: 'POST', body: JSON.stringify({ email, password }) });
      localStorage.setItem(TOKEN_KEY, data.token);
      document.getElementById('user-email').textContent = email;
      showView('dashboard');
      loadEntries();
      showToast(mode === 'signup' ? 'Account created!' : 'Welcome back!', 'success');
      form.reset();
    } catch (err) {
      errorEl.textContent = err.message;
    } finally {
      setLoading('auth', false);
    }
  });
}

function setLoading(type, loading) {
  if (type === 'auth') {
    document.getElementById('auth-submit').disabled = loading;
    document.getElementById('auth-submit-text').classList.toggle('hidden', loading);
    document.getElementById('auth-spinner').classList.toggle('hidden', !loading);
  } else if (type === 'save') {
    document.getElementById('save-btn').disabled = loading;
    document.getElementById('save-btn-text').classList.toggle('hidden', loading);
    document.getElementById('save-spinner').classList.toggle('hidden', !loading);
  }
}

// ===== ENTRY PANEL =====
function initEntryPanel() {
  const textarea = document.getElementById('entry-textarea');
  const charCount = document.getElementById('char-count');
  const saveBtn = document.getElementById('save-btn');
  const micBtn = document.getElementById('mic-btn');

  textarea.addEventListener('input', () => {
    const len = textarea.value.length;
    charCount.textContent = `${len} / 5000`;
    saveBtn.disabled = len < 10;
  });

  saveBtn.addEventListener('click', saveEntry);
  micBtn.addEventListener('click', toggleRecording);
}

async function saveEntry() {
  const textarea = document.getElementById('entry-textarea');
  const text = textarea.value.trim();
  if (text.length < 10) return;

  setLoading('save', true);
  try {
    // Analyze with NLU
    let analysis = null;
    try {
      analysis = await apiFetch('api/nlu', { method: 'POST', body: JSON.stringify({ text }) });
    } catch {
      showToast('Analysis unavailable. Entry saved without emotion data.', 'info');
    }

    // Save entry
    const body = {
      textContent: text,
      sentiment: analysis?.sentiment || null,
      emotions: analysis?.emotions || null,
      dominantEmotion: analysis?.dominantEmotion || null,
      date: new Date().toISOString(),
    };
    const result = await apiFetch('/api/entries', {
  method: 'POST',
  body: JSON.stringify(body)
});

    entries.unshift(result.entry);
    renderEntries();
    renderCalendar();
    updateMoodSummary();
    textarea.value = '';
    document.getElementById('char-count').textContent = '0 / 5000';
    document.getElementById('save-btn').disabled = true;
    showToast('Entry saved!', 'success');
  } catch (err) {
    showToast('Failed to save entry. Please try again.', 'error');
  } finally {
    setLoading('save', false);
  }
}

// ===== VOICE RECORDING =====
async function toggleRecording() {
  const micBtn = document.getElementById('mic-btn');
  const status = document.getElementById('recording-status');

  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
    micBtn.classList.add('recording');
    status.classList.remove('hidden');

    let seconds = 0;
    recordingTimer = setInterval(() => {
      seconds++;
      if (seconds >= 55) showToast('Recording will stop in a few seconds…', 'info');
      if (seconds >= 60) { mediaRecorder.stop(); }
    }, 1000);

    mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      clearInterval(recordingTimer);
      micBtn.classList.remove('recording');
      status.classList.add('hidden');
      stream.getTracks().forEach(t => t.stop());

      const blob = new Blob(audioChunks, { type: 'audio/webm' });
      showToast('Transcribing…', 'info');
      try {
        const res = await fetch(`${API_URL}/api/stt`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${localStorage.getItem(TOKEN_KEY)}`, 'Content-Type': 'audio/webm' },
          body: blob,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        document.getElementById('entry-textarea').value += (document.getElementById('entry-textarea').value ? ' ' : '') + data.transcript;
        document.getElementById('entry-textarea').dispatchEvent(new Event('input'));
        showToast('Transcription complete!', 'success');
      } catch (err) {
        showToast('Transcription failed. Please type your entry.', 'error');
      }
    };
    mediaRecorder.start();
  } catch {
    showToast('Please allow microphone access in your browser.', 'error');
  }
}

// ===== ENTRIES =====
async function loadEntries() {
  document.getElementById('entries-loading').classList.remove('hidden');
  document.getElementById('empty-state').classList.add('hidden');
  document.getElementById('entries-list').innerHTML = '';
  try {
    const data = await apiFetch('/api/entries');
    entries = data.entries || [];
    renderEntries();
    renderCalendar();
    updateMoodSummary();
    renderMoodChart();
  } catch {
    showToast('Failed to load entries.', 'error');
  } finally {
    document.getElementById('entries-loading').classList.add('hidden');
  }
}

function renderEntries() {
  const list = document.getElementById('entries-list');
  const emptyState = document.getElementById('empty-state');
  let filtered = entries;
  if (selectedDate) {
    filtered = entries.filter(e => {
      const d = new Date(e.date);
      return d.getFullYear() === selectedDate.getFullYear() && d.getMonth() === selectedDate.getMonth() && d.getDate() === selectedDate.getDate();
    });
  }

  if (filtered.length === 0) {
    list.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  list.innerHTML = filtered.map((entry, i) => {
    const d = new Date(entry.date);
    const dateStr = d.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const emotion = entry.dominantEmotion || 'neutral';
    const emo = EMOTIONS[emotion] || EMOTIONS.neutral;
    const badgeClass = entry.analysisAvailable ? `mood-badge--${emotion}` : 'mood-badge--unavailable';
    const badgeText = entry.analysisAvailable
      ? `${emo.emoji} ${emotion.charAt(0).toUpperCase() + emotion.slice(1)} ${entry.emotions?.[emotion]?.toFixed(2) || ''}`
      : '— Analysis unavailable';

    let emotionBars = '';
    if (entry.analysisAvailable && entry.emotions) {
      emotionBars = `<div class="emotion-bars">${Object.entries(entry.emotions).map(([k, v]) =>
        `<div class="emotion-bar-item"><span>${EMOTIONS[k]?.emoji || ''}</span><div class="emotion-bar-track"><div class="emotion-bar-fill emotion-bar-fill--${k}" style="width:${(v * 100).toFixed(0)}%"></div></div></div>`
      ).join('')}</div>`;
    }

    return `<div class="entry-card" style="animation-delay:${i * 80}ms" data-id="${entry._id}">
      <div class="entry-top">
        <span class="entry-date">${dateStr}</span>
        <span class="mood-badge ${badgeClass}">${badgeText}</span>
      </div>
      <p class="entry-text" onclick="this.classList.toggle('expanded')">${escapeHtml(entry.textContent)}</p>
      ${emotionBars}
      <div class="entry-actions">
        <button class="btn btn--play" onclick="playEntry('${entry._id}')" data-play-id="${entry._id}">▶ Play</button>
        <button class="btn btn--delete" onclick="deleteEntry('${entry._id}', '${entry._rev}')">✕ Delete</button>
      </div>
    </div>`;
  }).join('');
}

function escapeHtml(text) {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML;
}

// ===== TTS PLAYBACK =====
async function playEntry(id) {
  const btn = document.querySelector(`[data-play-id="${id}"]`);
  const audio = document.getElementById('tts-audio');

  if (currentPlayingId === id) { audio.pause(); audio.currentTime = 0; resetPlayBtn(); return; }
  if (currentPlayingId) { audio.pause(); audio.currentTime = 0; resetPlayBtn(); }

  const entry = entries.find(e => e._id === id);
  if (!entry) return;

  btn.textContent = '⏳ Loading…';
  btn.classList.add('playing');
  try {
    const res = await fetch(`${API_URL}/api/tts`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${localStorage.getItem(TOKEN_KEY)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: entry.textContent }),
    });
    if (!res.ok) throw new Error();
    const blob = await res.blob();
    audio.src = URL.createObjectURL(blob);
    currentPlayingId = id;
    btn.textContent = '⏹ Stop';
    audio.onended = () => resetPlayBtn();
    audio.play();
  } catch {
    showToast('Playback unavailable for this entry.', 'error');
    btn.textContent = '▶ Play';
    btn.classList.remove('playing');
  }
}

function resetPlayBtn() {
  if (currentPlayingId) {
    const btn = document.querySelector(`[data-play-id="${currentPlayingId}"]`);
    if (btn) { btn.textContent = '▶ Play'; btn.classList.remove('playing'); }
  }
  currentPlayingId = null;
}

// ===== DELETE =====
async function deleteEntry(id, rev) {
  if (!confirm('Delete this entry? This cannot be undone.')) return;
  try {
    await apiFetch(`/api/entries/${id}?rev=${rev}`, { method: 'DELETE' });
    entries = entries.filter(e => e._id !== id);
    renderEntries();
    renderCalendar();
    updateMoodSummary();
    renderMoodChart();
    showToast('Entry deleted', 'success');
  } catch { showToast('Failed to delete entry.', 'error'); }
}

// ===== CALENDAR =====
function initCalendar() {
  document.getElementById('cal-prev').addEventListener('click', () => { calendarDate.setMonth(calendarDate.getMonth() - 1); renderCalendar(); });
  document.getElementById('cal-next').addEventListener('click', () => { calendarDate.setMonth(calendarDate.getMonth() + 1); renderCalendar(); });
  document.getElementById('cal-clear').addEventListener('click', () => { selectedDate = null; document.getElementById('cal-clear').classList.add('hidden'); renderCalendar(); renderEntries(); });
}

function renderCalendar() {
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  document.getElementById('cal-title').textContent = new Date(year, month).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const entryDates = new Set(entries.map(e => { const d = new Date(e.date); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }));

  let html = '';
  for (let i = 0; i < firstDay; i++) html += `<div class="cal-day cal-day--other"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${month}-${d}`;
    const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;
    const hasEntry = entryDates.has(key);
    const isSelected = selectedDate && selectedDate.getFullYear() === year && selectedDate.getMonth() === month && selectedDate.getDate() === d;
    const classes = ['cal-day', isToday && 'cal-day--today', hasEntry && 'cal-day--has-entry', isSelected && 'cal-day--selected'].filter(Boolean).join(' ');
    html += `<div class="${classes}" data-day="${d}">${d}</div>`;
  }
  document.getElementById('cal-days').innerHTML = html;

  document.querySelectorAll('.cal-day[data-day]').forEach(el => {
    el.addEventListener('click', () => {
      const day = parseInt(el.dataset.day);
      selectedDate = new Date(year, month, day);
      document.getElementById('cal-clear').classList.remove('hidden');
      renderCalendar();
      renderEntries();
    });
  });
}

// ===== MOOD SUMMARY =====
function updateMoodSummary() {
  const content = document.getElementById('mood-summary-content');
  if (entries.length === 0) { content.innerHTML = '<p class="mood-summary-empty">Journal entries will appear here</p>'; return; }
  const counts = {};
  entries.forEach(e => { const em = e.dominantEmotion || 'neutral'; counts[em] = (counts[em] || 0) + 1; });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  content.innerHTML = sorted.map(([emotion, count]) => {
    const emo = EMOTIONS[emotion] || EMOTIONS.neutral;
    return `<div class="mood-summary-row"><span class="mood-label">${emo.emoji} ${emotion.charAt(0).toUpperCase() + emotion.slice(1)}</span><span class="mood-count">${count}</span></div>`;
  }).join('');
}

// ===== DASHBOARD TABS =====
function initDashboardTabs() {
  document.querySelectorAll('.dash-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.dash-tab').forEach(t => t.classList.remove('dash-tab--active'));
      tab.classList.add('dash-tab--active');
      const section = tab.dataset.section;
      document.getElementById('entries-section').classList.toggle('hidden', section !== 'entries');
      document.getElementById('stats-section').classList.toggle('hidden', section !== 'stats');
      if (section === 'stats') renderMoodChart();
    });
  });
}

// ===== MOOD CHART =====
function renderMoodChart() {
  const canvas = document.getElementById('mood-chart');
  const emptyEl = document.getElementById('stats-empty');
  if (entries.length === 0) { emptyEl.classList.remove('hidden'); canvas.style.display = 'none'; return; }
  emptyEl.classList.add('hidden');
  canvas.style.display = 'block';

  const last30 = [];
  const now = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    last30.push(d.toISOString().slice(0, 10));
  }

  const emotionNames = ['joy', 'sadness', 'anger', 'fear', 'disgust'];
  const datasets = emotionNames.map(em => {
    const data = last30.map(dateStr => entries.filter(e => e.date?.slice(0, 10) === dateStr && e.dominantEmotion === em).length);
    return { label: em.charAt(0).toUpperCase() + em.slice(1), data, borderColor: EMOTIONS[em].color, backgroundColor: EMOTIONS[em].color + '20', tension: 0.4, fill: true, pointRadius: 2 };
  });

  if (moodChart) moodChart.destroy();
  moodChart = new Chart(canvas, {
    type: 'line',
    data: { labels: last30.map(d => d.slice(5)), datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      scales: { x: { ticks: { color: '#8B90A7', maxRotation: 45 }, grid: { color: 'rgba(255,255,255,0.04)' } }, y: { beginAtZero: true, ticks: { color: '#8B90A7', stepSize: 1 }, grid: { color: 'rgba(255,255,255,0.04)' } } },
      plugins: { legend: { labels: { color: '#F0F2FA', usePointStyle: true, pointStyle: 'circle' } } },
    },
  });
}

// ===== TOAST =====
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => { toast.classList.add('toast--out'); setTimeout(() => toast.remove(), 300); }, 4000);
}
