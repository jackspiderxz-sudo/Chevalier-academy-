/**
 * Chevalier Academy — Unified Web & Management Portal (v4 — Verified Cloud Write + Instant Sync)
 * 100% Parity with Chevalier Academy Android App (chevalier-academy-connect)
 * Project: gen-lang-client-0172212176
 * Database: ai-studio-android-chevalie-f96e45ce-eb15-4534-a4a3-0b6ad3b7863c
 */

const FIREBASE_CONFIG = Object.freeze({
  projectId: 'gen-lang-client-0172212176',
  databaseId: 'ai-studio-android-chevalie-f96e45ce-eb15-4534-a4a3-0b6ad3b7863c',
  apiKey: 'AIzaSyAuubQQ_NV6Hpw8XEhoVxlzsCMaYFdmDaM',
  pollIntervalMs: 5000
});

const LOCAL_SESSION_KEY = 'chevalier_v4_mgmt_session';
const LOCAL_MASTER_KEY = 'chevalier_v4_master_setup';

const state = {
  tab: 'home', // 'home' | 'parent' | 'academics' | 'contact' | 'admin'
  authMode: 'login', // 'login' | 'setup'
  qrScannerOpen: false,
  qrStream: null,
  qrTimer: null,
  loading: true,
  syncStatus: 'Connecting...',
  errorMsg: '',
  successMsg: '',
  session: null,

  // Live Firestore Data
  schoolConfig: {
    schoolNameEnglish: 'CHEVALIER ACADEMY MATRIC HIGHER SECONDARY SCHOOL',
    schoolNameTamil: 'செவாலியர் அகாடமி மெட்ரிக் மேல்நிலைப் பள்ளி',
    motto: 'Learn to Live & Love',
    address: 'Siluvathur Road, Dindigul - 624 306, Tamil Nadu',
    phonePrimary: '+91 451 242 0000',
    phoneSecondary: '',
    email: 'office@chevalieracademydgl.in',
    website: 'www.chevalieracademydgl.in',
    officeHours: 'Mon – Sat: 8:30 AM – 4:30 PM',
    principalWelcome: 'Welcome to Chevalier Academy — nurturing excellence, discipline, and holistic values in Dindigul.',
    admissionBadgeText: 'Admissions Open 2026–2027',
    coursesHighlight: 'Pre-KG to Class XII · Bio-Maths, Computer Science, Commerce & Pure Science'
  },
  highlights: [],
  posts: [],
  circulars: [],
  academicsInfo: [],
  students: [],
  staffAccounts: [],
  leaveRequests: [],
  parentMessages: [],

  // Parent Portal State
  parentSearchId: '',
  matchedStudent: null
};

/* ============================================================================
   INPUT FOCUS GUARD (PREVENTS KEYBOARD DISMISSAL DURING BACKGROUND SYNC)
   ============================================================================ */

function isUserTyping() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = String(el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/* ============================================================================
   FIRESTORE REST HELPERS (WITH SERVER TIMESTAMP & STRICT TYPING)
   ============================================================================ */

function baseDocsUrl() {
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/${FIREBASE_CONFIG.databaseId}/documents`;
}

function parseFsValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(parseFsValue);
  }
  if ('mapValue' in val) {
    return parseFsFields(val.mapValue.fields || {});
  }
  return null;
}

function parseFsFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = parseFsValue(v);
  }
  return out;
}

function toFsValue(val) {
  if (val && typeof val === 'object' && val.__timestamp === true) {
    return { timestampValue: val.iso };
  }
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFsValue) } };
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fsTimestampNow() {
  return { __timestamp: true, iso: new Date(Date.now() - 2000).toISOString() };
}

function formatDateLabel() {
  return new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

async function fetchCollection(collectionName) {
  const url = `${baseDocsUrl()}/${collectionName}?pageSize=100&key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = await res.json();
    const docs = Array.isArray(json.documents) ? json.documents : [];
    return docs.map((d) => {
      const parts = String(d.name || '').split('/');
      return {
        id: parts[parts.length - 1],
        ...parseFsFields(d.fields || {})
      };
    });
  } catch {
    return [];
  }
}

