// ============================================================
// RANGAIPUR FATEMATUZ ZOHRA GIRLS EDUCATION SOCIETY
// THREE-TERM SCHOOL RESULT MANAGEMENT SYSTEM - 2026 (V3 PRO)
// Frontend Application Logic
// ============================================================

const STORAGE_TOKEN_KEY = "rfzges_2026_session_token";
const CLASSES = ["LKG", "UKG", "1", "2", "3", "4", "5", "6", "7"];

const TERM_META = {
  T1: { code: "T1", short: "First Term", full: "First Term Examination, 2026", pill: "First Term (Full Marks: 300)", docTitle: "MARKSHEET" },
  T2: { code: "T2", short: "Second Term", full: "Second Term Examination, 2026", pill: "Second Term (Full Marks: 300)", docTitle: "MARKSHEET" },
  T3: { code: "T3", short: "Final (3rd Term)", full: "Final Examination, 2026", pill: "Final / 3rd Term (Full Marks: 600)", docTitle: "FINAL MARKSHEET" },
  ANNUAL: { code: "ANNUAL", short: "Annual", full: "Annual Examination Result, 2026", pill: "Annual Result (Full Marks: 1200)", docTitle: "ANNUAL MARKSHEET" }
};

let currentUser = null;
let currentTerm = "T2";
let currentPage = "dashboard";
let masterResultCache = [];
let schoolAnalyticsRows = [];
let selectedSchoolRankClasses = CLASSES.slice();
let allStudentsCache = [];
let allSubjectsCache = [];
let allUsersCache = [];
let currentMarksEntryData = null;
let editingStudentIdForMarks = null;
let magCharts = [];

// ============================================================
// API HELPER & UTILITIES
// ============================================================

async function api(action, data = {}) {
  const sessionToken = localStorage.getItem(STORAGE_TOKEN_KEY) || "";
  const resp = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, data, sessionToken })
  });
  let json;
  try {
    json = await resp.json();
  } catch (e) {
    throw new Error("সার্ভার থেকে সঠিক উত্তর আসেনি।");
  }
  if (!json.success) {
    const errMsg = json.error || "Unknown error";
    if (errMsg.indexOf("SESSION_EXPIRED") >= 0) {
      forceLogoutToLogin(errMsg.replace("SESSION_EXPIRED:", "").trim());
    }
    throw new Error(errMsg);
  }
  return json.data;
}

function esc(v) {
  return String(v === null || v === undefined ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showMsg(id, text, type = "message") {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = type;
  el.innerHTML = text;
}

function getKolkataDateISO() {
  const now = new Date();
  const ist = new Date(now.getTime() + (5.5 * 60 + now.getTimezoneOffset()) * 60000);
  return ist.toISOString().slice(0, 10);
}

// Formats missing marks as 00 (<100 full) or 000 (>=100 full), zero "Pending" anywhere!
function fmtMark(val, fullMarks, isMissing, withSlash = false) {
  const fm = Number(fullMarks) || 0;
  let disp;
  if (isMissing || val === null || val === undefined || val === "") {
    disp = fm >= 100 ? "000" : "00";
  } else {
    disp = String(val);
  }
  return withSlash && fm > 0 ? `${disp}/${fm}` : disp;
}

function classLabelText(cls) {
  return cls === "LKG" || cls === "UKG" ? cls : "Class " + cls;
}

// ============================================================
// AUTHENTICATION & BOOTSTRAP
// ============================================================

async function bootstrap() {
  fillAllClassDropdowns();
  setDefaultPublishDates();
  buildSchoolRankCheckboxes();
  const token = localStorage.getItem(STORAGE_TOKEN_KEY);
  if (!token) {
    showLoginScreen();
    return;
  }
  try {
    const res = await api("getSession");
    onAuthenticated(res.user);
  } catch (e) {
    showLoginScreen();
  }
}

async function handleLogin(ev) {
  ev.preventDefault();
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;
  const btn = document.getElementById("loginSubmitBtn");
  btn.disabled = true;
  showMsg("loginMessage", "যাচাই করা হচ্ছে...", "message");
  try {
    const res = await api("login", { username, password });
    localStorage.setItem(STORAGE_TOKEN_KEY, res.sessionToken);
    document.getElementById("loginPassword").value = "";
    showMsg("loginMessage", "", "message");
    onAuthenticated(res.user);
  } catch (err) {
    showMsg("loginMessage", esc(err.message), "error");
  } finally {
    btn.disabled = false;
  }
}

async function handleLogout() {
  try { await api("logout"); } catch (e) {}
  forceLogoutToLogin("আপনি সফলভাবে Logout করেছেন।");
}

function forceLogoutToLogin(msg) {
  localStorage.removeItem(STORAGE_TOKEN_KEY);
  currentUser = null;
  document.getElementById("appShell").classList.add("hidden");
  document.getElementById("loginScreen").classList.remove("hidden");
  if (msg) showMsg("loginMessage", esc(msg), "message");
}

function showLoginScreen() {
  document.getElementById("appShell").classList.add("hidden");
  document.getElementById("loginScreen").classList.remove("hidden");
}

function onAuthenticated(user) {
  currentUser = user;
  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("appShell").classList.remove("hidden");

  document.getElementById("loggedUserName").textContent = user.displayName;
  document.getElementById("loggedUserRole").textContent =
    user.role === "ADMIN"
      ? "Administrator (Full Access)"
      : "Teacher (" + (user.assignedGroupLabel || user.assignedGroup) + ")";

  const isAdmin = user.role === "ADMIN";
  document.querySelectorAll(".admin-only").forEach(el => {
    el.classList.toggle("hidden", !isAdmin);
  });

  const scopeNotice = document.getElementById("teacherScopeNotice");
  if (!isAdmin) {
    scopeNotice.classList.remove("hidden");
    scopeNotice.innerHTML = "🔐 আপনি <strong>" + esc(user.displayName) + "</strong> হিসেবে লগইন করেছেন। আপনি শুধুমাত্র আপনার নির্ধারিত বিষয়ের নম্বর এন্ট্রি করতে পারবেন।";
  } else {
    scopeNotice.classList.add("hidden");
    // Pull cloud-saved studio config if local has none yet
    if (!localStorage.getItem(MS_CFG_KEY)) {
      api("getStudioConfig").then(r => {
        if (r && r.config && Object.keys(r.config).length) {
          msConfig = Object.assign({}, MS_DEFAULT_CFG, r.config);
          localStorage.setItem(MS_CFG_KEY, JSON.stringify(msConfig));
          msSyncDesignerInputs();
        }
      }).catch(() => {});
    }
  }

  switchTerm("T2", true);
}

// ============================================================
// TERM SWITCHING & NAVIGATION
// ============================================================

function switchTerm(term, initialLoad = false) {
  currentTerm = term;
  const meta = TERM_META[term];

  document.querySelectorAll(".term-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.term === term);
  });
  document.getElementById("examName").textContent = meta.full;

  const pill = document.getElementById("activeTermBadge");
  pill.textContent = meta.pill;
  pill.classList.toggle("annual", term === "ANNUAL");

  const navMarks = document.getElementById("navMarksEntry");
  navMarks.classList.toggle("hidden", term === "ANNUAL");

  if (term === "ANNUAL" && currentPage === "marksEntry") {
    openPage("dashboard");
    return;
  }

  if (initialLoad) {
    openPage("dashboard");
  } else {
    refreshCurrentPage();
  }
}

function openPage(id, btn) {
  if (id === "marksEntry" && currentTerm === "ANNUAL") id = "dashboard";
  if (currentUser && currentUser.role !== "ADMIN") {
    const adminPages = ["marksheet", "studentsPage", "subjectsPage", "usersPage"];
    if (adminPages.indexOf(id) >= 0) id = "dashboard";
  }

  currentPage = id;
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  const target = document.getElementById(id);
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav-button").forEach(b => {
    b.classList.toggle("active", b.dataset.page === id);
  });

  const titles = {
    dashboard: TERM_META[currentTerm].short + " — Dashboard & Report",
    marksEntry: TERM_META[currentTerm].short + " — Marks Entry",
    masterResult: TERM_META[currentTerm].short + " — Master Result",
    rankPage: TERM_META[currentTerm].short + " — Class Rank List",
    marksheet: TERM_META[currentTerm].short + " — Marksheet Studio",
    studentsPage: "Student Management",
    subjectsPage: "Subject Management",
    usersPage: "Users, Access Control & Setup"
  };
  document.getElementById("pageTitle").textContent = titles[id] || "Result System";
  closeSidebar();
  refreshCurrentPage();
}

function refreshCurrentPage() {
  if (currentPage === "dashboard") loadDashboard();
  else if (currentPage === "marksEntry") resetMarksEntryView();
  else if (currentPage === "masterResult") loadMasterResult();
  else if (currentPage === "rankPage") {
    document.getElementById("rankPageTitle").textContent = TERM_META[currentTerm].short + " — Class Rank List";
    if (document.getElementById("rankClass").value) loadRankList();
    else document.getElementById("rankArea").innerHTML = '<p class="message">র‍্যাঙ্ক লিস্ট দেখতে প্রথমে Class নির্বাচন করুন।</p>';
  }
  else if (currentPage === "marksheet") {
    document.getElementById("marksheetCenterTitle").textContent = TERM_META[currentTerm].short + " — Marksheet & PDF Studio";
    msSyncDesignerInputs();
    if (msLoadedStudents.length) msLoadMarksheets();
  }
  else if (currentPage === "studentsPage") loadStudentList();
  else if (currentPage === "subjectsPage") loadSubjectList();
  else if (currentPage === "usersPage") loadUsersList();
}

function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("open");
  document.getElementById("overlay").classList.toggle("show");
}

function closeSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("overlay").classList.remove("show");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("show");
}

function fillAllClassDropdowns() {
  const withAll = ["resultClassFilter", "studentClassFilter", "subjectClassFilter"];
  const withSelect = ["classSelect", "rankClass", "msClassSelect"];
  const plain = ["addClass", "editClass", "subClass"];

  withAll.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '<option value="">All Classes</option>' +
      CLASSES.map(c => `<option value="${c}">${classLabelText(c)}</option>`).join("");
  });
  withSelect.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '<option value="">-- Select Class --</option>' +
      CLASSES.map(c => `<option value="${c}">${classLabelText(c)}</option>`).join("");
  });
  plain.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = CLASSES.map(c => `<option value="${c}">${classLabelText(c)}</option>`).join("");
  });

  const magScope = document.getElementById("magScopeSelect");
  if (magScope) {
    magScope.innerHTML = '<option value="ALL">Whole School (All Classes)</option>' +
      CLASSES.map(c => `<option value="${c}">${classLabelText(c)} Only</option>`).join("");
  }
}

function setDefaultPublishDates() {
  const today = getKolkataDateISO();
  ["rankPublishDate", "msPublishDate", "magReportDate"].forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.value) el.value = today;
  });
}

// ============================================================
// 1. DASHBOARD + FLEXIBLE SCHOOL-WIDE RANK LIST + MAGAZINE REPORT
// ============================================================

