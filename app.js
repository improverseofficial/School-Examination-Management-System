// ============================================================
// RANGAIPUR FATEMATUZ ZOHRA GIRLS EDUCATION SOCIETY
// THREE-TERM SCHOOL RESULT MANAGEMENT SYSTEM - 2026
// Frontend Application Logic
// ============================================================

const STORAGE_TOKEN_KEY = "rfzges_2026_session_token";
const CLASSES = ["LKG", "UKG", "1", "2", "3", "4", "5", "6", "7"];

const TERM_META = {
  T1: { code: "T1", short: "First Term", full: "First Term Examination, 2026", pill: "First Term (Full Marks: 300)" },
  T2: { code: "T2", short: "Second Term", full: "Second Term Examination, 2026", pill: "Second Term (Full Marks: 300)" },
  T3: { code: "T3", short: "Third Term", full: "Third Term / Final Examination, 2026", pill: "Third Term (Full Marks: 600)" },
  ANNUAL: { code: "ANNUAL", short: "Final / Annual", full: "Final / Annual Examination Result, 2026", pill: "Final / Annual (Full Marks: 1200)" }
};

let currentUser = null;
let currentTerm = "T2";
let currentPage = "dashboard";
let masterResultCache = [];
let allStudentsCache = [];
let allSubjectsCache = [];
let allUsersCache = [];
let currentMarksEntryData = null;
let editingStudentIdForMarks = null;

// ============================================================
// API HELPER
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

// ============================================================
// AUTHENTICATION & BOOTSTRAP
// ============================================================

async function bootstrap() {
  fillAllClassDropdowns();
  setDefaultPublishDates();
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

  // Apply role-based UI visibility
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

  // Hide Marks Entry in Final / Annual mode (calculated automatically)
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
    dashboard: TERM_META[currentTerm].short + " — Dashboard",
    marksEntry: TERM_META[currentTerm].short + " — Marks Entry",
    masterResult: TERM_META[currentTerm].short + " — Master Result",
    rankPage: TERM_META[currentTerm].short + " — Rank List",
    marksheet: TERM_META[currentTerm].short + " — Marksheet & PDF Center",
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
    document.getElementById("marksheetCenterTitle").textContent = TERM_META[currentTerm].short + " — Marksheet & PDF Center";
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
  const withSelect = ["classSelect", "rankClass", "bulkMarksheetClass"];
  const plain = ["addClass", "editClass", "subClass"];

  withAll.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '<option value="">All Classes</option>' +
      CLASSES.map(c => `<option value="${c}">${c === "LKG" || c === "UKG" ? c : "Class " + c}</option>`).join("");
  });
  withSelect.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '<option value="">-- Select Class --</option>' +
      CLASSES.map(c => `<option value="${c}">${c === "LKG" || c === "UKG" ? c : "Class " + c}</option>`).join("");
  });
  plain.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = CLASSES.map(c => `<option value="${c}">${c === "LKG" || c === "UKG" ? c : "Class " + c}</option>`).join("");
  });
}

function setDefaultPublishDates() {
  const today = getKolkataDateISO();
  ["rankPublishDate", "singlePublishDate", "bulkPublishDate"].forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.value) el.value = today;
  });
}

// ============================================================
// 1. DASHBOARD
// ============================================================