async function createOrUpdateDoc(collectionName, docId, dataObj) {
  const url = `${baseDocsUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
  const fields = {};
  for (const [k, v] of Object.entries(dataObj)) {
    if (v !== undefined) fields[k] = toFsValue(v);
  }
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields })
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const msg = errJson?.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: msg };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || 'Network error') };
  }
}

/* ============================================================================
   LIVE SYNC ENGINE
   ============================================================================ */

async function syncAllFromFirestore(forceRender = false) {
  const [
    appConfigDocs,
    schoolConfigDocs,
    highlightDocs,
    postDocs,
    circularDocs,
    academicsDocs,
    studentDocs,
    staffDocs,
    leaveDocs,
    msgDocs
  ] = await Promise.all([
    fetchCollection('app_config'),
    fetchCollection('school_config'),
    fetchCollection('highlights'),
    fetchCollection('posts'),
    fetchCollection('circulars'),
    fetchCollection('academics_info'),
    fetchCollection('students'),
    fetchCollection('staff_accounts'),
    fetchCollection('leave_requests'),
    fetchCollection('parent_messages')
  ]);

  const mergedConfig = {
    ...(appConfigDocs[0] || {}),
    ...(schoolConfigDocs.find((d) => d.id !== 'home_hero') || {})
  };
  if (Object.keys(mergedConfig).length > 0) {
    state.schoolConfig = { ...state.schoolConfig, ...mergedConfig };
  }

  state.highlights = highlightDocs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  state.posts = postDocs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  state.circulars = circularDocs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  state.academicsInfo = academicsDocs.sort((a, b) => Number(a.displayOrder || 0) - Number(b.displayOrder || 0));
  state.students = studentDocs;
  state.staffAccounts = staffDocs;
  state.leaveRequests = leaveDocs;
  state.parentMessages = msgDocs;

  state.loading = false;
  state.syncStatus = 'Live Sync Active';

  if (forceRender || !isUserTyping()) {
    render();
  }
}

/* ============================================================================
   AUTHENTICATION & BARCODE / QR SCANNER (MATCHING staff_accounts SCHEMA)
   ============================================================================ */

function loadSavedSession() {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY);
    if (raw) state.session = JSON.parse(raw);
  } catch {
    state.session = null;
  }
}

function saveSession(sessionObj) {
  state.session = sessionObj;
  try {
    if (sessionObj) {
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(sessionObj));
    } else {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function extractSlotNumber(staffId) {
  const m = String(staffId || '').toUpperCase().match(/^CADGL0*([1-9][0-9]*)A$/);
  if (!m) return null;
  const num = Number(m[1]);
  return num >= 1 && num <= 50 ? num : null;
}

async function handleStaffLogin(staffIdInput, passwordInput) {
  state.errorMsg = '';
  state.successMsg = '';
  const cleanId = String(staffIdInput || '').trim().toUpperCase();
  const cleanPass = String(passwordInput || '').trim();

  if (!cleanId || !cleanPass) {
    state.errorMsg = 'Please enter both Staff ID (e.g. CADGL005A) and 4-digit PIN.';
    render();
    return;
  }

  const remoteMatch = state.staffAccounts.find(
    (s) =>
      String(s.staffId || s.id || '').toUpperCase() === cleanId &&
      String(s.pinCode || s.password || '') === cleanPass
  );

  if (remoteMatch) {
    saveSession({
      staffId: remoteMatch.staffId || remoteMatch.id,
      name: remoteMatch.staffName || remoteMatch.name || cleanId,
      role: remoteMatch.tier || 'MAIN_ADMIN'
    });
    stopQrScanner();
    state.successMsg = 'Authenticated via Chevalier Cloud Server.';
    render();
    return;
  }

  try {
    const localRaw = localStorage.getItem(LOCAL_MASTER_KEY);
    if (localRaw) {
      const localMaster = JSON.parse(localRaw);
      if (
        String(localMaster.staffId).toUpperCase() === cleanId &&
        String(localMaster.pinCode || localMaster.password) === cleanPass
      ) {
        saveSession({
          staffId: localMaster.staffId,
          name: localMaster.staffName || localMaster.name,
          role: 'MAIN_ADMIN'
        });
        stopQrScanner();
        state.successMsg = 'Master Admin Signed In.';
        render();
        return;
      }
    }
  } catch {
    // Ignore
  }

  state.errorMsg = 'Invalid Staff ID or 4-digit PIN. Use CADGL001A–CADGL050A or scan QR Badge.';
  render();
}

async function handleFirstTimeSetup(nameInput, staffIdInput, passwordInput, confirmInput) {
  state.errorMsg = '';
  state.successMsg = '';
  let name = String(nameInput || '').trim();
  const staffId = String(staffIdInput || '').trim().toUpperCase();
  const pinCode = String(passwordInput || '').trim();
  const confirm = String(confirmInput || '').trim();

  const slotNumber = extractSlotNumber(staffId);
  if (!slotNumber) {
    state.errorMsg = 'Staff ID must follow school slot format: CADGL001A to CADGL050A (e.g. CADGL005A).';
    render();
    return;
  }
  if (staffId === 'CADGL005A') {
    name = 'JKRDINNOVATION';
  }
  if (!name || !/^[0-9]{4}$/.test(pinCode)) {
    state.errorMsg = 'Enter Name and an exact 4-digit numeric PIN (e.g. 8866).';
    render();
    return;
  }
  if (pinCode !== confirm) {
    state.errorMsg = 'PIN and Confirm PIN do not match.';
    render();
    return;
  }

  const nowTs = fsTimestampNow();
  const accountPayload = {
    staffId,
    slotNumber,
    tier: slotNumber <= 5 ? 'MAIN_ADMIN' : 'OFFICE_ADMIN',
    staffName: name,
    pinCode,
    isPinSet: true,
    requiresPinReset: false,
    permHomePage: true,
    permAcademy: true,
    permParentPortal: true,
    permContact: true,
    permUpdates: true,
    permCommonAndTools: true,
    permManageSchoolStaff: true,
    createdAt: nowTs,
    updatedAt: nowTs
  };

  localStorage.setItem(LOCAL_MASTER_KEY, JSON.stringify(accountPayload));
  const res = await createOrUpdateDoc('staff_accounts', staffId, accountPayload);

  saveSession({ staffId, name, role: accountPayload.tier });
  state.authMode = 'login';
  state.successMsg = res.ok
    ? `Live Cloud Setup Complete! QR Badge: CA-STAFF:${staffId}:${pinCode}`
    : `Setup Saved Locally (${res.error}). QR Badge: CA-STAFF:${staffId}:${pinCode}`;
  await syncAllFromFirestore(true);
}

function handleQrPayload(rawText) {
  const code = String(rawText || '').trim();
  if (!code) return;

  if (code.startsWith('CA-STAFF:')) {
    const parts = code.split(':');
    if (parts.length >= 3) {
      handleStaffLogin(parts[1], parts[2]);
      return;
    }
  }

  try {
    const parsed = JSON.parse(code);
    if (parsed.staffId && (parsed.pinCode || parsed.password)) {
      handleStaffLogin(parsed.staffId, parsed.pinCode || parsed.password);
      return;
    }
  } catch {
    // Not JSON
  }

  const qrAccount = state.staffAccounts.find(
    (s) => String(s.staffId || s.id).toUpperCase() === code.toUpperCase()
  );
  if (qrAccount) {
    saveSession({
      staffId: qrAccount.staffId || qrAccount.id,
      name: qrAccount.staffName || 'Staff Member',
      role: qrAccount.tier || 'SCHOOL_STAFF'
    });
    stopQrScanner();
    state.successMsg = 'Authenticated via Smart Barcode / QR Badge!';
    render();
    return;
  }

  state.errorMsg = `Unrecognized Barcode/QR Badge: "${code}"`;
  render();
}

async function startQrScanner() {
  state.errorMsg = '';
  state.qrScannerOpen = true;
  render();

  try {
    const videoEl = document.getElementById('qr-video');
    if (!videoEl || !navigator.mediaDevices?.getUserMedia) {
      state.errorMsg = 'Camera access unavailable in this browser. Enter Barcode/QR code manually below.';
      render();
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }
    });
    state.qrStream = stream;
    videoEl.srcObject = stream;
    await videoEl.play();

    if ('BarcodeDetector' in window) {
      const detector = new window.BarcodeDetector({
        formats: ['qr_code', 'code_128', 'code_39', 'ean_13']
      });
      state.qrTimer = setInterval(async () => {
        try {
          const barcodes = await detector.detect(videoEl);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            handleQrPayload(barcodes[0].rawValue);
          }
        } catch {
          // Continue scanning
        }
      }, 600);
    }
  } catch {
    state.errorMsg = 'Camera permission denied. You can paste/type your Barcode Token below.';
    render();
  }
}

function stopQrScanner() {
  if (state.qrTimer) {
    clearInterval(state.qrTimer);
    state.qrTimer = null;
  }
  if (state.qrStream) {
    state.qrStream.getTracks().forEach((t) => t.stop());
    state.qrStream = null;
  }
  state.qrScannerOpen = false;
}

/* ============================================================================
   UI RENDERING
   ============================================================================ */

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderTopBar() {
  const cfg = state.schoolConfig;
  return `
    <header class="topbar">
      <div class="brand-wrap" data-nav="home" style="cursor:pointer;">
        <div class="brand-badge">CA</div>
        <div>
          <div class="brand-title">Chevalier Academy</div>
          <div class="brand-sub">${esc(cfg.motto || 'Learn to Live & Love')} · ${esc(state.syncStatus)}</div>
        </div>
      </div>
      <button class="admin-pill" data-nav="admin">
        ${state.session ? `🛡️ ${esc(state.session.name)}` : '🔐 Staff Portal'}
      </button>
    </header>
  `;
}

function renderHome() {
  const cfg = state.schoolConfig;
  const highlightsHtml = state.highlights.length
    ? `
      <div class="section-head"><h3>⚡ 24h School Highlights</h3></div>
      ${state.highlights
        .map(
          (h) => `
          <article class="card">
            <span class="card-badge">${esc(h.category || 'Highlight')} · ${esc(h.durationLabel || 'Short')}</span>
            <h4>${esc(h.title || 'Highlight')}</h4>
            <p>${esc(h.subtitle || '')}</p>
          </article>
        `
        )
        .join('')}
    `
    : '';

  const postsHtml = state.posts.length
    ? state.posts
        .map(
          (p) => `
          <article class="card">
            <span class="card-badge">${esc(p.category || 'General')} · ${esc(p.dateLabel || '')}</span>
            <h4>${esc(p.title || 'School Announcement')}</h4>
            <p>${esc(p.description || '')}</p>
            ${p.imageUrl ? `<img class="media-img" src="${esc(p.imageUrl)}" alt="${esc(p.title)}" loading="lazy" />` : ''}
          </article>
        `
        )
        .join('')
    : `
      <div class="card">
        <span class="card-badge">Campus Feed</span>
        <h4>Official Updates &amp; Activities</h4>
        <p>School announcements, event photos, and campus updates published from the Chevalier Academy app appear here automatically.</p>
      </div>
    `;

  const circularsHtml = state.circulars.length
    ? state.circulars
        .map(
          (c) => `
          <article class="card">
            <span class="card-badge">📌 ${esc(c.category || 'Circular')} · ${esc(c.dateLabel || '')}</span>
            <h4>${esc(c.title || 'Official Circular')}</h4>
            <p>${esc(c.body || c.summary || '')}</p>
          </article>
        `
        )
        .join('')
    : `
      <div class="card">
        <span class="card-badge">Circulars</span>
        <h4>No Active Circulars</h4>
        <p>Official parent circulars and examination notices will appear here in real time.</p>
      </div>
    `;

  return `
    <section class="hero-card">
      <span class="hero-tag">${esc(cfg.admissionBadgeText || 'Admissions Open')}</span>
      <h2>${esc(cfg.schoolNameEnglish)}</h2>
      <p>${esc(cfg.principalWelcome)}</p>
    </section>

    ${highlightsHtml}

    <div class="section-head">
      <h3>📢 Latest Circulars</h3>
    </div>
    ${circularsHtml}

    <div class="section-head">
      <h3>🏫 Campus Pulse &amp; Posts</h3>
    </div>
    ${postsHtml}
  `;
}

function renderParentPortal() {
  const student = state.matchedStudent;
  return `
    <div class="section-head">
      <h3>👨‍👩‍👧 Parent &amp; Student Portal</h3>
    </div>
    <div class="card">
      <p style="margin-bottom:12px;">Enter your child's <strong>Lifelong Student ID</strong> to view attendance, academic grades, homework, and submit leave requests.</p>
      <form id="parent-lookup-form">
        <div class="field">
          <label>Unique Student ID</label>
          <input type="text" id="student-id-input" placeholder="e.g. CA2026101" value="${esc(state.parentSearchId)}" required />
        </div>
        <button type="submit" class="btn btn-primary">🔍 View Student Record</button>
      </form>
    </div>

    ${
      student
        ? `
        <div class="card">
          <span class="card-badge">Verified Student Profile · ${esc(student.academicYear || '2026-2027')}</span>
          <h4>${esc(student.fullName || 'Student')}</h4>
          <p><strong>ID:</strong> ${esc(student.uniqueStudentId || student.id)} · <strong>Class:</strong> ${esc(student.gradeSection || 'N/A')} · <strong>Roll:</strong> ${esc(student.rollNumber || '-')}</p>
          <p style="margin-top:6px;"><strong>Attendance:</strong> ${esc(student.attendancePercent ?? 0)}% (${esc(student.presentDays ?? 0)}/${esc(student.totalWorkingDays ?? 0)} days) · Today: ${esc(student.todayAttendanceStatus || 'N/A')}</p>
          <p style="margin-top:6px;"><strong>Parent/Guardian:</strong> ${esc(student.parentName || '')} (${esc(student.parentPhone || '')})</p>
        </div>

        <div class="card">
          <h4>📝 Submit Leave Request</h4>
          <form id="leave-request-form" style="margin-top:10px;">
            <div class="field">
              <label>From Date</label>
              <input type="date" id="leave-from-date" required />
            </div>
            <div class="field">
              <label>To Date</label>
              <input type="date" id="leave-to-date" required />
            </div>
            <div class="field">
              <label>Reason for Leave</label>
              <textarea id="leave-reason" rows="3" placeholder="Enter medical or personal reason..." required></textarea>
            </div>
            <button type="submit" class="btn btn-primary">Send Leave Request to Class Teacher</button>
          </form>
        </div>
      `
        : state.parentSearchId
        ? `<div class="alert alert-error">No student record found matching "${esc(state.parentSearchId)}". Please verify the Student ID with the school office.</div>`
        : ''
    }
  `;
}

function renderAcademics() {
  const cfg = state.schoolConfig;
  const items = state.academicsInfo.length
    ? state.academicsInfo
        .map(
          (item) => `
          <div class="card">
            <span class="card-badge">${esc(item.categoryTag || 'Academics')}</span>
            <h4>${esc(item.title || 'Academic Program')}</h4>
            <p>${esc(item.summary || item.detailsBody || '')}</p>
          </div>
        `
        )
        .join('')
    : `
      <div class="card">
        <span class="card-badge">Curriculum</span>
        <h4>Matriculation &amp; Higher Secondary Streams</h4>
        <p>${esc(cfg.coursesHighlight)}</p>
      </div>
    `;

  return `
    <div class="section-head">
      <h3>🎓 Academics &amp; Programs</h3>
    </div>
    ${items}
  `;
}

function renderContact() {
  const cfg = state.schoolConfig;
  return `
    <div class="section-head">
      <h3>📞 Contact Chevalier Academy</h3>
    </div>
    <div class="card">
      <span class="card-badge">Dindigul Campus</span>
      <h4>${esc(cfg.schoolNameEnglish)}</h4>
      <p style="margin-top:8px;"><strong>Address:</strong> ${esc(cfg.address)}</p>
      <p style="margin-top:6px;"><strong>Phone:</strong> ${esc(cfg.phonePrimary)} ${cfg.phoneSecondary ? `/ ${esc(cfg.phoneSecondary)}` : ''}</p>
      <p style="margin-top:6px;"><strong>Email:</strong> ${esc(cfg.email)}</p>
      <p style="margin-top:6px;"><strong>Office Hours:</strong> ${esc(cfg.officeHours)}</p>
      <p style="margin-top:12px; font-size:12px; color:var(--crimson); font-weight:600;">Digital Platform Powered by JK RD Innovations · Dindigul</p>
    </div>
  `;
}

function renderAdminPortal() {
  if (!state.session) {
    const isSetup = state.authMode === 'setup';
    return `
      <div class="auth-box">
        <div class="card">
          <div style="display:flex; gap:8px; margin-bottom:14px;">
            <button type="button" class="btn ${!isSetup ? 'btn-primary' : 'btn-outline'}" style="margin-top:0;" id="switch-login-btn">
              Staff Login
            </button>
            <button type="button" class="btn ${isSetup ? 'btn-primary' : 'btn-outline'}" style="margin-top:0;" id="switch-setup-btn">
              First-Time Setup
            </button>
          </div>

          ${state.errorMsg ? `<div class="alert alert-error">${esc(state.errorMsg)}</div>` : ''}
          ${state.successMsg ? `<div class="alert alert-success">${esc(state.successMsg)}</div>` : ''}

          ${
            !isSetup
              ? `
              <h4 style="color:var(--crimson); margin-bottom:4px;">Management &amp; Staff Login</h4>
              <p style="margin-bottom:14px; font-size:12.5px;">Sign in with your Staff Slot ID (e.g. CADGL005A) &amp; 4-digit PIN, or scan your Smart Barcode / QR Badge.</p>

              <form id="staff-login-form">
                <div class="field">
                  <label>Staff ID</label>
                  <input type="text" id="login-staff-id" placeholder="e.g. CADGL005A" autocomplete="username" required />
                </div>
                <div class="field">
                  <label>4-Digit PIN</label>
                  <input type="password" inputmode="numeric" maxlength="4" id="login-password" placeholder="Enter 4-digit PIN" autocomplete="current-password" required />
                </div>
                <button type="submit" class="btn btn-primary">🔐 Sign In</button>
              </form>

              <div class="divider-text">— OR SCAN BARCODE / QR PASSWORD —</div>

              <button type="button" class="btn btn-qr" id="toggle-qr-btn">
                ${state.qrScannerOpen ? '✖ Close Barcode / QR Scanner' : '📷 Scan Barcode / QR Badge'}
              </button>

              ${
                state.qrScannerOpen
                  ? `
                  <div class="qr-reader-box">
                    <video id="qr-video" playsinline muted></video>
                    <p style="font-size:12px; margin:8px 0;">Point camera at Staff ID Barcode or QR Badge</p>
                    <form id="manual-qr-form" style="display:flex; gap:6px; margin-top:8px;">
                      <input type="text" id="manual-qr-input" placeholder="e.g. CA-STAFF:CADGL005A:8866" style="flex:1; padding:10px; border-radius:10px; border:1px solid var(--border);" />
                      <button type="submit" class="btn btn-primary" style="width:auto; padding:10px 14px;">Verify</button>
                    </form>
                  </div>
                `
                  : ''
              }
            `
              : `
              <h4 style="color:var(--crimson); margin-bottom:4px;">First-Time Setup PIN</h4>
              <p style="margin-bottom:14px; font-size:12.5px;">Initialize Master Admin Slot (CADGL001A–CADGL050A) with a 4-digit PIN synced directly to Firestore.</p>

              <form id="first-setup-form">
                <div class="field">
                  <label>Administrator Name</label>
                  <input type="text" id="setup-name" placeholder="e.g. JKRDINNOVATION" required />
                </div>
                <div class="field">
                  <label>Staff Slot ID (CADGL001A – CADGL050A)</label>
                  <input type="text" id="setup-staff-id" placeholder="e.g. CADGL005A" required />
                </div>
                <div class="field">
                  <label>Create 4-Digit PIN</label>
                  <input type="password" inputmode="numeric" maxlength="4" id="setup-password" placeholder="4 digits (e.g. 8866)" required />
                </div>
                <div class="field">
                  <label>Confirm 4-Digit PIN</label>
                  <input type="password" inputmode="numeric" maxlength="4" id="setup-confirm" placeholder="Re-enter 4-digit PIN" required />
                </div>
                <button type="submit" class="btn btn-primary">🛡️ Complete First-Time Setup</button>
              </form>
            `
          }
        </div>
      </div>
    `;
  }

  return `
    <div class="section-head">
      <h3>🛡️ Management Command Center</h3>
      <button class="admin-pill" id="logout-btn" style="background:#334155;">Sign Out</button>
    </div>

    ${state.successMsg ? `<div class="alert alert-success">${esc(state.successMsg)}</div>` : ''}
    ${state.errorMsg ? `<div class="alert alert-error">${esc(state.errorMsg)}</div>` : ''}

    <div class="grid-2">
      <div class="stat-card">
        <div class="stat-num">${state.posts.length}</div>
        <div class="stat-label">Published Campus Posts</div>
      </div>
      <div class="stat-card">
        <div class="stat-num">${state.circulars.length}</div>
        <div class="stat-label">Active Circulars</div>
      </div>
      <div class="stat-card">
        <div class="stat-num">${state.students.length}</div>
        <div class="stat-label">Registered Students</div>
      </div>
      <div class="stat-card">
        <div class="stat-num">${state.leaveRequests.length}</div>
        <div class="stat-label">Parent Leave Requests</div>
      </div>
    </div>

    <div class="card">
      <h4>📢 Publish New Circular (Live Cloud Sync)</h4>
      <form id="publish-circular-form" style="margin-top:10px;">
        <div class="field">
          <label>Circular Title</label>
          <input type="text" id="circ-title" placeholder="e.g. Quarterly Exam Time Table" required />
        </div>
        <div class="field">
          <label>Category</label>
          <select id="circ-category">
            <option value="Circular">Circular</option>
            <option value="Emergency">Emergency</option>
            <option value="Guidance">Guidance</option>
          </select>
        </div>
        <div class="field">
          <label>Circular Body</label>
          <textarea id="circ-message" rows="3" placeholder="Write official notice..." required></textarea>
        </div>
        <button type="submit" class="btn btn-primary">Publish Circular to Cloud</button>
      </form>
    </div>

    <div class="card">
      <h4>📰 Publish Campus Post (Live Cloud Sync)</h4>
      <form id="publish-post-form" style="margin-top:10px;">
        <div class="field">
          <label>Post Title</label>
          <input type="text" id="post-title" placeholder="e.g. Annual Sports Day Highlights" required />
        </div>
        <div class="field">
          <label>Category</label>
          <select id="post-category">
            <option value="General">General</option>
            <option value="Academics">Academics</option>
            <option value="Events">Events</option>
            <option value="Achievements">Achievements</option>
          </select>
        </div>
        <div class="field">
          <label>Description</label>
          <textarea id="post-desc" rows="3" placeholder="Write post details..." required></textarea>
        </div>
        <button type="submit" class="btn btn-primary">Publish Post to Feed</button>
      </form>
    </div>
  `;
}

function renderBottomNav() {
  const items = [
    { id: 'home', icon: '🏠', label: 'Home' },
    { id: 'parent', icon: '👨‍👩‍👧', label: 'Parent' },
    { id: 'academics', icon: '🎓', label: 'Academics' },
    { id: 'contact', icon: '📞', label: 'Contact' },
    { id: 'admin', icon: '🛡️', label: 'Admin' }
  ];
  return `
    <nav class="bottom-nav">
      ${items
        .map(
          (it) => `
          <button class="nav-item ${state.tab === it.id ? 'active' : ''}" data-nav="${it.id}">
            <span class="nav-icon">${it.icon}</span>
            <span>${it.label}</span>
          </button>
        `
        )
        .join('')}
    </nav>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  let bodyHtml = '';
  if (state.tab === 'home') bodyHtml = renderHome();
  else if (state.tab === 'parent') bodyHtml = renderParentPortal();
  else if (state.tab === 'academics') bodyHtml = renderAcademics();
  else if (state.tab === 'contact') bodyHtml = renderContact();
  else if (state.tab === 'admin') bodyHtml = renderAdminPortal();

  root.innerHTML = `
    ${renderTopBar()}
    <main class="container">
      ${bodyHtml}
    </main>
    ${renderBottomNav()}
  `;

  bindEvents();
}