async function loadDashboard() {
  document.getElementById("dashTitle").textContent = TERM_META[currentTerm].full + " — Executive Summary";
  document.getElementById("dashCards").innerHTML = '<div class="loading">Loading dashboard...</div>';
  document.getElementById("classStats").innerHTML = '<div class="loading">Loading class stats...</div>';
  document.getElementById("schoolRankArea").innerHTML = '<div class="loading">Loading school-wide rank data...</div>';
  try {
    const [d, analytics] = await Promise.all([
      api("getDashboardData", { term: currentTerm }),
      api("getSchoolAnalyticsForWeb", { term: currentTerm })
    ]);
    schoolAnalyticsRows = analytics.rows || [];

    document.getElementById("dashCards").innerHTML = `
      <div class="stat"><div class="n">${d.totalStudents}</div><div class="l">Total Students Evaluated</div></div>
      <div class="stat"><div class="n" style="color:#15803d">${d.passedCount} (${d.passRate}%)</div><div class="l">Passed Students</div></div>
      <div class="stat"><div class="n" style="color:#dc2626">${d.failedCount}</div><div class="l">Failed / Needs Support</div></div>
      <div class="stat"><div class="n">${d.highestTotal} / ${d.highestFull}</div><div class="l">Highest Total (School Avg ${d.averagePercentage}%)</div></div>
    `;
    const rowsHtml = d.classStats.map(c => `
      <tr>
        <td class="left">${classLabelText(c.className)}</td>
        <td>${c.students}</td>
        <td><span class="badge badge-pass">${c.passed}</span></td>
        <td><span class="badge ${c.failed > 0 ? "badge-fail" : "badge-pass"}">${c.failed}</span></td>
        <td><strong>${c.passRate}%</strong></td>
        <td><strong>${c.averagePercentage}%</strong></td>
        <td>${c.highestTotal}</td>
      </tr>
    `).join("");
    document.getElementById("classStats").innerHTML = `
      <div class="table-wrapper">
        <table class="result-table">
          <thead><tr>
            <th>Class</th><th>Total Students</th><th>Passed</th><th>Failed</th>
            <th>Pass Rate</th><th>Avg %</th><th>Highest Total</th>
          </tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    renderSchoolWideRankList();
  } catch (err) {
    document.getElementById("dashCards").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

function buildSchoolRankCheckboxes() {
  const wrap = document.getElementById("schoolRankClassChecks");
  if (!wrap) return;
  wrap.innerHTML = CLASSES.map(c => `
    <label class="class-chip checked" id="srChip_${c}">
      <input type="checkbox" value="${c}" checked onchange="toggleSchoolRankClass('${c}', this.checked)">
      ${classLabelText(c)}
    </label>
  `).join("");
}

function toggleSchoolRankClass(cls, checked) {
  const chip = document.getElementById("srChip_" + cls);
  if (chip) chip.classList.toggle("checked", checked);
  if (checked && selectedSchoolRankClasses.indexOf(cls) < 0) selectedSchoolRankClasses.push(cls);
  if (!checked) selectedSchoolRankClasses = selectedSchoolRankClasses.filter(x => x !== cls);
  renderSchoolWideRankList();
}

function schoolRankPreset(mode) {
  if (mode === "KG") selectedSchoolRankClasses = ["LKG", "UKG"];
  else if (mode === "1to7") selectedSchoolRankClasses = ["1", "2", "3", "4", "5", "6", "7"];
  else selectedSchoolRankClasses = CLASSES.slice();

  CLASSES.forEach(c => {
    const on = selectedSchoolRankClasses.indexOf(c) >= 0;
    const chip = document.getElementById("srChip_" + c);
    if (chip) {
      chip.classList.toggle("checked", on);
      const inp = chip.querySelector("input");
      if (inp) inp.checked = on;
    }
  });
  renderSchoolWideRankList();
}

function computeCombinedDenseRank(rows) {
  const copy = rows.map(r => Object.assign({}, r));
  copy.sort((a, b) => (Number(b.percentage) - Number(a.percentage)) || (Number(b.total) - Number(a.total)) || a.roll - b.roll);
  let prevPct = null;
  let rank = 0;
  copy.forEach(item => {
    const p = Number(item.percentage);
    if (prevPct === null || p < prevPct) rank += 1;
    item.schoolRank = rank;
    prevPct = p;
  });
  return copy;
}

function renderSchoolWideRankList() {
  const area = document.getElementById("schoolRankArea");
  if (!area) return;
  if (!selectedSchoolRankClasses.length) {
    area.innerHTML = '<p class="message">কমপক্ষে একটি Class নির্বাচন করুন।</p>';
    return;
  }
  const subset = schoolAnalyticsRows.filter(r => selectedSchoolRankClasses.indexOf(r.className) >= 0);
  if (!subset.length) {
    area.innerHTML = '<p class="message">নির্বাচিত ক্লাসে কোনো ছাত্রছাত্রী নেই।</p>';
    return;
  }
  const ranked = computeCombinedDenseRank(subset);
  const html = ranked.map(r => `
    <tr>
      <td><strong>${r.schoolRank}</strong></td>
      <td>${esc(r.studentId)}</td>
      <td class="left">${esc(r.name)}</td>
      <td>${esc(r.className)}</td>
      <td>${r.roll}</td>
      <td><strong>${r.total}</strong> / ${r.fullMarks}</td>
      <td><strong>${r.percentage}%</strong></td>
      <td><strong>${esc(r.grade)}</strong></td>
      <td><span class="badge ${r.status === "Passed" ? "badge-pass" : "badge-fail"}">${esc(r.status)}</span></td>
    </tr>
  `).join("");

  area.innerHTML = `
    <div class="muted" style="margin-bottom:6px">Selected Classes: <strong>${selectedSchoolRankClasses.join(", ")}</strong> | Total Students: <strong>${ranked.length}</strong></div>
    <div class="table-wrapper" style="max-height:420px">
      <table class="result-table">
        <thead><tr>
          <th>School Rank</th><th>Student ID</th><th>Student Name</th><th>Class</th><th>Roll</th>
          <th>Total Marks</th><th>Percentage</th><th>Grade</th><th>Status</th>
        </tr></thead>
        <tbody>${html}</tbody>
      </table>
    </div>
  `;
}

function printSchoolRankList() {
  const subset = schoolAnalyticsRows.filter(r => selectedSchoolRankClasses.indexOf(r.className) >= 0);
  if (!subset.length) return alert("কোনো ছাত্রছাত্রী পাওয়া যায়নি।");
  const ranked = computeCombinedDenseRank(subset);
  const pubDate = msFormatDateDisplay(document.getElementById("magReportDate").value || getKolkataDateISO());
  const w = window.open("", "_blank");
  w.document.write(`
    <!DOCTYPE html><html><head><title>School-Wide Rank List</title>
    <style>
      body{font-family:Arial,sans-serif;padding:18px;color:#000}
      h2,h3,p{text-align:center;margin:3px 0}
      table{width:100%;border-collapse:collapse;margin-top:12px;font-size:11.5px}
      th,td{border:1px solid #000;padding:4px 6px;text-align:center}
      th{background:#f1f5f9}
      td.l{text-align:left;font-weight:700}
      @page{size:A4 portrait;margin:10mm}
    </style></head><body>
    <h2>${esc(msConfig.schoolName)}</h2>
    <h3>${esc(TERM_META[currentTerm].full)} — COMBINED SCHOOL RANK LIST</h3>
    <p>Classes: ${esc(selectedSchoolRankClasses.join(", "))} | Date: ${esc(pubDate)}</p>
    <table><thead><tr>
      <th>RANK</th><th>STUDENT ID</th><th>STUDENT NAME</th><th>CLASS</th><th>ROLL</th>
      <th>TOTAL</th><th>FULL</th><th>%</th><th>GRADE</th>
    </tr></thead><tbody>
    ${ranked.map(r => `<tr>
      <td><strong>${r.schoolRank}</strong></td><td>${esc(r.studentId)}</td><td class="l">${esc(r.name)}</td>
      <td>${esc(r.className)}</td><td>${r.roll}</td><td><strong>${r.total}</strong></td>
      <td>${r.fullMarks}</td><td>${r.percentage}%</td><td><strong>${esc(r.grade)}</strong></td>
    </tr>`).join("")}
    </tbody></table>
    <script>window.onload=function(){window.print();}<\/script>
    </body></html>
  `);
  w.document.close();
}

// ============================================================
// WORLD-CLASS MAGAZINE ACADEMIC PERFORMANCE REPORT (FIXED A4 PAGES)
// ============================================================

function destroyMagCharts() {
  magCharts.forEach(c => { try { c.destroy(); } catch (e) {} });
  magCharts = [];
}

function generateMagazineReport() {
  if (!schoolAnalyticsRows.length) {
    return showMsg("magStatusMsg", "ডেটা এখনো লোড হয়নি। অনুগ্রহ করে একটু অপেক্ষা করুন।", "error");
  }
  const scope = document.getElementById("magScopeSelect").value;
  const titleText = document.getElementById("magReportTitle").value.trim() || "ACADEMIC PERFORMANCE REPORT";
  const dateText = msFormatDateDisplay(document.getElementById("magReportDate").value || getKolkataDateISO());
  const principalNote = document.getElementById("magPrincipalNote").value.trim();

  const rows = scope === "ALL"
    ? schoolAnalyticsRows.slice()
    : schoolAnalyticsRows.filter(r => r.className === scope);

  if (!rows.length) {
    return showMsg("magStatusMsg", "এই Scope-এ কোনো ছাত্রছাত্রী নেই।", "error");
  }

  destroyMagCharts();

  const scopeLabel = scope === "ALL" ? "Whole School (LKG to Class 7)" : classLabelText(scope);
  const totalStu = rows.length;
  const passed = rows.filter(r => r.status === "Passed").length;
  const failed = totalStu - passed;
  const passRate = totalStu ? ((passed / totalStu) * 100).toFixed(1) : "0.0";
  const avgPct = totalStu ? (rows.reduce((s, r) => s + Number(r.percentage || 0), 0) / totalStu).toFixed(2) : "0.00";
  const ranked = computeCombinedDenseRank(rows);
  const topStudent = ranked[0];

  // Grade Distribution
  const gradeOrder = ["AA", "A+", "A", "B+", "B", "C", "D"];
  const gradeCounts = { "AA": 0, "A+": 0, "A": 0, "B+": 0, "B": 0, "C": 0, "D": 0 };
  rows.forEach(r => { if (gradeCounts[r.grade] !== undefined) gradeCounts[r.grade]++; });

  // Class-wise stats (for Whole School)
  const clsStats = CLASSES.map(cn => {
    const cr = rows.filter(r => r.className === cn);
    if (!cr.length) return null;
    const pCnt = cr.filter(r => r.status === "Passed").length;
    const aPct = cr.reduce((s, r) => s + Number(r.percentage || 0), 0) / cr.length;
    const high = Math.max(...cr.map(r => Number(r.percentage || 0)));
    return { className: cn, count: cr.length, passed: pCnt, failed: cr.length - pCnt, passRate: ((pCnt / cr.length) * 100).toFixed(1), avgPct: Number(aPct.toFixed(1)), highPct: high.toFixed(1) };
  }).filter(Boolean);

  // Subject-wise stats
  const subMap = {};
  rows.forEach(r => {
    (r.subjects || []).forEach(s => {
      if (!subMap[s.subject]) subMap[s.subject] = { subject: s.subject, pctSum: 0, count: 0, pass: 0, high: 0 };
      const p = s.fullMarks > 0 ? (Number(s.marks || 0) / s.fullMarks) * 100 : 0;
      subMap[s.subject].pctSum += p;
      subMap[s.subject].count += 1;
      if (p >= 25) subMap[s.subject].pass += 1;
      if (p > subMap[s.subject].high) subMap[s.subject].high = p;
    });
  });
  const subStats = Object.values(subMap).map(x => ({
    subject: x.subject,
    avgPct: Number((x.pctSum / x.count).toFixed(1)),
    passRate: Number(((x.pass / x.count) * 100).toFixed(1)),
    highPct: Number(x.high.toFixed(1)),
    count: x.count
  })).sort((a, b) => b.avgPct - a.avgPct);

  const strongestSubs = subStats.slice(0, 3);
  const weakestSubs = subStats.slice(-3).reverse();

  // Top 10 Performers
  const top10 = ranked.slice(0, 10);

  // Students Needing Special Attention (lowest 12 or < 45%)
  const attentionCandidates = ranked.slice().reverse().filter(r => Number(r.percentage) < 45);
  const remedialList = (attentionCandidates.length ? attentionCandidates : ranked.slice(-10).reverse()).slice(0, 12).map(r => {
    const weakSubNames = (r.subjects || [])
      .map(s => ({ name: s.subject, pct: s.fullMarks > 0 ? (Number(s.marks || 0) / s.fullMarks) * 100 : 0 }))
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 2)
      .map(x => `${x.name} (${x.pct.toFixed(0)}%)`)
      .join(", ");
    return Object.assign({}, r, { weakSubNames });
  });

  const rightSigImgHtml = msRightSigUrl
    ? `<img src="${msRightSigUrl}" alt="Signature" style="max-height:44px;max-width:150px;object-fit:contain;display:block;margin:0 auto 2px">`
    : `<div style="height:28px"></div>`;

  const wrap = document.getElementById("magReportWrap");
  wrap.innerHTML = `
    <!-- ==================== MAGAZINE PAGE 1: EXECUTIVE OVERVIEW ==================== -->
    <div class="mag-page">
      <div class="mag-banner">
        <img src="${msLogoUrl}" alt="Logo" crossorigin="anonymous">
        <div class="mag-banner-text">
          <div class="mag-eyebrow">${esc(msConfig.schoolName)}</div>
          <div class="mag-title">${esc(titleText)}</div>
          <div class="mag-sub">${esc(TERM_META[currentTerm].full)} &nbsp;|&nbsp; Scope: ${esc(scopeLabel)} &nbsp;|&nbsp; Date: ${esc(dateText)}</div>
        </div>
      </div>

      <div class="mag-kpi-grid">
        <div class="mag-kpi"><div class="v">${totalStu}</div><div class="k">Total Students</div></div>
        <div class="mag-kpi green"><div class="v">${passRate}%</div><div class="k">Pass Rate (${passed}/${totalStu})</div></div>
        <div class="mag-kpi amber"><div class="v">${avgPct}%</div><div class="k">Overall Average</div></div>
        <div class="mag-kpi purple"><div class="v">${topStudent ? topStudent.percentage + "%" : "—"}</div><div class="k">Highest Score (${topStudent ? esc(topStudent.grade) : ""})</div></div>
      </div>

      <div class="mag-section-head">1. Visual Performance Dashboard</div>
      <div class="mag-chart-row">
        <div class="mag-chart-card">
          <h4>${scope === "ALL" ? "Class-wise Average Percentage (%)" : "Subject-wise Average Percentage (%)"}</h4>
          <div class="mag-chart-box"><canvas id="magChartMain"></canvas></div>
        </div>
        <div class="mag-chart-card">
          <h4>Grade Distribution (AA to D)</h4>
          <div class="mag-chart-box"><canvas id="magChartGrade"></canvas></div>
        </div>
      </div>

      <div class="mag-section-head">2. ${scope === "ALL" ? "Class-wise Performance Breakdown" : "Grade-wise Student Distribution"}</div>
      ${scope === "ALL" ? `
        <table class="mag-table">
          <thead><tr><th>Class</th><th>Students</th><th>Passed</th><th>Failed</th><th>Pass Rate</th><th>Average %</th><th>Highest %</th></tr></thead>
          <tbody>
            ${clsStats.map(c => `<tr>
              <td class="tl">${classLabelText(c.className)}</td><td>${c.count}</td><td>${c.passed}</td><td>${c.failed}</td>
              <td><strong>${c.passRate}%</strong></td><td><strong>${c.avgPct}%</strong></td><td>${c.highPct}%</td>
            </tr>`).join("")}
          </tbody>
        </table>
      ` : `
        <table class="mag-table">
          <thead><tr><th>Grade</th><th>AA (90-100%)</th><th>A+ (80-89%)</th><th>A (60-79%)</th><th>B+ (45-59%)</th><th>B (35-44%)</th><th>C (25-34%)</th><th>D (&lt;25%)</th></tr></thead>
          <tbody><tr>
            <td class="tl">Students</td>
            ${gradeOrder.map(g => `<td><strong>${gradeCounts[g]}</strong></td>`).join("")}
          </tr></tbody>
        </table>
      `}

      <div class="mag-callout">
        <strong>Executive Highlight:</strong> Out of <strong>${totalStu}</strong> students evaluated in ${esc(scopeLabel)},
        <strong>${passed}</strong> passed (${passRate}% pass rate) with an overall average of <strong>${avgPct}%</strong>.
        Top academic grades (AA &amp; A+) were achieved by <strong>${gradeCounts["AA"] + gradeCounts["A+"]}</strong> students.
        ${topStudent ? `Highest achiever: <strong>${esc(topStudent.name)}</strong> (${classLabelText(topStudent.className)}, ${topStudent.total}/${topStudent.fullMarks} — ${topStudent.percentage}%).` : ""}
      </div>

      <div class="mag-page-footer">
        <span>${esc(msConfig.schoolName)}</span>
        <span>Page 1 of 3 — Executive Overview</span>
      </div>
    </div>

    <!-- ==================== MAGAZINE PAGE 2: SUBJECT ANALYSIS & HONOR ROLL ==================== -->
    <div class="mag-page">
      <div class="mag-section-head" style="margin-top:0">3. Subject-wise Academic Strength &amp; Weakness Analysis</div>
      <div class="mag-chart-card" style="margin-bottom:10px">
        <h4>Subject-wise Average Score (%) — Ranked Highest to Lowest</h4>
        <div class="mag-chart-box" style="height:155px"><canvas id="magChartSubject"></canvas></div>
      </div>

      <table class="mag-table">
        <thead><tr><th>Subject</th><th>Students</th><th>Average %</th><th>Highest %</th><th>Pass Rate</th><th>Academic Status</th></tr></thead>
        <tbody>
          ${subStats.slice(0, 10).map(s => `<tr>
            <td class="tl">${esc(s.subject)}</td><td>${s.count}</td><td><strong>${s.avgPct}%</strong></td>
            <td>${s.highPct}%</td><td>${s.passRate}%</td>
            <td>${s.avgPct >= 70 ? "Strong" : (s.avgPct >= 50 ? "Satisfactory" : "Needs Focus")}</td>
          </tr>`).join("")}
        </tbody>
      </table>

      <div class="mag-section-head">4. Top Performers — Academic Honor Roll (Top ${top10.length})</div>
      <table class="mag-table">
        <thead><tr><th>Rank</th><th>Student ID</th><th>Student Name</th><th>Class</th><th>Total</th><th>Percentage</th><th>Grade</th></tr></thead>
        <tbody>
          ${top10.map(r => `<tr>
            <td><strong>#${r.schoolRank}</strong></td><td>${esc(r.studentId)}</td><td class="tl">${esc(r.name)}</td>
            <td>${esc(r.className)}</td><td>${r.total} / ${r.fullMarks}</td><td><strong>${r.percentage}%</strong></td><td><strong>${esc(r.grade)}</strong></td>
          </tr>`).join("")}
        </tbody>
      </table>

      <div class="mag-page-footer">
        <span>${esc(msConfig.schoolName)}</span>
        <span>Page 2 of 3 — Subject Analysis &amp; Honor Roll</span>
      </div>
    </div>

    <!-- ==================== MAGAZINE PAGE 3: REMEDIAL FOCUS & RECOMMENDATIONS ==================== -->
    <div class="mag-page">
      <div class="mag-section-head" style="margin-top:0">5. Students Needing Special Attention &amp; Remedial Support</div>
      <p style="font-size:10.5px;color:#475569;margin:0 0 8px">Students scoring below 45% (or lowest performers in this cohort) with their two weakest subjects identified for targeted coaching:</p>
      <table class="mag-table">
        <thead><tr><th>ID</th><th>Student Name</th><th>Class</th><th>Total</th><th>%</th><th>Grade</th><th>Weakest Subjects (Focus Areas)</th></tr></thead>
        <tbody>
          ${remedialList.map(r => `<tr>
            <td>${esc(r.studentId)}</td><td class="tl">${esc(r.name)}</td><td>${esc(r.className)}</td>
            <td>${r.total}/${r.fullMarks}</td><td><strong>${r.percentage}%</strong></td><td><strong>${esc(r.grade)}</strong></td>
            <td class="tl" style="color:#b91c1c">${esc(r.weakSubNames)}</td>
          </tr>`).join("")}
        </tbody>
      </table>

      <div class="mag-section-head">6. Actionable Subject-wise Recommendations</div>
      <div class="mag-callout">
        <strong>Strongest Performing Subjects:</strong> ${strongestSubs.map(s => `${esc(s.subject)} (${s.avgPct}%)`).join(", ") || "—"}. Maintain current teaching rigor and encourage top students for scholarship/olympiad readiness.
      </div>
      <div class="mag-callout warn">
        <strong>Priority Focus Subjects:</strong> ${weakestSubs.map(s => `${esc(s.subject)} (${s.avgPct}%)`).join(", ") || "—"}. Recommended actions: weekly remedial practice sheets, small-group revision for students below 45%, and monthly parent-teacher progress reviews.
      </div>

      <div class="mag-section-head">7. Headmaster / Principal's Remarks</div>
      <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px 14px;background:#f8fafc;font-size:11px;line-height:1.5;min-height:56px">
        ${esc(principalNote)}
      </div>

      <div style="margin-top:auto;padding-top:18px;display:flex;justify-content:space-between;align-items:flex-end">
        <div style="font-size:11px">
          <strong>Report Published:</strong> ${esc(dateText)}<br>
          <span style="color:#64748b">${esc(msConfig.address)}</span>
        </div>
        <div style="text-align:center;min-width:170px">
          ${rightSigImgHtml}
          <div style="border-top:1.5px solid #0f172a;padding-top:4px;font-size:11.5px;font-weight:700">${esc(msConfig.rightSig)}</div>
        </div>
      </div>

      <div class="mag-page-footer" style="margin-top:12px">
        <span>${esc(msConfig.schoolName)}</span>
        <span>Page 3 of 3 — Remedial Action Plan &amp; Sign-off</span>
      </div>
    </div>
  `;

  document.getElementById("magPreviewContainer").classList.remove("hidden");
  document.getElementById("magPrintBtn").disabled = false;

  // Render crisp Chart.js charts (animation: false so instant PDF print is razor-sharp)
  if (typeof Chart !== "undefined") {
    const mainLabels = scope === "ALL" ? clsStats.map(c => classLabelText(c.className)) : subStats.map(s => s.subject);
    const mainData = scope === "ALL" ? clsStats.map(c => c.avgPct) : subStats.map(s => s.avgPct);

    magCharts.push(new Chart(document.getElementById("magChartMain"), {
      type: "bar",
      data: {
        labels: mainLabels,
        datasets: [{ label: "Average %", data: mainData, backgroundColor: "#2563eb", borderRadius: 4 }]
      },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, max: 100, ticks: { font: { size: 10 } } }, x: { ticks: { font: { size: 9.5 } } } }
      }
    }));

    magCharts.push(new Chart(document.getElementById("magChartGrade"), {
      type: "doughnut",
      data: {
        labels: gradeOrder,
        datasets: [{
          data: gradeOrder.map(g => gradeCounts[g]),
          backgroundColor: ["#059669", "#10b981", "#2563eb", "#60a5fa", "#f59e0b", "#f97316", "#dc2626"]
        }]
      },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: "right", labels: { boxWidth: 10, font: { size: 9.5 } } } }
      }
    }));

    const subSlice = subStats.slice(0, 12);
    magCharts.push(new Chart(document.getElementById("magChartSubject"), {
      type: "bar",
      data: {
        labels: subSlice.map(s => s.subject),
        datasets: [{
          label: "Avg %",
          data: subSlice.map(s => s.avgPct),
          backgroundColor: subSlice.map(s => s.avgPct >= 70 ? "#059669" : (s.avgPct >= 50 ? "#2563eb" : "#d97706")),
          borderRadius: 4
        }]
      },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, max: 100, ticks: { font: { size: 9.5 } } }, x: { ticks: { font: { size: 9 } } } }
      }
    }));
  }

  showMsg("magStatusMsg", `✓ 3-পেজের Magazine Academic Performance Report (${esc(scopeLabel)}) প্রস্তুত! এখন <strong>🖨️ Print / Save Magazine PDF</strong> বাটনে ক্লিক করুন।`, "success");
}

function printMagazineReport() {
  document.body.classList.add("print-magazine");
  const cleanup = () => document.body.classList.remove("print-magazine");
  window.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(() => { window.print(); }, 120);
}

// ============================================================
// 2. MARKS ENTRY (TERM-AWARE + SUBJECT LOCKED FOR TEACHERS)
// ============================================================

function resetMarksEntryView() {
  document.getElementById("marksEntryTitle").textContent = TERM_META[currentTerm].full + " — Marks Entry";
  document.getElementById("subjectSelect").innerHTML = '<option value="">-- Select Subject --</option>';
  document.getElementById("students").innerHTML = '<p class="message">প্রথমে Class এবং Subject নির্বাচন করুন।</p>';
  document.getElementById("marksFullInfo").textContent = "";
  document.getElementById("submitButton").disabled = true;
  showMsg("message", "", "message");
  if (document.getElementById("classSelect").value) {
    classChanged();
  }
}

async function classChanged() {
  const cls = document.getElementById("classSelect").value;
  const subSel = document.getElementById("subjectSelect");
  subSel.innerHTML = '<option value="">Loading...</option>';
  document.getElementById("students").innerHTML = '<p class="message">Subject নির্বাচন করুন।</p>';
  document.getElementById("submitButton").disabled = true;
  document.getElementById("marksFullInfo").textContent = "";
  if (!cls) {
    subSel.innerHTML = '<option value="">-- Select Subject --</option>';
    return;
  }
  try {
    const subs = await api("getSubjects", { className: cls, forMarksEntry: true, term: currentTerm });
    if (!subs.length) {
      subSel.innerHTML = '<option value="">এই ক্লাসে আপনার নির্ধারিত কোনো বিষয় নেই</option>';
      return;
    }
    subSel.innerHTML = '<option value="">-- Select Subject --</option>' +
      subs.map(s => `<option value="${esc(s.subject)}">${esc(s.subject)} (${s.subjectType === "Core" ? "Main" : "Optional"})</option>`).join("");
    if (subs.length === 1) {
      subSel.value = subs[0].subject;
      subjectChanged();
    }
  } catch (err) {
    showMsg("message", esc(err.message), "error");
  }
}

async function subjectChanged() {
  const cls = document.getElementById("classSelect").value;
  const sub = document.getElementById("subjectSelect").value;
  const area = document.getElementById("students");
  const btn = document.getElementById("submitButton");
  btn.disabled = true;
  showMsg("message", "", "message");
  if (!cls || !sub) {
    area.innerHTML = '<p class="message">প্রথমে Class এবং Subject নির্বাচন করুন।</p>';
    return;
  }
  area.innerHTML = '<div class="loading">ছাত্রছাত্রীর তালিকা লোড হচ্ছে...</div>';
  try {
    const res = await api("getMarksForEntry", { term: currentTerm, className: cls, subject: sub });
    currentMarksEntryData = res;
    document.getElementById("teacherInput").value = res.teacher || (currentUser ? currentUser.displayName : "");
    document.getElementById("marksFullInfo").innerHTML =
      `Full Marks: <strong>${res.fullMarks}</strong> | Type: <span class="badge ${res.subjectType === "Core" ? "badge-core" : "badge-opt"}">${res.subjectType === "Core" ? "Main" : "Optional"}</span> | Total Students: <strong>${res.students.length}</strong>`;

    if (!res.students.length) {
      area.innerHTML = '<p class="message">এই ক্লাসে কোনো ছাত্রছাত্রী নেই।</p>';
      return;
    }
    area.innerHTML = res.students.map(s => `
      <div class="student-row">
        <div class="roll">#${s.roll}</div>
        <div class="sid">${esc(s.studentId)}</div>
        <div class="name">${esc(s.name)}</div>
        <input class="marks" type="number" min="0" max="${res.fullMarks}" step="0.5"
          data-sid="${esc(s.studentId)}" value="${s.marks !== "" ? esc(s.marks) : ""}"
          placeholder="0-${res.fullMarks}">
      </div>
    `).join("");
    btn.disabled = false;
  } catch (err) {
    area.innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

async function submitMarks() {
  if (!currentMarksEntryData) return;
  const cls = currentMarksEntryData.className;
  const sub = currentMarksEntryData.subject;
  const fm = currentMarksEntryData.fullMarks;
  const teacher = document.getElementById("teacherInput").value.trim();

  const inputs = Array.from(document.querySelectorAll("#students input.marks"));
  const marks = [];
  for (let i = 0; i < inputs.length; i++) {
    const el = inputs[i];
    const sid = el.dataset.sid;
    const raw = el.value.trim();
    if (raw !== "") {
      const n = Number(raw);
      if (isNaN(n) || n < 0 || n > fm) {
        showMsg("message", `Student ${sid}-এর নম্বর 0 থেকে ${fm}-এর মধ্যে হতে হবে।`, "error");
        el.focus();
        return;
      }
      marks.push({ studentId: sid, marks: n });
    } else {
      marks.push({ studentId: sid, marks: "" });
    }
  }

  const btn = document.getElementById("submitButton");
  btn.disabled = true;
  showMsg("message", "নম্বর Save হচ্ছে এবং Result আপডেট হচ্ছে...", "message");
  try {
    const res = await api("saveMarks", { term: currentTerm, className: cls, subject: sub, teacher, marks });
    showMsg("message", "✓ " + esc(res.message), "success");
  } catch (err) {
    showMsg("message", esc(err.message), "error");
  } finally {
    btn.disabled = false;
  }
}

// ============================================================
// 3. MASTER RESULT (T1, T2, T3, ANNUAL — ZERO PENDING)
// ============================================================

async function loadMasterResult() {
  document.getElementById("masterResultTitle").textContent = TERM_META[currentTerm].full + " — Master Result";
  document.getElementById("studentDetail").classList.remove("show");
  const cls = document.getElementById("resultClassFilter").value;
  document.getElementById("masterResultArea").innerHTML = '<div class="loading">Master Result লোড হচ্ছে...</div>';
  try {
    const res = await api("getMasterResultForWeb", { term: currentTerm, className: cls });
    masterResultCache = res.rows || [];
    filterMasterResult();
  } catch (err) {
    document.getElementById("masterResultArea").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

function filterMasterResult() {
  const q = document.getElementById("resultSearch").value.trim().toLowerCase();
  const rows = q
    ? masterResultCache.filter(r =>
        r.studentId.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        String(r.roll).includes(q))
    : masterResultCache;
  renderMasterResultTable(rows);
}

function renderMasterResultTable(rows) {
  if (!rows.length) {
    document.getElementById("masterResultArea").innerHTML = '<p class="message">কোনো ফলাফল পাওয়া যায়নি।</p>';
    return;
  }
  const html = rows.map(r => {
    const statusCls = r.status === "Passed" ? "badge-pass" : "badge-fail";
    return `
      <tr onclick="showStudentDetail('${esc(r.studentId)}')" style="cursor:pointer">
        <td>${esc(r.studentId)}</td>
        <td>${r.roll}</td>
        <td class="left">${esc(r.name)}</td>
        <td>${esc(r.className)}</td>
        <td><strong>${r.total}</strong></td>
        <td>${r.fullMarks}</td>
        <td>${r.percentage}%</td>
        <td><strong>${esc(r.grade)}</strong></td>
        <td><span class="badge ${statusCls}">${esc(r.status)}</span></td>
        <td><strong>${esc(r.rank)}</strong></td>
      </tr>
    `;
  }).join("");

  document.getElementById("masterResultArea").innerHTML = `
    <div class="table-wrapper">
      <table class="result-table">
        <thead><tr>
          <th>Student ID</th><th>Roll</th><th>Student Name</th><th>Class</th>
          <th>Total (Main)</th><th>Full Marks</th><th>Percentage</th><th>Grade</th><th>Status</th><th>Rank</th>
        </tr></thead>
        <tbody>${html}</tbody>
      </table>
    </div>
    <p class="muted" style="margin-top:8px">যেকোনো ছাত্রছাত্রীর নামের ওপর ক্লিক করলে Subject-wise বিস্তারিত নম্বর দেখা যাবে।</p>
  `;
}

function showStudentDetail(sid) {
  const stu = masterResultCache.find(r => r.studentId === sid);
  if (!stu) return;
  const isAnnual = currentTerm === "ANNUAL";
  const isAdmin = currentUser && currentUser.role === "ADMIN";

  document.getElementById("detailHeader").textContent =
    `${stu.name} (${stu.studentId} | Class ${stu.className} | Roll ${stu.roll}) — ${TERM_META[currentTerm].short}`;

  let subTable = "";
  if (isAnnual) {
    subTable = `
      <div class="table-wrapper"><table class="result-table" style="min-width:520px">
        <thead><tr><th>Main Subject</th><th>1st Term (50)</th><th>2nd Term (50)</th><th>Final (100)</th><th>Annual (200)</th><th>Grade</th></tr></thead>
        <tbody>
          ${stu.subjects.map(s => `
            <tr>
              <td class="left">${esc(s.subject)}</td>
              <td>${fmtMark(s.t1Marks, s.t1Full, s.t1Missing)}</td>
              <td>${fmtMark(s.t2Marks, s.t2Full, s.t2Missing)}</td>
              <td>${fmtMark(s.t3Marks, s.t3Full, s.t3Missing)}</td>
              <td><strong>${s.marks}</strong></td>
              <td><strong>${esc(s.grade)}</strong></td>
            </tr>`).join("")}
          <tr style="background:#f1f5f9;font-weight:700">
            <td class="left">TOTAL MARKS</td>
            <td>${stu.t1Total}</td><td>${stu.t2Total}</td><td>${stu.t3Total}</td><td>${stu.total}</td><td>${esc(stu.grade)}</td>
          </tr>
        </tbody>
      </table></div>
    `;
  } else {
    subTable = `
      <div class="table-wrapper"><table class="result-table" style="min-width:420px">
        <thead><tr><th>Main Subject</th><th>Full Marks</th><th>Obtained Marks</th><th>Grade</th></tr></thead>
        <tbody>
          ${stu.subjects.map(s => `
            <tr>
              <td class="left">${esc(s.subject)}</td>
              <td>${s.fullMarks}</td>
              <td><strong>${fmtMark(s.marks, s.fullMarks, s.isMissing)}</strong></td>
              <td><strong>${esc(s.grade)}</strong></td>
            </tr>`).join("")}
          <tr style="background:#f1f5f9;font-weight:700">
            <td class="left">TOTAL MARKS</td><td>${stu.fullMarks}</td><td>${stu.total}</td><td>${esc(stu.grade)}</td>
          </tr>
        </tbody>
      </table></div>
    `;
  }

  let optHtml = "";
  if (stu.optionalSubjects && stu.optionalSubjects.length) {
    optHtml = `
      <div style="margin-top:12px">
        <strong>Optional Subjects (Total ও Rank-এ যোগ হয় না):</strong>
        <div class="table-wrapper" style="margin-top:6px"><table class="result-table" style="min-width:420px">
          <thead><tr><th>Optional Subject</th><th>Full Marks</th><th>Obtained</th><th>Grade</th></tr></thead>
          <tbody>${stu.optionalSubjects.map(s => `
            <tr><td class="left">${esc(s.subject)}</td><td>${s.fullMarks}</td><td>${fmtMark(s.marks, s.fullMarks, s.isMissing)}</td><td>${esc(s.grade)}</td></tr>
          `).join("")}</tbody>
        </table></div>
      </div>
    `;
  }

  const editBtn = (isAdmin && !isAnnual)
    ? `<div class="actions"><button class="primary" onclick="openEditStudentMarks('${esc(stu.studentId)}')">✏️ Edit ${TERM_META[currentTerm].short} Marks</button></div>`
    : "";

  document.getElementById("detailBody").innerHTML = subTable + optHtml + editBtn;
  document.getElementById("studentDetail").classList.add("show");
  document.getElementById("studentDetail").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function openEditStudentMarks(sid) {
  editingStudentIdForMarks = sid;
  document.getElementById("marksModal").classList.add("show");
  document.getElementById("marksEditBody").innerHTML = '<div class="loading">Loading marks...</div>';
  showMsg("marksEditMessage", "", "message");
  try {
    const res = await api("getStudentMarksForEdit", { term: currentTerm, studentId: sid });
    document.getElementById("marksModalTitle").textContent =
      `Edit ${TERM_META[currentTerm].short} Marks — ${res.student.name} (${res.student.studentId})`;
    document.getElementById("marksEditBody").innerHTML = res.subjects.map(s => `
      <div class="student-row">
        <div class="name">${esc(s.subject)} <span class="badge ${s.subjectType === "Core" ? "badge-core" : "badge-opt"}">${s.subjectType === "Core" ? "Main" : "Optional"}</span></div>
        <div style="font-size:12px;color:#6b7280">Max ${s.fullMarks}</div>
        <input class="marks edit-stu-mark" type="number" min="0" max="${s.fullMarks}" step="0.5"
          data-sub="${esc(s.subject)}" data-fm="${s.fullMarks}" value="${s.marks !== "" ? esc(s.marks) : ""}">
      </div>
    `).join("");
  } catch (err) {
    document.getElementById("marksEditBody").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

async function saveStudentMarks() {
  const inputs = Array.from(document.querySelectorAll(".edit-stu-mark"));
  const marks = {};
  for (let i = 0; i < inputs.length; i++) {
    const el = inputs[i];
    const sub = el.dataset.sub;
    const fm = Number(el.dataset.fm);
    const raw = el.value.trim();
    if (raw !== "") {
      const n = Number(raw);
      if (isNaN(n) || n < 0 || n > fm) {
        showMsg("marksEditMessage", `${sub}-এর নম্বর 0 থেকে ${fm}-এর মধ্যে হতে হবে।`, "error");
        return;
      }
      marks[sub] = n;
    } else {
      marks[sub] = "";
    }
  }
  showMsg("marksEditMessage", "আপডেট হচ্ছে...", "message");
  try {
    const res = await api("updateStudentMarks", { term: currentTerm, studentId: editingStudentIdForMarks, marks });
    showMsg("marksEditMessage", "✓ " + esc(res.message), "success");
    setTimeout(() => { closeModal("marksModal"); loadMasterResult(); }, 700);
  } catch (err) {
    showMsg("marksEditMessage", esc(err.message), "error");
  }
}

// ============================================================
// 4. CLASS RANK LIST & FULL-PAGE RANK LIST PDF (DENSE RANK)
// ============================================================

async function loadRankList() {
  const cls = document.getElementById("rankClass").value;
  if (!cls) {
    document.getElementById("rankArea").innerHTML = '<p class="message">প্রথমে Class নির্বাচন করুন।</p>';
    return;
  }
  document.getElementById("rankArea").innerHTML = '<div class="loading">Rank List লোড হচ্ছে...</div>';
  try {
    const res = await api("getRankListForWeb", { term: currentTerm, className: cls });
    const rows = res.rows || [];
    if (!rows.length) {
      document.getElementById("rankArea").innerHTML = '<p class="message">এই ক্লাসে কোনো ছাত্রছাত্রী নেই।</p>';
      return;
    }
    const html = rows.map(r => `
      <tr>
        <td><strong>${esc(r.rank)}</strong></td>
        <td>${esc(r.studentId)}</td>
        <td>${r.roll}</td>
        <td class="left">${esc(r.name)}</td>
        <td>${esc(r.className)}</td>
        <td><strong>${r.total}</strong></td>
        <td>${r.fullMarks}</td>
        <td>${r.percentage}%</td>
        <td><strong>${esc(r.grade)}</strong></td>
      </tr>
    `).join("");
    document.getElementById("rankArea").innerHTML = `
      <div class="table-wrapper"><table class="result-table">
        <thead><tr><th>Rank</th><th>Student ID</th><th>Roll</th><th>Student Name</th><th>Class</th><th>Total</th><th>Full Marks</th><th>Percentage</th><th>Grade</th></tr></thead>
        <tbody>${html}</tbody>
      </table></div>
    `;
  } catch (err) {
    document.getElementById("rankArea").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

async function generateRankPDF() {
  const cls = document.getElementById("rankClass").value;
  const pubDate = document.getElementById("rankPublishDate").value;
  if (!cls) return showMsg("rankPdfMessage", "প্রথমে Class নির্বাচন করুন।", "error");
  if (!pubDate) return showMsg("rankPdfMessage", "Result Publish Date দিন।", "error");
  showMsg("rankPdfMessage", "Full-Page Rank List PDF তৈরি হচ্ছে...", "message");
  try {
    const res = await api("generateRankListPDF", { term: currentTerm, className: cls, publishDate: pubDate });
    showMsg("rankPdfMessage", `✓ PDF তৈরি হয়েছে: <a href="${esc(res.downloadUrl)}" target="_blank">Download ${esc(res.fileName)}</a>`, "success");
  } catch (err) {
    showMsg("rankPdfMessage", esc(err.message), "error");
  }
}

// ============================================================
// 5. MARKSHEET PRO STUDIO (V3 — PERSISTENT, CURVED TITLE, FULL LAYOUT, DIGITAL SIGS)
// ============================================================

const MS_CFG_KEY = "rfzges_ms_studio_cfg_v3";
const MS_LOGO_KEY = "rfzges_ms_studio_logo_v1";
const MS_SIG_L_KEY = "rfzges_ms_studio_sig_left_v1";
const MS_SIG_R_KEY = "rfzges_ms_studio_sig_right_v1";
const DEFAULT_DRIVE_LOGO = "https://drive.google.com/thumbnail?id=1ytKJFi8EoqkQdm1Qm8ODOBEAr726CkgH&sz=w256";

const MS_DEFAULT_CFG = {
  // Header & Colors
  titleMode: "normal",
  borderStyle: "stripe",
  bgColor: "#ffffff",
  schoolColor: "#111827",
  titleColor: "#1d4ed8",
  schoolFont: 27,
  curveArc: 55,
  titleSpacing: 0.5,
  titleY: 0,
  wmOpacity: 12,
  logoSize: 62,
  // Editable Texts & Labels
  schoolName: "RANGAIPUR FATEMATUZ ZOHRA GIRLS EDUCATION SOCIETY",
  address: "VILL- RANGAIPUR, P.O- B. DAULATPUR, HARISHCHANDRAPUR, MALDA, PIN- 732125",
  diseReg: "SCHOOL DISE CODE :- 19060210303   REG. NO.:- S/1L/34608",
  mobile: "Mobile No:- 7001827908, 9733570608, 7076286055",
  docTitle: "",
  examSubtitle: "",
  marksFormat: "obtained", // "obtained" | "slash"
  lblSubject: "MAIN SUBJECT",
  lblT1: "1ST TERM (50)",
  lblT2: "2ND TERM (50)",
  lblT3: "FINAL (100)",
  lblAnnual: "ANNUAL (200)",
  lblGrade: "GRADE",
  lblTotalRow: "TOTAL MARKS",
  lblOptHead: "OPTIONAL / EXTRA SUBJECTS (NOT INCLUDED IN MAIN TOTAL, PERCENTAGE OR RANK)",
  // Signatures & Toggles
  leftSig: "Exam Controller",
  rightSig: "Signature of the Headmaster",
  showLeftSig: true,
  showRightSig: true,
  showPubDate: true,
  sigHeight: 42,
  showQR: true,
  showScale: true,
  showTotalRow: true,
  // Per-Section Layout Controls
  pagePad: 7,
  topY: 0,
  boxSize: 86,
  infoY: 0,
  infoW: 100,
  infoPad: 6,
  infoFont: 13.5,
  mainY: 0,
  mainW: 100,
  mainPad: 5,
  tableFont: 13,
  optY: 0,
  optW: 100,
  optPad: 4,
  optFont: 12,
  sumY: 0,
  sumW: 100,
  sumFont: 13.5,
  scaleFont: 9.5,
  footY: 0,
  footFont: 13
};

let msConfig = loadMsConfig();
let msLogoUrl = localStorage.getItem(MS_LOGO_KEY) || DEFAULT_DRIVE_LOGO;
let msLeftSigUrl = localStorage.getItem(MS_SIG_L_KEY) || "";
let msRightSigUrl = localStorage.getItem(MS_SIG_R_KEY) || "";
let msLoadedStudents = [];
let msLastPayload = null;

function loadMsConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(MS_CFG_KEY) || localStorage.getItem("rfzges_ms_studio_cfg_v1") || "{}");
    return Object.assign({}, MS_DEFAULT_CFG, saved);
  } catch (e) {
    return Object.assign({}, MS_DEFAULT_CFG);
  }
}

function msSwitchTab(tabId, btn) {
  document.querySelectorAll(".studio-tab").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".studio-tab-body").forEach(b => b.classList.remove("active"));
  if (btn) btn.classList.add("active");
  const target = document.getElementById(tabId);
  if (target) target.classList.add("active");
}

function msApplyCssVars() {
  const r = document.documentElement.style;
  const c = msConfig;
  r.setProperty("--ms-bg-color", c.bgColor);
  r.setProperty("--ms-school-color", c.schoolColor);
  r.setProperty("--ms-title-color", c.titleColor);
  r.setProperty("--ms-school-font", c.schoolFont + "px");
  r.setProperty("--ms-title-spacing", c.titleSpacing + "px");
  r.setProperty("--ms-title-y", c.titleY + "px");
  r.setProperty("--ms-logo-size", c.logoSize + "px");
  r.setProperty("--ms-wm-opacity", (c.wmOpacity / 100).toFixed(2));
  r.setProperty("--ms-page-pad", c.pagePad + "mm");
  r.setProperty("--ms-top-y", c.topY + "px");
  r.setProperty("--ms-box-size", c.boxSize + "px");
  r.setProperty("--ms-info-y", c.infoY + "px");
  r.setProperty("--ms-info-w", c.infoW + "%");
  r.setProperty("--ms-info-pad", c.infoPad + "px");
  r.setProperty("--ms-info-font", c.infoFont + "px");
  r.setProperty("--ms-main-y", c.mainY + "px");
  r.setProperty("--ms-main-w", c.mainW + "%");
  r.setProperty("--ms-main-pad", c.mainPad + "px");
  r.setProperty("--ms-table-font", c.tableFont + "px");
  r.setProperty("--ms-opt-y", c.optY + "px");
  r.setProperty("--ms-opt-w", c.optW + "%");
  r.setProperty("--ms-opt-pad", c.optPad + "px");
  r.setProperty("--ms-opt-font", c.optFont + "px");
  r.setProperty("--ms-sum-y", c.sumY + "px");
  r.setProperty("--ms-sum-w", c.sumW + "%");
  r.setProperty("--ms-sum-font", c.sumFont + "px");
  r.setProperty("--ms-scale-font", c.scaleFont + "px");
  r.setProperty("--ms-foot-y", c.footY + "px");
  r.setProperty("--ms-foot-font", c.footFont + "px");
  r.setProperty("--ms-sig-height", c.sigHeight + "px");
}

function msSyncDesignerInputs() {
  const c = msConfig;
  const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const setC = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };
  const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  setV("msTitleMode", c.titleMode);
  setV("msBorderStyle", c.borderStyle);
  setV("msBgColor", c.bgColor);
  setV("msSchoolColor", c.schoolColor);
  setV("msTitleColor", c.titleColor);
  setV("msSchoolFont", c.schoolFont); setT("msSchoolFontVal", c.schoolFont + "px");
  setV("msCurveArc", c.curveArc); setT("msCurveArcVal", c.curveArc + "px");
  setV("msTitleSpacing", c.titleSpacing); setT("msTitleSpacingVal", c.titleSpacing + "px");
  setV("msTitleY", c.titleY); setT("msTitleYVal", c.titleY + "px");
  setV("msWmOpacity", c.wmOpacity); setT("msWmVal", c.wmOpacity + "%");
  setV("msLogoSize", c.logoSize); setT("msLogoSizeVal", c.logoSize + "px");

  setV("msCfgName", c.schoolName);
  setV("msCfgAddress", c.address);
  setV("msCfgDise", c.diseReg);
  setV("msCfgMobile", c.mobile);
  setV("msCfgDocTitle", c.docTitle);
  setV("msCfgExamSub", c.examSubtitle);
  setV("msMarksFormat", c.marksFormat);
  setV("msLblSubject", c.lblSubject);
  setV("msLblT1", c.lblT1);
  setV("msLblT2", c.lblT2);
  setV("msLblT3", c.lblT3);
  setV("msLblAnnual", c.lblAnnual);
  setV("msLblGrade", c.lblGrade);
  setV("msLblTotalRow", c.lblTotalRow);
  setV("msLblOptHead", c.lblOptHead);

  setV("msCfgLeftSig", c.leftSig);
  setV("msCfgRightSig", c.rightSig);
  setC("msShowLeftSig", c.showLeftSig);
  setC("msShowRightSig", c.showRightSig);
  setC("msShowPubDate", c.showPubDate);
  setV("msSigHeight", c.sigHeight); setT("msSigHeightVal", c.sigHeight + "px");
  setC("msShowQR", c.showQR);
  setC("msShowScale", c.showScale);
  setC("msShowTotalRow", c.showTotalRow);

  setV("msPagePad", c.pagePad); setT("msPagePadVal", c.pagePad + "mm");
  setV("msTopY", c.topY); setT("msTopYVal", c.topY + "px");
  setV("msBoxSize", c.boxSize); setT("msBoxSizeVal", c.boxSize + "px");
  setV("msInfoY", c.infoY); setT("msInfoYVal", c.infoY + "px");
  setV("msInfoW", c.infoW); setT("msInfoWVal", c.infoW + "%");
  setV("msInfoPad", c.infoPad); setT("msInfoPadVal", c.infoPad + "px");
  setV("msInfoFont", c.infoFont); setT("msInfoFontVal", c.infoFont + "px");
  setV("msMainY", c.mainY); setT("msMainYVal", c.mainY + "px");
  setV("msMainW", c.mainW); setT("msMainWVal", c.mainW + "%");
  setV("msMainPad", c.mainPad); setT("msMainPadVal", c.mainPad + "px");
  setV("msTableFont", c.tableFont); setT("msTableFontVal", c.tableFont + "px");
  setV("msOptY", c.optY); setT("msOptYVal", c.optY + "px");
  setV("msOptW", c.optW); setT("msOptWVal", c.optW + "%");
  setV("msOptPad", c.optPad); setT("msOptPadVal", c.optPad + "px");
  setV("msOptFont", c.optFont); setT("msOptFontVal", c.optFont + "px");
  setV("msSumY", c.sumY); setT("msSumYVal", c.sumY + "px");
  setV("msSumW", c.sumW); setT("msSumWVal", c.sumW + "%");
  setV("msSumFont", c.sumFont); setT("msSumFontVal", c.sumFont + "px");
  setV("msScaleFont", c.scaleFont); setT("msScaleFontVal", c.scaleFont + "px");
  setV("msFootY", c.footY); setT("msFootYVal", c.footY + "px");
  setV("msFootFont", c.footFont); setT("msFootFontVal", c.footFont + "px");

  msApplyCssVars();
}

function msToggleDesigner() {
  document.getElementById("msDesignerPanel").classList.toggle("hidden");
  msSyncDesignerInputs();
}

function msUpdateCfg(key, val) {
  msConfig[key] = val;
  try { localStorage.setItem(MS_CFG_KEY, JSON.stringify(msConfig)); } catch (e) {}
  msSyncDesignerInputs();
  if (msLoadedStudents.length) msRenderPreviews();
}

async function msSaveConfigToCloud() {
  showMsg("msStatusMsg", "কাস্টমাইজেশন Google Sheet-এ সেভ হচ্ছে...", "message");
  try {
    const res = await api("saveStudioConfig", { config: msConfig });
    showMsg("msStatusMsg", "✓ " + esc(res.message), "success");
  } catch (err) {
    showMsg("msStatusMsg", esc(err.message), "error");
  }
}

function msResetConfig() {
  if (!confirm("সব ডিজাইন সেটিংস ডিফল্টে ফিরিয়ে আনতে চান?")) return;
  msConfig = Object.assign({}, MS_DEFAULT_CFG);
  localStorage.removeItem(MS_CFG_KEY);
  msSyncDesignerInputs();
  if (msLoadedStudents.length) msRenderPreviews();
}

function msHandleLogoUpload(ev) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    msLogoUrl = e.target.result;
    try { localStorage.setItem(MS_LOGO_KEY, msLogoUrl); } catch (err) {}
    if (msLoadedStudents.length) msRenderPreviews();
    showMsg("msStatusMsg", "✓ স্কুল লোগো সেভ হয়েছে — সব মার্কশিট ও রিপোর্টে যুক্ত হয়ে গেছে।", "success");
    showMsg("magStatusMsg", "✓ স্কুল লোগো আপডেট হয়েছে।", "success");
  };
  reader.readAsDataURL(file);
}

function msHandleSigUpload(ev, side) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    if (side === "left") {
      msLeftSigUrl = e.target.result;
      try { localStorage.setItem(MS_SIG_L_KEY, msLeftSigUrl); } catch (err) {}
    } else {
      msRightSigUrl = e.target.result;
      try { localStorage.setItem(MS_SIG_R_KEY, msRightSigUrl); } catch (err) {}
    }
    if (msLoadedStudents.length) msRenderPreviews();
    showMsg("msStatusMsg", `✓ ${side === "left" ? "Left" : "Right"} Digital Signature সেভ হয়েছে!`, "success");
    showMsg("magStatusMsg", "✓ Principal Digital Signature আপডেট হয়েছে।", "success");
  };
  reader.readAsDataURL(file);
}

function msClearSig(side) {
  if (side === "left") {
    msLeftSigUrl = "";
    localStorage.removeItem(MS_SIG_L_KEY);
  } else {
    msRightSigUrl = "";
    localStorage.removeItem(MS_SIG_R_KEY);
  }
  if (msLoadedStudents.length) msRenderPreviews();
}

function msFormatDateDisplay(iso) {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const m = months[Number(parts[1]) - 1] || parts[1];
  return parts[2] + " " + m + ", " + parts[0];
}

function msPerformanceLabel(grade) {
  const m = { "AA":"Outstanding", "A+":"Excellent", "A":"Very Good", "B+":"Good", "B":"Satisfactory", "C":"Marginal", "D":"Disqualified" };
  return m[grade] || "Evaluated";
}

function msSplitSchoolName(str) {
  const t = String(str || "").trim().replace(/\s+/g, " ");
  if (t.length <= 32 || t.indexOf(" ") < 0) return esc(t);
  const words = t.split(" ");
  let best = 1, bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return esc(words.slice(0, best).join(" ")) + "<br>" + esc(words.slice(best).join(" "));
}

// Smooth Curved / Round Arched SVG School Title — auto-scales viewBox so letters NEVER clip!
function msRenderCurvedTitleSvg(text, idx) {
  const t = String(text || "").trim();
  const arc = Number(msConfig.curveArc) || 0;
  const fontSize = Math.min(Number(msConfig.schoolFont) || 26, 36);
  const spacing = Number(msConfig.titleSpacing) || 0;
  const color = msConfig.schoolColor || "#111827";
  const pathId = `ms-arc-path-${idx}`;

  const W = 700;
  const topPad = fontSize + 10;
  const baseY = topPad + arc;
  const ctrlY = topPad - arc;
  const H = Math.max(baseY + 12, fontSize + 24);

  // Auto-fit textLength if very long so characters never clip at edges
  const approxWidth = t.length * (fontSize * 0.62 + spacing);
  const maxArcWidth = 650;
  const adjFont = approxWidth > maxArcWidth ? Math.max(13, (fontSize * maxArcWidth) / approxWidth) : fontSize;

  return `
    <div class="ms-curved-svg-wrap">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        <defs>
          <path id="${pathId}" d="M 24,${baseY} Q ${W / 2},${ctrlY} ${W - 24},${baseY}" fill="none" />
        </defs>
        <text fill="${esc(color)}" font-family="'Times New Roman', Times, serif" font-weight="700"
          font-size="${adjFont.toFixed(1)}" letter-spacing="${spacing}">
          <textPath href="#${pathId}" startOffset="50%" text-anchor="middle">${esc(t)}</textPath>
        </text>
      </svg>
    </div>
  `;
}

async function msLoadMarksheets() {
  const cls = document.getElementById("msClassSelect").value;
  const singleId = document.getElementById("msSingleId").value.trim().toUpperCase();
  const pubDate = document.getElementById("msPublishDate").value;

  if (!cls && !singleId) {
    return showMsg("msStatusMsg", "প্রথমে একটি Class অথবা Single Student ID নির্বাচন করুন।", "error");
  }
  if (!pubDate) {
    return showMsg("msStatusMsg", "Result Publish Date নির্বাচন করুন।", "error");
  }

  document.getElementById("msPrintBtn").disabled = true;
  document.getElementById("msDownloadBtn").disabled = true;
  showMsg("msStatusMsg", "Google Sheet থেকে ডেটা লোড হচ্ছে...", "message");
  document.getElementById("msPreviewWrap").innerHTML = '<div class="loading no-print">মার্কশিট প্রস্তুত হচ্ছে...</div>';

  try {
    let students = [];
    if (singleId) {
      const res = await api("getStudentResultForWeb", { term: currentTerm, studentId: singleId });
      students = [res.student];
    } else {
      const res = await api("getMasterResultForWeb", { term: currentTerm, className: cls });
      students = res.rows || [];
    }
    if (!students.length) {
      document.getElementById("msPreviewWrap").innerHTML = '<p class="message no-print">কোনো ছাত্রছাত্রী পাওয়া যায়নি।</p>';
      showMsg("msStatusMsg", "কোনো ছাত্রছাত্রী পাওয়া যায়নি।", "error");
      return;
    }

    msLoadedStudents = students;
    msLastPayload = {
      school: msConfig.schoolName,
      term: currentTerm,
      termName: msConfig.examSubtitle || TERM_META[currentTerm].full,
      publishDate: msFormatDateDisplay(pubDate),
      className: singleId ? students[0].className : cls,
      studentCount: students.length,
      students: students
    };

    msRenderPreviews();
    document.getElementById("msPrintBtn").disabled = false;
    document.getElementById("msDownloadBtn").disabled = false;
    showMsg("msStatusMsg", `✓ ${students.length} জন ছাত্রছাত্রীর A4 মার্কশিট প্রস্তুত! এখন Print / Save A4 PDF অথবা Download A4 PDF ক্লিক করুন।`, "success");
  } catch (err) {
    showMsg("msStatusMsg", esc(err.message), "error");
    document.getElementById("msPreviewWrap").innerHTML = `<div class="error no-print">${esc(err.message)}</div>`;
  }
}

function msRenderPreviews() {
  msApplyCssVars();
  const wrap = document.getElementById("msPreviewWrap");
  wrap.innerHTML = "";
  const isAnnual = currentTerm === "ANNUAL";
  const withSlash = msConfig.marksFormat === "slash";
  const pubDateText = msFormatDateDisplay(document.getElementById("msPublishDate").value);
  const borderCls = "border-" + (msConfig.borderStyle || "stripe");
  const docTitleText = (msConfig.docTitle || "").trim() || TERM_META[currentTerm].docTitle;
  const examSubText = (msConfig.examSubtitle || "").trim() || TERM_META[currentTerm].full;

  msLoadedStudents.forEach((stu, idx) => {
    const coreRowsHtml = stu.subjects.map((s, i) => {
      if (isAnnual) {
        return `<tr>
          <td>${i + 1}</td>
          <td class="ms-left">${esc(s.subject)}</td>
          <td>${fmtMark(s.t1Marks, s.t1Full, s.t1Missing, withSlash)}</td>
          <td>${fmtMark(s.t2Marks, s.t2Full, s.t2Missing, withSlash)}</td>
          <td>${fmtMark(s.t3Marks, s.t3Full, s.t3Missing, withSlash)}</td>
          <td><strong>${fmtMark(s.marks, s.fullMarks, false, withSlash)}</strong></td>
          <td><strong>${esc(s.grade)}</strong></td>
        </tr>`;
      }
      return `<tr>
        <td>${i + 1}</td>
        <td class="ms-left">${esc(s.subject)}</td>
        <td>${s.fullMarks}</td>
        <td><strong>${fmtMark(s.marks, s.fullMarks, s.isMissing, withSlash)}</strong></td>
        <td><strong>${esc(s.grade)}</strong></td>
      </tr>`;
    }).join("");

    let totalRowHtml = "";
    if (msConfig.showTotalRow) {
      if (isAnnual) {
        totalRowHtml = `<tr class="ms-total-row">
          <td></td>
          <td class="ms-left">${esc(msConfig.lblTotalRow || "TOTAL MARKS")}</td>
          <td>${withSlash ? stu.t1Total + "/" + stu.t1FullTotal : stu.t1Total}</td>
          <td>${withSlash ? stu.t2Total + "/" + stu.t2FullTotal : stu.t2Total}</td>
          <td>${withSlash ? stu.t3Total + "/" + stu.t3FullTotal : stu.t3Total}</td>
          <td>${withSlash ? stu.total + "/" + stu.fullMarks : stu.total}</td>
          <td>${esc(stu.grade)}</td>
        </tr>`;
      } else {
        totalRowHtml = `<tr class="ms-total-row">
          <td></td>
          <td class="ms-left">${esc(msConfig.lblTotalRow || "TOTAL MARKS")}</td>
          <td>${stu.fullMarks}</td>
          <td>${withSlash ? stu.total + "/" + stu.fullMarks : stu.total}</td>
          <td>${esc(stu.grade)}</td>
        </tr>`;
      }
    }

    let optSectionHtml = "";
    if (stu.optionalSubjects && stu.optionalSubjects.length) {
      const optRows = stu.optionalSubjects.map(s => {
        if (isAnnual) {
          return `<tr>
            <td class="ms-left">${esc(s.subject)}</td>
            <td>${s.t1Full > 0 ? fmtMark(s.t1Marks, s.t1Full, s.t1Missing, withSlash) : "—"}</td>
            <td>${s.t2Full > 0 ? fmtMark(s.t2Marks, s.t2Full, s.t2Missing, withSlash) : "—"}</td>
            <td>${s.t3Full > 0 ? fmtMark(s.t3Marks, s.t3Full, s.t3Missing, withSlash) : "—"}</td>
            <td><strong>${fmtMark(s.marks, s.fullMarks, false, withSlash)}</strong></td>
            <td>${esc(s.grade)}</td>
          </tr>`;
        }
        return `<tr>
          <td class="ms-left">${esc(s.subject)}</td>
          <td>${s.fullMarks}</td>
          <td><strong>${fmtMark(s.marks, s.fullMarks, s.isMissing, withSlash)}</strong></td>
          <td>${esc(s.grade)}</td>
        </tr>`;
      }).join("");

      optSectionHtml = `
        <div class="ms-opt-wrap">
          <div class="ms-opt-heading">${esc(msConfig.lblOptHead)}</div>
          <table class="ms-table ms-opt-table">
            <thead>${isAnnual
              ? `<tr><th>Subject</th><th>${esc(msConfig.lblT1.split("(")[0].trim())}</th><th>${esc(msConfig.lblT2.split("(")[0].trim())}</th><th>${esc(msConfig.lblT3.split("(")[0].trim())}</th><th>Total</th><th>${esc(msConfig.lblGrade)}</th></tr>`
              : `<tr><th>Subject</th><th>Full Marks</th><th>Obtained</th><th>${esc(msConfig.lblGrade)}</th></tr>`
            }</thead>
            <tbody>${optRows}</tbody>
          </table>
        </div>
      `;
    }

    const scaleHtml = msConfig.showScale ? `
      <table class="ms-table ms-scale-table">
        <tbody>
          <tr>
            <td><strong>90–100%:</strong> AA (Outstanding)</td>
            <td><strong>80–89%:</strong> A+ (Excellent)</td>
            <td><strong>60–79%:</strong> A (Very Good)</td>
            <td><strong>45–59%:</strong> B+ (Good)</td>
          </tr>
          <tr>
            <td><strong>35–44%:</strong> B (Satisfactory)</td>
            <td><strong>25–34%:</strong> C (Marginal)</td>
            <td><strong>Below 25%:</strong> D (Disqualified)</td>
            <td><strong>Pass Mark:</strong> 25%</td>
          </tr>
        </tbody>
      </table>
    ` : "";

    const qrId = "ms-qr-" + idx;
    const schoolTitleHtml = msConfig.titleMode === "curved"
      ? msRenderCurvedTitleSvg(msConfig.schoolName, idx)
      : `<div class="ms-school-name">${msSplitSchoolName(msConfig.schoolName)}</div>`;

    const pubDateHtml = msConfig.showPubDate
      ? `<div>Publish Date:<br><span style="font-weight:400">${esc(pubDateText)}</span></div>`
      : `<div></div>`;

    const leftSigHtml = msConfig.showLeftSig ? `
      <div class="ms-sig-box">
        <div class="ms-sig-img-wrap">${msLeftSigUrl ? `<img src="${msLeftSigUrl}" class="ms-sig-img" alt="Left Signature">` : ""}</div>
        <div class="ms-sig-line"></div>
        <div>${esc(msConfig.leftSig)}</div>
      </div>` : `<div></div>`;

    const rightSigHtml = msConfig.showRightSig ? `
      <div class="ms-sig-box">
        <div class="ms-sig-img-wrap">${msRightSigUrl ? `<img src="${msRightSigUrl}" class="ms-sig-img" alt="Right Signature">` : ""}</div>
        <div class="ms-sig-line"></div>
        <div>${esc(msConfig.rightSig)}</div>
      </div>` : `<div></div>`;

    wrap.insertAdjacentHTML("beforeend", `
      <div class="ms-a4-page">
        <div class="ms-outer-border ${borderCls}">
          <div class="ms-white-frame">
            <div class="ms-inner-border">
              <div class="ms-watermark"><img src="${msLogoUrl}" alt="" crossorigin="anonymous"></div>
              <div class="ms-content">
                <div class="ms-header">
                  <img src="${msLogoUrl}" alt="School Logo" class="ms-header-logo" crossorigin="anonymous">
                  ${schoolTitleHtml}
                  <div class="ms-school-sub">${esc(msConfig.address)}</div>
                  <div class="ms-school-sub">${esc(msConfig.diseReg)}</div>
                  <div class="ms-school-sub">${esc(msConfig.mobile)}</div>
                </div>

                <div class="ms-top-row">
                  ${msConfig.showQR ? `<div id="${qrId}" class="ms-qr-box"></div>` : `<div style="width:var(--ms-box-size)"></div>`}
                  <div class="ms-title-block">
                    <div class="ms-doc-title">${esc(docTitleText)}</div>
                    <div class="ms-exam-subtitle">${esc(examSubText)}</div>
                  </div>
                  <div class="ms-grade-box">
                    <div class="g-big">${esc(stu.grade)}</div>
                    <div class="g-lbl">${esc(stu.status === "Passed" ? "PASSED" : "FAILED")}</div>
                  </div>
                </div>

                <table class="ms-table ms-info-table">
                  <tr>
                    <td width="64%"><span class="lbl">Student's Name:</span><span class="val">${esc(stu.name)}</span></td>
                    <td width="36%"><span class="lbl">Student ID:</span><span class="val">${esc(stu.studentId)}</span></td>
                  </tr>
                  <tr>
                    <td><span class="lbl">Class:</span><span class="val">${esc(stu.className)}</span> &nbsp;|&nbsp; <span class="lbl">Roll No:</span><span class="val">${stu.roll}</span></td>
                    <td><span class="lbl">Class Rank:</span><span class="val">${esc(stu.rank)}</span></td>
                  </tr>
                </table>

                <table class="ms-table ms-main-table">
                  <thead>${isAnnual
                    ? `<tr><th style='width:6%'>SL</th><th style='width:34%'>${esc(msConfig.lblSubject)}</th><th style='width:12%'>${esc(msConfig.lblT1)}</th><th style='width:12%'>${esc(msConfig.lblT2)}</th><th style='width:13%'>${esc(msConfig.lblT3)}</th><th style='width:13%'>${esc(msConfig.lblAnnual)}</th><th style='width:10%'>${esc(msConfig.lblGrade)}</th></tr>`
                    : `<tr><th style='width:8%'>SL</th><th style='width:46%'>${esc(msConfig.lblSubject)}</th><th style='width:15%'>FULL MARKS</th><th style='width:18%'>OBTAINED</th><th style='width:13%'>${esc(msConfig.lblGrade)}</th></tr>`
                  }</thead>
                  <tbody>${coreRowsHtml}${totalRowHtml}</tbody>
                </table>

                ${optSectionHtml}

                <div class="ms-summary-grid">
                  <div class="ms-sum-cell"><div class="sl">Total Obtained (Main)</div><div class="sv">${stu.total} / ${stu.fullMarks}</div></div>
                  <div class="ms-sum-cell"><div class="sl">Percentage</div><div class="sv">${stu.percentage}%</div></div>
                  <div class="ms-sum-cell"><div class="sl">Overall Grade &amp; Performance</div><div class="sv">${esc(stu.grade)} (${esc(msPerformanceLabel(stu.grade))})</div></div>
                </div>

                ${scaleHtml}

                <div class="ms-footer">
                  ${pubDateHtml}
                  ${leftSigHtml}
                  ${rightSigHtml}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `);

    if (msConfig.showQR && typeof QRCode !== "undefined") {
      const qrSize = Math.max(58, (Number(msConfig.boxSize) || 86) - 10);
      const qrText = `${msConfig.schoolName}\n${examSubText}\nID: ${stu.studentId} | Name: ${stu.name}\nClass: ${stu.className} | Roll: ${stu.roll}\nTotal: ${stu.total}/${stu.fullMarks} (${stu.percentage}%)\nGrade: ${stu.grade} | Rank: ${stu.rank}`;
      new QRCode(document.getElementById(qrId), {
        text: qrText, width: qrSize, height: qrSize,
        colorDark: "#000000", colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.L
      });
    }
  });
}

function msPrintAll() {
  if (!msLoadedStudents.length) return;
  document.body.classList.remove("print-magazine");
  window.print();
}

async function msDownloadDirectPDF() {
  if (!msLoadedStudents.length) return;
  if (!window.jspdf || typeof html2canvas === "undefined") {
    return showMsg("msStatusMsg", "PDF লাইব্রেরি লোড হয়নি, অনুগ্রহ করে Print / Save A4 PDF বাটন ব্যবহার করুন।", "error");
  }
  const btn = document.getElementById("msDownloadBtn");
  const origText = btn.textContent;
  btn.disabled = true;
  try {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    const cards = document.querySelectorAll(".ms-a4-page");
    for (let i = 0; i < cards.length; i++) {
      btn.textContent = `PDF তৈরি হচ্ছে (${i + 1}/${cards.length})...`;
      const canvas = await html2canvas(cards[i], { scale: 2.2, useCORS: true, backgroundColor: "#ffffff" });
      const imgData = canvas.toDataURL("image/jpeg", 0.92);
      if (i > 0) pdf.addPage("a4", "portrait");
      pdf.addImage(imgData, "JPEG", 0, 0, 210, 297, undefined, "FAST");
    }
    const cls = msLastPayload ? msLastPayload.className : "Class";
    pdf.save(`Marksheets_${currentTerm}_Class_${cls}.pdf`);
    showMsg("msStatusMsg", `✓ ${cards.length} পেজের A4 PDF সফলভাবে ডাউনলোড হয়েছে!`, "success");
  } catch (err) {
    showMsg("msStatusMsg", "Direct PDF এরর: " + esc(err.message) + " — Print / Save A4 PDF বাটন ব্যবহার করুন।", "error");
  } finally {
    btn.textContent = origText;
    btn.disabled = false;
  }
}

async function msCopyJSON() {
  if (!msLastPayload) {
    return showMsg("msStatusMsg", "আগে Class সিলেক্ট করে ⚡ Load Marksheets ক্লিক করুন, তারপর Copy Class JSON দিন।", "error");
  }
  try {
    await navigator.clipboard.writeText(JSON.stringify(msLastPayload, null, 2));
    showMsg("msStatusMsg", `✓ Class ${esc(msLastPayload.className)}-এর ${msLastPayload.studentCount} জন ছাত্রছাত্রীর সম্পূর্ণ Marksheet JSON কপি হয়ে গেছে!`, "success");
  } catch (err) {
    showMsg("msStatusMsg", "ক্লিপবোর্ডে কপি করা যায়নি: " + esc(err.message), "error");
  }
}

// ============================================================
// 6. STUDENTS MANAGEMENT (SHARED, ADMIN ONLY)
// ============================================================

async function loadStudentList() {
  document.getElementById("studentList").innerHTML = '<div class="loading">Loading students...</div>';
  try {
    allStudentsCache = await api("getAllStudents");
    renderStudentList();
  } catch (err) {
    document.getElementById("studentList").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

function renderStudentList() {
  const cls = document.getElementById("studentClassFilter").value;
  const q = document.getElementById("studentSearch").value.trim().toLowerCase();
  const rows = allStudentsCache.filter(s => {
    if (cls && s.className !== cls) return false;
    if (q && !s.studentId.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q) && !String(s.roll).includes(q)) return false;
    return true;
  });
  if (!rows.length) {
    document.getElementById("studentList").innerHTML = '<p class="message">কোনো ছাত্রছাত্রী পাওয়া যায়নি।</p>';
    return;
  }
  const html = rows.map(s => `
    <tr>
      <td>${esc(s.studentId)}</td>
      <td>${s.roll}</td>
      <td class="left">${esc(s.name)}</td>
      <td>${esc(s.className)}</td>
      <td>
        <button class="secondary btn-sm" onclick="openEditStudent('${esc(s.studentId)}')">Edit</button>
        <button class="danger btn-sm" onclick="deleteStudentUI('${esc(s.studentId)}','${esc(s.name)}')">Delete</button>
      </td>
    </tr>
  `).join("");
  document.getElementById("studentList").innerHTML = `
    <div class="table-wrapper"><table class="result-table" style="min-width:560px">
      <thead><tr><th>Student ID</th><th>Roll</th><th>Student Name</th><th>Class</th><th>Actions</th></tr></thead>
      <tbody>${html}</tbody>
    </table></div>
  `;
}

function openAddStudent() {
  document.getElementById("addId").value = "";
  document.getElementById("addRoll").value = "";
  document.getElementById("addName").value = "";
  showMsg("addStudentMessage", "", "message");
  document.getElementById("addStudentModal").classList.add("show");
}

async function saveNewStudent() {
  const payload = {
    studentId: document.getElementById("addId").value.trim(),
    roll: document.getElementById("addRoll").value,
    name: document.getElementById("addName").value.trim(),
    className: document.getElementById("addClass").value
  };
  showMsg("addStudentMessage", "Saving...", "message");
  try {
    const res = await api("addStudent", payload);
    showMsg("addStudentMessage", "✓ " + esc(res.message), "success");
    setTimeout(() => { closeModal("addStudentModal"); loadStudentList(); }, 600);
  } catch (err) {
    showMsg("addStudentMessage", esc(err.message), "error");
  }
}

function openEditStudent(sid) {
  const s = allStudentsCache.find(x => x.studentId === sid);
  if (!s) return;
  document.getElementById("editId").value = s.studentId;
  document.getElementById("editRoll").value = s.roll;
  document.getElementById("editName").value = s.name;
  document.getElementById("editClass").value = s.className;
  showMsg("studentEditMessage", "", "message");
  document.getElementById("studentModal").classList.add("show");
}

async function saveStudent() {
  const payload = {
    studentId: document.getElementById("editId").value.trim(),
    roll: document.getElementById("editRoll").value,
    name: document.getElementById("editName").value.trim(),
    className: document.getElementById("editClass").value
  };
  showMsg("studentEditMessage", "Updating...", "message");
  try {
    const res = await api("updateStudent", payload);
    showMsg("studentEditMessage", "✓ " + esc(res.message), "success");
    setTimeout(() => { closeModal("studentModal"); loadStudentList(); }, 600);
  } catch (err) {
    showMsg("studentEditMessage", esc(err.message), "error");
  }
}

async function deleteStudentUI(sid, name) {
  if (!confirm(`আপনি কি নিশ্চিতভাবে ${name} (${sid})-কে ডিলিট করতে চান? এতে তার সব টার্মের নম্বর মুছে যাবে।`)) return;
  try {
    await api("deleteStudent", { studentId: sid });
    loadStudentList();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// 7. SUBJECTS MANAGEMENT (MAIN / OPTIONAL + GROUPS)
// ============================================================

async function loadSubjectList() {
  document.getElementById("subjectList").innerHTML = '<div class="loading">Loading subjects...</div>';
  try {
    allSubjectsCache = await api("getAllSubjects");
    renderSubjectList();
  } catch (err) {
    document.getElementById("subjectList").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

function renderSubjectList() {
  const cls = document.getElementById("subjectClassFilter").value;
  const q = document.getElementById("subjectSearch").value.trim().toLowerCase();
  const rows = allSubjectsCache.filter(s => {
    if (cls && s.className !== cls) return false;
    if (q && !s.subject.toLowerCase().includes(q)) return false;
    return true;
  });
  if (!rows.length) {
    document.getElementById("subjectList").innerHTML = '<p class="message">কোনো Subject পাওয়া যায়নি।</p>';
    return;
  }
  const html = rows.map(s => `
    <tr>
      <td>${esc(s.className)}</td>
      <td class="left">${esc(s.subject)}</td>
      <td><span class="badge ${s.subjectType === "Core" ? "badge-core" : "badge-opt"}">${s.subjectType === "Core" ? "Main" : "Optional"}</span></td>
      <td>${esc(s.subjectGroup)}</td>
      <td>${s.t1FullMarks || "—"} / ${s.t2FullMarks || "—"} / ${s.t3FullMarks || "—"} (${s.annualFullMarks})</td>
      <td>${s.displayOrder}</td>
      <td>
        <button class="secondary btn-sm" onclick="openEditSubject(${s.rowNumber})">Edit</button>
        <button class="danger btn-sm" onclick="deleteSubjectUI(${s.rowNumber}, '${esc(s.subject)}')">Delete</button>
      </td>
    </tr>
  `).join("");
  document.getElementById("subjectList").innerHTML = `
    <div class="table-wrapper"><table class="result-table">
      <thead><tr><th>Class</th><th>Subject</th><th>Type</th><th>Teacher Group</th><th>Full Marks (T1/T2/T3)</th><th>Order</th><th>Actions</th></tr></thead>
      <tbody>${html}</tbody>
    </table></div>
  `;
}

function openAddSubject() {
  document.getElementById("subjectModalTitle").textContent = "Add New Subject";
  document.getElementById("subjectRow").value = "";
  document.getElementById("subClass").disabled = false;
  document.getElementById("subName").value = "";
  document.getElementById("subType").value = "Optional";
  document.getElementById("subGroup").value = "GRP6";
  document.getElementById("subT1").value = "";
  document.getElementById("subT2").value = "";
  document.getElementById("subT3").value = "100";
  document.getElementById("subOrder").value = "7";
  showMsg("subjectEditMessage", "", "message");
  document.getElementById("subjectModal").classList.add("show");
}

function openEditSubject(rowNumber) {
  const s = allSubjectsCache.find(x => x.rowNumber === rowNumber);
  if (!s) return;
  document.getElementById("subjectModalTitle").textContent = "Edit Subject";
  document.getElementById("subjectRow").value = s.rowNumber;
  document.getElementById("subClass").value = s.className;
  document.getElementById("subClass").disabled = true;
  document.getElementById("subName").value = s.subject;
  document.getElementById("subType").value = s.subjectType;
  document.getElementById("subGroup").value = s.subjectGroup;
  document.getElementById("subT1").value = s.t1FullMarks;
  document.getElementById("subT2").value = s.t2FullMarks;
  document.getElementById("subT3").value = s.t3FullMarks;
  document.getElementById("subOrder").value = s.displayOrder;
  showMsg("subjectEditMessage", "", "message");
  document.getElementById("subjectModal").classList.add("show");
}

async function saveSubject() {
  const rowNum = document.getElementById("subjectRow").value;
  const payload = {
    rowNumber: rowNum ? Number(rowNum) : null,
    className: document.getElementById("subClass").value,
    subject: document.getElementById("subName").value.trim(),
    subjectType: document.getElementById("subType").value,
    subjectGroup: document.getElementById("subGroup").value,
    t1FullMarks: document.getElementById("subT1").value.trim() === "" ? 0 : Number(document.getElementById("subT1").value),
    t2FullMarks: document.getElementById("subT2").value.trim() === "" ? 0 : Number(document.getElementById("subT2").value),
    t3FullMarks: document.getElementById("subT3").value.trim() === "" ? 0 : Number(document.getElementById("subT3").value),
    displayOrder: Number(document.getElementById("subOrder").value) || 1
  };
  showMsg("subjectEditMessage", "Saving...", "message");
  try {
    const res = await api(rowNum ? "updateSubject" : "addSubject", payload);
    showMsg("subjectEditMessage", "✓ " + esc(res.message), "success");
    setTimeout(() => { closeModal("subjectModal"); loadSubjectList(); }, 600);
  } catch (err) {
    showMsg("subjectEditMessage", esc(err.message), "error");
  }
}

async function deleteSubjectUI(rowNumber, name) {
  if (!confirm(`আপনি কি নিশ্চিতভাবে '${name}' বিষয়টি ডিলিট করতে চান?`)) return;
  try {
    await api("deleteSubject", { rowNumber });
    loadSubjectList();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// 8. USERS & ACCESS CONTROL + SYSTEM TOOLS (ADMIN ONLY)
// ============================================================

async function loadUsersList() {
  document.getElementById("usersList").innerHTML = '<div class="loading">Loading users...</div>';
  try {
    allUsersCache = await api("getUsers");
    const html = allUsersCache.map(u => `
      <tr>
        <td class="left"><code>${esc(u.username)}</code></td>
        <td class="left">${esc(u.displayName)}</td>
        <td><span class="badge ${u.role === "ADMIN" ? "badge-admin" : "badge-teacher"}">${esc(u.role)}</span></td>
        <td>${esc(u.assignedGroup)}${u.assignedSubjects && u.assignedSubjects !== "*" ? " (Custom: " + esc(u.assignedSubjects) + ")" : ""}</td>
        <td><span class="badge ${u.active ? "badge-pass" : "badge-fail"}">${u.active ? "Active" : "Inactive"}</span></td>
        <td><button class="secondary btn-sm" onclick="openEditUser('${esc(u.username)}')">Edit / Reset Password</button></td>
      </tr>
    `).join("");
    document.getElementById("usersList").innerHTML = `
      <div class="table-wrapper"><table class="result-table">
        <thead><tr><th>Username</th><th>Display Name</th><th>Role</th><th>Assigned Subjects</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>${html}</tbody>
      </table></div>
    `;
  } catch (err) {
    document.getElementById("usersList").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
}

function openEditUser(username) {
  const u = allUsersCache.find(x => x.username === username);
  if (!u) return;
  const isAdm = u.role === "ADMIN";
  document.getElementById("userModalTitle").textContent = "Edit User — " + u.username;
  document.getElementById("uUsername").value = u.username;
  document.getElementById("uDisplayName").value = u.displayName;
  document.getElementById("uPassword").value = "";
  document.getElementById("uGroup").value = isAdm ? "GRP1" : u.assignedGroup;
  document.getElementById("uActive").value = u.active ? "YES" : "NO";
  document.getElementById("uCustomSubjects").value = isAdm ? "" : u.assignedSubjects;

  document.getElementById("uGroupWrap").classList.toggle("hidden", isAdm);
  document.getElementById("uActiveWrap").classList.toggle("hidden", isAdm);
  document.getElementById("uCustomWrap").classList.toggle("hidden", isAdm);
  showMsg("userEditMessage", "", "message");
  document.getElementById("userModal").classList.add("show");
}

async function saveUserAccess() {
  const payload = {
    username: document.getElementById("uUsername").value,
    displayName: document.getElementById("uDisplayName").value.trim(),
    newPassword: document.getElementById("uPassword").value,
    assignedGroup: document.getElementById("uGroup").value,
    assignedSubjects: document.getElementById("uCustomSubjects").value.trim(),
    active: document.getElementById("uActive").value === "YES"
  };
  showMsg("userEditMessage", "Updating...", "message");
  try {
    const res = await api("updateUser", payload);
    showMsg("userEditMessage", "✓ " + esc(res.message), "success");
    setTimeout(() => { closeModal("userModal"); loadUsersList(); }, 600);
  } catch (err) {
    showMsg("userEditMessage", esc(err.message), "error");
  }
}

async function runSystemInit() {
  if (!confirm("নতুন Database Tab তৈরি ও পুরোনো Second Term ডেটা নিরাপদে Import করতে চান?")) return;
  showMsg("systemToolsMessage", "প্রসেস চলছে...", "message");
  try {
    const res = await api("initializeSystem");
    showMsg("systemToolsMessage", "✓ " + esc(res.message) + (res.report && res.report.migration ? "<br>" + esc(res.report.migration.message) : ""), "success");
  } catch (err) {
    showMsg("systemToolsMessage", esc(err.message), "error");
  }
}

async function runRebuildAll() {
  showMsg("systemToolsMessage", "সকল রেজাল্ট পুনরায় হিসাব করা হচ্ছে...", "message");
  try {
    const res = await api("rebuildAllResults");
    showMsg("systemToolsMessage", "✓ " + esc(res.message), "success");
  } catch (err) {
    showMsg("systemToolsMessage", esc(err.message), "error");
  }
}

window.addEventListener("DOMContentLoaded", bootstrap);