async function loadDashboard() {
  document.getElementById("dashTitle").textContent = TERM_META[currentTerm].full + " — Summary";
  document.getElementById("dashCards").innerHTML = '<div class="loading">Loading dashboard...</div>';
  document.getElementById("classStats").innerHTML = '<div class="loading">Loading class stats...</div>';
  try {
    const d = await api("getDashboardData", { term: currentTerm });
    document.getElementById("dashCards").innerHTML = `
      <div class="stat"><div class="n">${d.totalStudents}</div><div class="l">Total Students</div></div>
      <div class="stat"><div class="n" style="color:#15803d">${d.passedCount}</div><div class="l">Passed (${d.completedCount} Evaluated)</div></div>
      <div class="stat"><div class="n" style="color:#b45309">${d.pendingCount}</div><div class="l">Pending / Missing Marks</div></div>
      <div class="stat"><div class="n">${d.highestTotal} / ${d.highestFull}</div><div class="l">Highest Core Total (Avg ${d.averagePercentage}%)</div></div>
    `;
    const rowsHtml = d.classStats.map(c => `
      <tr>
        <td class="left">${c.className === "LKG" || c.className === "UKG" ? c.className : "Class " + c.className}</td>
        <td>${c.students}</td>
        <td>${c.completed}</td>
        <td>${c.pending}</td>
        <td>${c.passed}</td>
        <td>${c.failed}</td>
        <td>${c.averagePercentage}%</td>
        <td>${c.highestTotal}</td>
      </tr>
    `).join("");
    document.getElementById("classStats").innerHTML = `
      <div class="table-wrapper">
        <table class="result-table">
          <thead><tr>
            <th>Class</th><th>Total Students</th><th>Evaluated</th><th>Pending</th>
            <th>Passed</th><th>Failed</th><th>Avg %</th><th>Highest Total</th>
          </tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  } catch (err) {
    document.getElementById("dashCards").innerHTML = `<div class="error">${esc(err.message)}</div>`;
  }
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
    const subs = await api("getSubjects", { className: cls, forMarksEntry: true });
    if (!subs.length) {
      subSel.innerHTML = '<option value="">এই ক্লাসে আপনার নির্ধারিত কোনো বিষয় নেই</option>';
      return;
    }
    subSel.innerHTML = '<option value="">-- Select Subject --</option>' +
      subs.map(s => `<option value="${esc(s.subject)}">${esc(s.subject)} (${s.subjectType})</option>`).join("");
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
      `Full Marks: <strong>${res.fullMarks}</strong> | Type: <span class="badge ${res.subjectType === "Core" ? "badge-core" : "badge-opt"}">${res.subjectType}</span> | Total Students: <strong>${res.students.length}</strong>`;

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
// 3. MASTER RESULT (T1, T2, T3, ANNUAL)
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
    const statusCls = r.status === "Passed" ? "badge-pass" : (r.status === "Failed" ? "badge-fail" : "badge-pending");
    return `
      <tr onclick="showStudentDetail('${esc(r.studentId)}')" style="cursor:pointer">
        <td>${esc(r.studentId)}</td>
        <td>${r.roll}</td>
        <td class="left">${esc(r.name)}</td>
        <td>${esc(r.className)}</td>
        <td><strong>${r.total === "" ? "Pending" : r.total}</strong></td>
        <td>${r.fullMarks}</td>
        <td>${r.percentage === "" ? "Pending" : r.percentage + "%"}</td>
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
          <th>Total (Core)</th><th>Full Marks</th><th>Percentage</th><th>Grade</th><th>Status</th><th>Rank</th>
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
        <thead><tr><th>Core Subject</th><th>1st Term (50)</th><th>2nd Term (50)</th><th>3rd Term (100)</th><th>Annual (200)</th><th>Grade</th></tr></thead>
        <tbody>${stu.subjects.map(s => `
          <tr>
            <td class="left">${esc(s.subject)}</td>
            <td>${s.t1Marks === null ? '<span class="badge badge-pending">Pending</span>' : s.t1Marks}</td>
            <td>${s.t2Marks === null ? '<span class="badge badge-pending">Pending</span>' : s.t2Marks}</td>
            <td>${s.t3Marks === null ? '<span class="badge badge-pending">Pending</span>' : s.t3Marks}</td>
            <td><strong>${s.marks === null ? "Pending" : s.marks}</strong></td>
            <td>${esc(s.grade)}</td>
          </tr>`).join("")}
        </tbody>
      </table></div>
    `;
  } else {
    subTable = `
      <div class="table-wrapper"><table class="result-table" style="min-width:420px">
        <thead><tr><th>Core Subject</th><th>Full Marks</th><th>Obtained Marks</th><th>Grade</th></tr></thead>
        <tbody>${stu.subjects.map(s => `
          <tr>
            <td class="left">${esc(s.subject)}</td>
            <td>${s.fullMarks}</td>
            <td><strong>${s.marks === null ? '<span class="badge badge-pending">Pending</span>' : s.marks}</strong></td>
            <td>${esc(s.grade)}</td>
          </tr>`).join("")}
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
            <tr><td class="left">${esc(s.subject)}</td><td>${s.fullMarks}</td><td>${s.marks === null ? "-" : s.marks}</td><td>${esc(s.grade)}</td></tr>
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
        <div class="name">${esc(s.subject)} <span class="badge ${s.subjectType === "Core" ? "badge-core" : "badge-opt"}">${s.subjectType}</span></div>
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
// 4. RANK LIST & RANK LIST PDF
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
        <td><strong>${r.total === "" ? "Pending" : r.total}</strong></td>
        <td>${r.fullMarks}</td>
        <td>${r.percentage === "" ? "Pending" : r.percentage + "%"}</td>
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
  showMsg("rankPdfMessage", "Rank List PDF তৈরি হচ্ছে...", "message");
  try {
    const res = await api("generateRankListPDF", { term: currentTerm, className: cls, publishDate: pubDate });
    showMsg("rankPdfMessage", `✓ PDF তৈরি হয়েছে: <a href="${esc(res.downloadUrl)}" target="_blank">Download ${esc(res.fileName)}</a>`, "success");
  } catch (err) {
    showMsg("rankPdfMessage", esc(err.message), "error");
  }
}

// ============================================================
// 5. MARKSHEET & BULK CLASS ZIP (ADMIN ONLY)
// ============================================================

async function openMarksheet() {
  const sid = document.getElementById("marksheetStudentId").value.trim();
  const pubDate = document.getElementById("singlePublishDate").value;
  if (!sid || !pubDate) return showMsg("marksheetMessage", "Student ID এবং Publish Date দিন।", "error");
  showMsg("marksheetMessage", "Marksheet তৈরি হচ্ছে...", "message");
  try {
    const res = await api("generateMarksheet", { term: currentTerm, studentId: sid, publishDate: pubDate });
    showMsg("marksheetMessage", "✓ " + esc(res.message) + " এবার Download Student PDF বাটনে ক্লিক করুন।", "success");
  } catch (err) {
    showMsg("marksheetMessage", esc(err.message), "error");
  }
}

async function generatePDF() {
  showMsg("pdfMessage", "PDF ফাইল তৈরি হচ্ছে...", "message");
  try {
    const res = await api("generateCurrentMarksheetPDF", { term: currentTerm });
    showMsg("pdfMessage", `✓ PDF প্রস্তুত: <a href="${esc(res.downloadUrl)}" target="_blank">Download ${esc(res.fileName)}</a>`, "success");
  } catch (err) {
    showMsg("pdfMessage", esc(err.message), "error");
  }
}

async function generateClassPDF() {
  const cls = document.getElementById("bulkMarksheetClass").value;
  const pubDate = document.getElementById("bulkPublishDate").value;
  if (!cls || !pubDate) return showMsg("bulkPdfMessage", "Class এবং Publish Date দিন।", "error");
  showMsg("bulkPdfMessage", "সম্পূর্ণ ক্লাসের Marksheet ZIP তৈরি হচ্ছে (কিছুক্ষণ সময় লাগতে পারে)...", "message");
  try {
    const res = await api("generateClassMarksheetsPDF", { term: currentTerm, className: cls, publishDate: pubDate });
    showMsg("bulkPdfMessage", `✓ ${res.studentCount} জনের ZIP প্রস্তুত (${res.batchCount} ব্যাচ): <a href="${esc(res.downloadUrl)}" target="_blank">Download ${esc(res.fileName)}</a>`, "success");
  } catch (err) {
    showMsg("bulkPdfMessage", esc(err.message), "error");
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
// 7. SUBJECTS MANAGEMENT (CORE / OPTIONAL + GROUPS)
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
      <td><span class="badge ${s.subjectType === "Core" ? "badge-core" : "badge-opt"}">${s.subjectType}</span></td>
      <td>${esc(s.subjectGroup)}</td>
      <td>${s.t1FullMarks} / ${s.t2FullMarks} / ${s.t3FullMarks} (${s.annualFullMarks})</td>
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
  document.getElementById("subT1").value = "50";
  document.getElementById("subT2").value = "50";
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
    t1FullMarks: Number(document.getElementById("subT1").value) || 50,
    t2FullMarks: Number(document.getElementById("subT2").value) || 50,
    t3FullMarks: Number(document.getElementById("subT3").value) || 100,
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