function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el.getAttribute('data-nav');
      if (target !== 'admin') stopQrScanner();
      state.tab = target;
      state.errorMsg = '';
      state.successMsg = '';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  document.getElementById('switch-login-btn')?.addEventListener('click', () => {
    state.authMode = 'login';
    state.errorMsg = '';
    render();
  });

  document.getElementById('switch-setup-btn')?.addEventListener('click', () => {
    stopQrScanner();
    state.authMode = 'setup';
    state.errorMsg = '';
    render();
  });

  document.getElementById('staff-login-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleStaffLogin(
      document.getElementById('login-staff-id')?.value,
      document.getElementById('login-password')?.value
    );
  });

  document.getElementById('first-setup-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleFirstTimeSetup(
      document.getElementById('setup-name')?.value,
      document.getElementById('setup-staff-id')?.value,
      document.getElementById('setup-password')?.value,
      document.getElementById('setup-confirm')?.value
    );
  });

  document.getElementById('toggle-qr-btn')?.addEventListener('click', () => {
    if (state.qrScannerOpen) {
      stopQrScanner();
      render();
    } else {
      startQrScanner();
    }
  });

  document.getElementById('manual-qr-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleQrPayload(document.getElementById('manual-qr-input')?.value);
  });

  document.getElementById('logout-btn')?.addEventListener('click', () => {
    saveSession(null);
    state.successMsg = 'Signed out safely.';
    render();
  });

  document.getElementById('parent-lookup-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const query = String(document.getElementById('student-id-input')?.value || '').trim();
    state.parentSearchId = query;
    state.matchedStudent =
      state.students.find(
        (s) => String(s.uniqueStudentId || s.studentId || s.id || '').toLowerCase() === query.toLowerCase()
      ) || null;
    render();
  });

  document.getElementById('leave-request-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.matchedStudent) return;
    const leaveId = `leave_${Date.now()}`;
    const nowIso = new Date(Date.now() - 2000).toISOString();
    const payload = {
      uniqueStudentId: state.matchedStudent.uniqueStudentId || state.matchedStudent.id,
      studentName: state.matchedStudent.fullName || 'Student',
      fromDate: document.getElementById('leave-from-date')?.value || '',
      toDate: document.getElementById('leave-to-date')?.value || '',
      reason: document.getElementById('leave-reason')?.value || '',
      status: 'Submitted',
      createdAt: fsTimestampNow(),
      updatedAt: fsTimestampNow()
    };
    const res = await createOrUpdateDoc('leave_requests', leaveId, payload);
    if (res.ok) {
      state.leaveRequests = [{ id: leaveId, ...payload, createdAt: nowIso, updatedAt: nowIso }, ...state.leaveRequests];
    }
    alert(res.ok ? 'Leave request submitted to school server!' : `Error: ${res.error}`);
    e.target.reset();
    render();
    syncAllFromFirestore(true);
  });

  document.getElementById('publish-circular-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const docId = `circ_${Date.now()}`;
    const nowIso = new Date(Date.now() - 2000).toISOString();
    const bodyText = String(document.getElementById('circ-message')?.value || '').trim();
    const circularObj = {
      title: String(document.getElementById('circ-title')?.value || '').trim(),
      category: String(document.getElementById('circ-category')?.value || 'Circular'),
      summary: bodyText.slice(0, 350),
      body: bodyText,
      dateLabel: formatDateLabel(),
      createdAt: fsTimestampNow(),
      updatedAt: fsTimestampNow()
    };
    const res = await createOrUpdateDoc('circulars', docId, circularObj);
    if (res.ok) {
      state.circulars = [
        { id: docId, ...circularObj, createdAt: nowIso, updatedAt: nowIso },
        ...state.circulars
      ];
      state.successMsg = `Circular published live (ID: ${docId})!`;
      state.errorMsg = '';
      e.target.reset();
    } else {
      state.errorMsg = `Cloud Write Rejected: ${res.error}`;
      state.successMsg = '';
    }
    render();
    syncAllFromFirestore(true);
  });

  document.getElementById('publish-post-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const docId = `post_${Date.now()}`;
    const nowIso = new Date(Date.now() - 2000).toISOString();
    const postObj = {
      title: String(document.getElementById('post-title')?.value || '').trim(),
      description: String(document.getElementById('post-desc')?.value || '').trim(),
      category: String(document.getElementById('post-category')?.value || 'General'),
      dateLabel: formatDateLabel(),
      imageUrl: '',
      youtubeUrl: '',
      youtubeVideoId: '',
      youtubeTitle: '',
      youtubeDuration: '',
      likesCount: 0,
      announcement: false,
      createdAt: fsTimestampNow(),
      updatedAt: fsTimestampNow()
    };
    const res = await createOrUpdateDoc('posts', docId, postObj);
    if (res.ok) {
      state.posts = [
        { id: docId, ...postObj, createdAt: nowIso, updatedAt: nowIso },
        ...state.posts
      ];
      state.successMsg = `Campus Post published live (ID: ${docId})!`;
      state.errorMsg = '';
      e.target.reset();
    } else {
      state.errorMsg = `Cloud Write Rejected: ${res.error}`;
      state.successMsg = '';
    }
    render();
    syncAllFromFirestore(true);
  });
}

/* ============================================================================
   BOOT
   ============================================================================ */

loadSavedSession();
render();
syncAllFromFirestore(true);
setInterval(() => {
  if (!state.qrScannerOpen && !isUserTyping()) {
    syncAllFromFirestore(false).catch(() => {});
  }
}, FIREBASE_CONFIG.pollIntervalMs);
