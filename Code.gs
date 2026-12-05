// ============================================================
// RANGAIPUR FATEMATUZ ZOHRA GIRLS EDUCATION SOCIETY
// THREE-TERM SCHOOL RESULT MANAGEMENT SYSTEM - 2026
// Backend: Google Apps Script (Standalone / Container-Bound)
// ============================================================

const SCHOOL_NAME = "RANGAIPUR FATEMATUZ ZOHRA GIRLS EDUCATION SOCIETY";
const ACADEMIC_YEAR = "2026";
const SCHOOL_LOGO_FILE_ID = "1ytKJFi8EoqkQdm1Qm8ODOBEAr726CkgH";
const MARKSHEET_ACCENT = "#111111";

// New API Token (completely separate from old 2nd-term system)
const API_TOKEN = "RFZGES-2026-3TERM-7X9M4K2P";
const SESSION_TTL_SECONDS = 21600; // 6 hours

const CLASS_ORDER = ["LKG", "UKG", "1", "2", "3", "4", "5", "6", "7"];

const TERMS = {
  T1: {
    code: "T1",
    shortName: "First Term",
    name: "First Term Examination, 2026",
    marksSheet: "First_Term_Marks",
    resultSheet: "Master_Result_T1",
    defaultFullMarks: 50
  },
  T2: {
    code: "T2",
    shortName: "Second Term",
    name: "Second Term Examination, 2026",
    marksSheet: "Second_Term_Marks",
    resultSheet: "Master_Result_T2",
    defaultFullMarks: 50
  },
  T3: {
    code: "T3",
    shortName: "Third Term",
    name: "Third Term / Final Examination, 2026",
    marksSheet: "Third_Term_Marks",
    resultSheet: "Master_Result_T3",
    defaultFullMarks: 100
  },
  ANNUAL: {
    code: "ANNUAL",
    shortName: "Final / Annual",
    name: "Final / Annual Examination Result, 2026",
    marksSheet: "",
    resultSheet: "Annual_Result",
    defaultFullMarks: 200
  }
};

const SUBJECT_GROUPS = {
  GRP1: { code: "GRP1", label: "Group 1 — Bengali" },
  GRP2: { code: "GRP2", label: "Group 2 — English" },
  GRP3: { code: "GRP3", label: "Group 3 — Arabic / Islamic" },
  GRP4: { code: "GRP4", label: "Group 4 — Math" },
  GRP5: { code: "GRP5", label: "Group 5 — EVS / GK / Colour / Rhymes" },
  GRP6: { code: "GRP6", label: "Group 6 — Dua / Urdu / Diniyat / Hadith" }
};

// ============================================================
// WEB APP ENTRY POINTS
// ============================================================

function doGet(e) {
  return jsonOutput_({
    success: true,
    service: "Rangaipur Three-Term School Result System API",
    school: SCHOOL_NAME,
    academicYear: ACADEMIC_YEAR,
    version: "2026.3.0"
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("Request body is missing.");
    }
    const request = JSON.parse(e.postData.contents);
    if (request.token !== API_TOKEN) {
      throw new Error("Unauthorized API token.");
    }
    const action = String(request.action || "").trim();
    const data = request.data || {};
    const sessionToken = String(request.sessionToken || data.sessionToken || "").trim();
    if (!action) throw new Error("API action is required.");

    const result = routeApiAction_(action, data, sessionToken);
    return jsonOutput_({ success: true, data: result });
  } catch (error) {
    return jsonOutput_({
      success: false,
      error: error && error.message ? error.message : String(error)
    });
  }
}

function jsonOutput_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// API ROUTER WITH ROLE-BASED ACCESS CONTROL
// ============================================================

function routeApiAction_(action, data, sessionToken) {
  // Public endpoints (no login required)
  if (action === "getPublicInfo") {
    return getPublicInfo_();
  }
  if (action === "login") {
    return loginUser_(data.username, data.password);
  }
  if (action === "logout") {
    return logoutUser_(sessionToken);
  }

  // All other endpoints require an active authenticated session
  const session = requireSession_(sessionToken);

  switch (action) {
    case "getSession":
      return { user: sanitizeSessionUser_(session), settings: getSystemSettings_() };

    case "getSystemSettings":
      return getSystemSettings_();

    case "getClasses":
      return getClasses_();

    case "getStudents":
      return getStudents_(data.className);

    case "getAllStudents":
      return getAllStudents_();

    case "getSubjects":
      return getSubjects_(data.className, session, Boolean(data.forMarksEntry));

    case "getAllSubjects":
      return getAllSubjects_();

    case "getDashboardData":
      return getDashboardData_(normalizeTerm_(data.term || "T2"));

    case "getMarksForEntry":
      assertCanEditSubject_(session, data.className, data.subject);
      return getMarksForEntry_(normalizeTerm_(data.term), data.className, data.subject);

    case "saveMarks":
      assertCanEditSubject_(session, data.className, data.subject);
      return saveMarks_(normalizeTerm_(data.term), data, session);

    case "getMasterResultForWeb":
      return getMasterResultForWeb_(normalizeTerm_(data.term || "T2"), data.className || "");

    case "getStudentResultForWeb":
      return getStudentResultForWeb_(normalizeTerm_(data.term || "T2"), data.studentId);

    case "getRankListForWeb":
      return getRankListForWeb_(normalizeTerm_(data.term || "T2"), data.className);

    // ---- ADMIN ONLY ENDPOINTS ----
    case "getStudentMarksForEdit":
      requireAdmin_(session);
      return getStudentMarksForEdit_(normalizeTerm_(data.term), data.studentId);

    case "updateStudentMarks":
      requireAdmin_(session);
      return updateStudentMarks_(normalizeTerm_(data.term), data, session);

    case "addStudent":
      requireAdmin_(session);
      return addStudent_(data);

    case "updateStudent":
      requireAdmin_(session);
      return updateStudent_(data);

    case "deleteStudent":
      requireAdmin_(session);
      return deleteStudent_(data);

    case "addSubject":
      requireAdmin_(session);
      return addSubject_(data);

    case "updateSubject":
      requireAdmin_(session);
      return updateSubject_(data);

    case "deleteSubject":
      requireAdmin_(session);
      return deleteSubject_(data);

    case "generateMarksheet":
      requireAdmin_(session);
      return generateMarksheet_(normalizeTerm_(data.term || "T2"), data.studentId, data.publishDate);

    case "generateCurrentMarksheetPDF":
      requireAdmin_(session);
      return generateCurrentMarksheetPDF_(normalizeTerm_(data.term || "T2"));

    case "generateClassMarksheetsPDF":
      requireAdmin_(session);
      return generateClassMarksheetsPDF_(normalizeTerm_(data.term || "T2"), data.className, data.publishDate);

    case "generateRankListPDF":
      requireAdmin_(session);
      return generateRankListPDF_(normalizeTerm_(data.term || "T2"), data.className, data.publishDate);

    case "getUsers":
      requireAdmin_(session);
      return getUsersForAdmin_();

    case "updateUser":
      requireAdmin_(session);
      return updateUserByAdmin_(data);

    case "initializeSystem":
      requireAdmin_(session);
      return initializeThreeTermSystem();

    case "migrateLegacySecondTerm":
      requireAdmin_(session);
      return migrateLegacySecondTermData();

    case "rebuildAllResults":
      requireAdmin_(session);
      return rebuildAllResults_();

    default:
      throw new Error("Unknown API action: " + action);
  }
}

// ============================================================
// HELPERS: NORMALIZATION & VALIDATION
// ============================================================

function normalizeClass_(val) {
  let s = String(val === null || val === undefined ? "" : val).trim();
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, "");
  if (s.toUpperCase() === "LKG") return "LKG";
  if (s.toUpperCase() === "UKG") return "UKG";
  if (/^class\s+/i.test(s)) s = s.replace(/^class\s+/i, "").trim();
  return s;
}

function normalizeTerm_(term) {
  const t = String(term || "T2").trim().toUpperCase();
  if (TERMS[t]) return t;
  if (t === "FIRST" || t === "1" || t === "1ST") return "T1";
  if (t === "SECOND" || t === "2" || t === "2ND") return "T2";
  if (t === "THIRD" || t === "3" || t === "3RD") return "T3";
  if (t === "FINAL" || t === "ANNUAL") return "ANNUAL";
  throw new Error("Invalid term: " + term);
}

function hashPassword_(plain) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    "RFZGES_2026_SALT::" + String(plain || "")
  );
  return raw.map(b => ("0" + ((b < 0 ? b + 256 : b)).toString(16)).slice(-2)).join("");
}

function inferSubjectGroup_(subjectName, orderIndex) {
  const s = String(subjectName || "").toLowerCase();
  if (s.indexOf("bengali") >= 0) return "GRP1";
  if (s.indexOf("english") >= 0) return "GRP2";
  if (s.indexOf("math") >= 0) return "GRP4";
  if (s.indexOf("colour") >= 0 || s.indexOf("rhymes") >= 0 || s.indexOf("evs") >= 0 || s === "gk" || s.indexOf("gk") >= 0) return "GRP5";
  if (s === "dua" || s.indexOf("urdu") >= 0 || s.indexOf("hadith") >= 0 || s.indexOf("grammar") >= 0 || s === "diniyat") return "GRP6";
  if (s.indexOf("arabic") >= 0 || s.indexOf("nobi") >= 0 || s.indexOf("quran") >= 0 || s.indexOf("ampara") >= 0 || s.indexOf("diniyat") >= 0) return "GRP3";
  const fallback = ["GRP1", "GRP2", "GRP3", "GRP4", "GRP5", "GRP6"];
  return fallback[(Math.max(1, Number(orderIndex) || 1) - 1) % 6];
}

// ============================================================
// AUTOMATIC DATABASE INITIALIZATION & SAFE MIGRATION
// ============================================================

function initializeThreeTermSystem() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const report = { createdSheets: [], upgradedSheets: [], migration: null };

  // 1. Students (Shared)
  let stuSheet = ss.getSheetByName("Students");
  if (!stuSheet) {
    stuSheet = ss.insertSheet("Students");
    stuSheet.appendRow(["Student ID", "Roll No", "Student Name", "Class"]);
    report.createdSheets.push("Students");
  } else {
    normalizeStudentsSheet_(stuSheet);
  }

  // 2. Subjects (Shared — safely upgrade 5-col legacy Subjects to 10-col schema)
  let subSheet = ss.getSheetByName("Subjects");
  if (!subSheet) {
    subSheet = ss.insertSheet("Subjects");
    subSheet.appendRow([
      "Class", "Subject", "Subject Type", "Display Order",
      "T1 Full Marks", "T2 Full Marks", "T3 Full Marks",
      "Teacher Initials", "Teacher Name", "Subject Group"
    ]);
    report.createdSheets.push("Subjects");
  } else if (upgradeSubjectsSheetIfNeeded_(subSheet)) {
    report.upgradedSheets.push("Subjects");
  }

  // 3. Teachers (Keep intact if exists)
  if (!ss.getSheetByName("Teachers")) {
    const tSheet = ss.insertSheet("Teachers");
    tSheet.appendRow(["Teacher Initials", "Teacher Name"]);
    report.createdSheets.push("Teachers");
  }

  // 4. Term Marks Sheets
  const marksHeaders = [
    "Submission Time", "Class", "Subject", "Student ID",
    "Roll No", "Student Name", "Marks", "Teacher", "Entered By"
  ];
  ["First_Term_Marks", "Second_Term_Marks", "Third_Term_Marks"].forEach(name => {
    if (!ss.getSheetByName(name)) {
      const sh = ss.insertSheet(name);
      sh.appendRow(marksHeaders);
      sh.getRange(1, 1, 1, marksHeaders.length).setFontWeight("bold");
      sh.setFrozenRows(1);
      report.createdSheets.push(name);
    }
  });

  // 5. Result Sheets
  ["Master_Result_T1", "Master_Result_T2", "Master_Result_T3", "Annual_Result"].forEach(name => {
    if (!ss.getSheetByName(name)) {
      ss.insertSheet(name);
      report.createdSheets.push(name);
    }
  });

  // 6. PDF Template Sheets
  ["Marksheet", "Bulk_Marksheet", "Rank_List"].forEach(name => {
    if (!ss.getSheetByName(name)) {
      ss.insertSheet(name);
      report.createdSheets.push(name);
    }
  });

  // 7. Settings Sheet
  ensureSettingsSheet_(ss, report);

  // 8. Users Sheet (7 default accounts: 1 Admin + 6 Subject Group Teachers)
  ensureUsersSheet_(ss, report);

  // 9. Idempotent Migration of Legacy Marks_Data -> Second_Term_Marks
  if (ss.getSheetByName("Marks_Data")) {
    report.migration = migrateLegacySecondTermData();
  }

  // 10. Build T2 Master Result & Annual Result
  buildTermMasterResult_("T2");
  buildAnnualResult_();

  return {
    success: true,
    message: "System initialized safely without deleting any existing data.",
    report: report
  };
}

function normalizeStudentsSheet_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const range = sheet.getRange(2, 1, lastRow - 1, 4);
  const vals = range.getValues();
  let changed = false;
  vals.forEach(r => {
    const nc = normalizeClass_(r[3]);
    if (String(r[3]) !== nc) {
      r[3] = nc;
      changed = true;
    }
  });
  if (changed) range.setValues(vals);
}

function upgradeSubjectsSheetIfNeeded_(sheet) {
  const data = sheet.getDataRange().getValues();
  if (!data.length) return false;
  const headers = data[0].map(h => String(h || "").trim());
  const targetHeaders = [
    "Class", "Subject", "Subject Type", "Display Order",
    "T1 Full Marks", "T2 Full Marks", "T3 Full Marks",
    "Teacher Initials", "Teacher Name", "Subject Group"
  ];
  if (headers.indexOf("Subject Type") >= 0 && headers.indexOf("Subject Group") >= 0) {
    return false; // Already upgraded
  }

  // Backup legacy Subjects first if not backed up
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName("Legacy_Subjects_Backup")) {
    const bkp = ss.insertSheet("Legacy_Subjects_Backup");
    bkp.getRange(1, 1, data.length, data[0].length).setValues(data);
  }

  const orderCount = {};
  const upgradedRows = [targetHeaders];

  data.slice(1).forEach(row => {
    const cls = normalizeClass_(row[0]);
    const sub = String(row[1] || "").trim();
    if (!cls || !sub) return;
    orderCount[cls] = (orderCount[cls] || 0) + 1;
    const ord = orderCount[cls];
    const tInit = String(row[3] || "").trim();
    const tName = String(row[4] || "").trim();
    const grp = inferSubjectGroup_(sub, ord);
    upgradedRows.push([cls, sub, "Core", ord, 50, 50, 100, tInit, tName, grp]);
  });

  sheet.clear();
  sheet.getRange(1, 1, upgradedRows.length, targetHeaders.length).setValues(upgradedRows);
  sheet.getRange(1, 1, 1, targetHeaders.length).setFontWeight("bold");
  sheet.setFrozenRows(1);
  return true;
}

function ensureSettingsSheet_(ss, report) {
  let sh = ss.getSheetByName("Settings");
  if (!sh) {
    sh = ss.insertSheet("Settings");
    const defaults = [
      ["Key", "Value"],
      ["SCHOOL_NAME", SCHOOL_NAME],
      ["ACADEMIC_YEAR", ACADEMIC_YEAR],
      ["T1_NAME", TERMS.T1.name],
      ["T2_NAME", TERMS.T2.name],
      ["T3_NAME", TERMS.T3.name],
      ["ANNUAL_NAME", TERMS.ANNUAL.name],
      ["PASS_PERCENTAGE", "25"],
      ["CORE_SUBJECTS_PER_CLASS", "6"],
      ["T2_MIGRATION_DONE", "NO"]
    ];
    sh.getRange(1, 1, defaults.length, 2).setValues(defaults);
    sh.getRange(1, 1, 1, 2).setFontWeight("bold");
    sh.setFrozenRows(1);
    if (report) report.createdSheets.push("Settings");
  }
  return sh;
}

function ensureUsersSheet_(ss, report) {
  let sh = ss.getSheetByName("Users");
  const headers = [
    "Username", "Display Name", "Role", "Password Hash",
    "Assigned Group", "Assigned Subjects", "Active", "Updated At"
  ];
  if (!sh) {
    sh = ss.insertSheet("Users");
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
    sh.setFrozenRows(1);
    if (report) report.createdSheets.push("Users");
  }
  if (sh.getLastRow() < 2) {
    const now = new Date();
    const defaults = [
      ["admin", "Administrator", "ADMIN", hashPassword_("Admin@2026"), "ALL", "*", "YES", now],
      ["teacher_bengali", "Bengali Teacher", "TEACHER", hashPassword_("Ben@2026"), "GRP1", "", "YES", now],
      ["teacher_english", "English Teacher", "TEACHER", hashPassword_("Eng@2026"), "GRP2", "", "YES", now],
      ["teacher_arabic", "Arabic & Islamic Teacher", "TEACHER", hashPassword_("Arb@2026"), "GRP3", "", "YES", now],
      ["teacher_math", "Math Teacher", "TEACHER", hashPassword_("Math@2026"), "GRP4", "", "YES", now],
      ["teacher_evsgk", "EVS / GK / Colour Teacher", "TEACHER", hashPassword_("Evs@2026"), "GRP5", "", "YES", now],
      ["teacher_duaurdu", "Dua / Urdu / Diniyat Teacher", "TEACHER", hashPassword_("Dua@2026"), "GRP6", "", "YES", now]
    ];
    sh.getRange(2, 1, defaults.length, headers.length).setValues(defaults);
  }
  return sh;
}

function migrateLegacySecondTermData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const legacy = ss.getSheetByName("Marks_Data");
  if (!legacy || legacy.getLastRow() < 2) {
    return { migrated: 0, skippedDuplicates: 0, skippedInvalidSubjects: 0, message: "No legacy Marks_Data found." };
  }

  // 1. Safe backup of Marks_Data (only created once)
  if (!ss.getSheetByName("Legacy_Marks_Data_Backup")) {
    const bkp = ss.insertSheet("Legacy_Marks_Data_Backup");
    const legVals = legacy.getDataRange().getValues();
    bkp.getRange(1, 1, legVals.length, legVals[0].length).setValues(legVals);
  }

  // 2. Ensure target Second_Term_Marks exists
  let target = ss.getSheetByName("Second_Term_Marks");
  if (!target) {
    target = ss.insertSheet("Second_Term_Marks");
    target.appendRow([
      "Submission Time", "Class", "Subject", "Student ID",
      "Roll No", "Student Name", "Marks", "Teacher", "Entered By"
    ]);
  }

  // 3. Build valid (Class -> Set of Subjects) map and valid Student map
  const allSubs = getAllSubjects_();
  const validSubMap = {};
  allSubs.forEach(s => {
    if (!validSubMap[s.className]) validSubMap[s.className] = {};
    validSubMap[s.className][s.subject] = true;
  });

  const stuMap = {};
  getAllStudents_().forEach(st => { stuMap[st.studentId] = st; });

  // 4. Existing keys in Second_Term_Marks for idempotency
  const existingKeys = {};
  const targetData = target.getDataRange().getValues();
  for (let i = 1; i < targetData.length; i++) {
    const k = normalizeClass_(targetData[i][1]) + "|" + String(targetData[i][2]).trim() + "|" + String(targetData[i][3]).trim();
    existingKeys[k] = true;
  }

  // 5. Read legacy Marks_Data (keep latest row per key if legacy had duplicates)
  const legData = legacy.getDataRange().getValues();
  const latestMap = {};
  let skippedInvalidSubjects = 0;

  for (let i = 1; i < legData.length; i++) {
    const row = legData[i];
    const cls = normalizeClass_(row[1]);
    const sub = String(row[2] || "").trim();
    const sid = String(row[3] || "").trim();
    if (!cls || !sub || !sid) continue;
    if (!validSubMap[cls] || !validSubMap[cls][sub]) {
      skippedInvalidSubjects++;
      continue;
    }
    const key = cls + "|" + sub + "|" + sid;
    const stu = stuMap[sid];
    latestMap[key] = [
      row[0] || new Date(),
      cls,
      sub,
      sid,
      stu ? stu.roll : row[4],
      stu ? stu.name : String(row[5] || "").trim(),
      row[6] === "" || row[6] === null ? "" : Number(row[6]),
      String(row[7] || "").trim(),
      "MIGRATED_T2"
    ];
  }

  const rowsToAppend = [];
  let skippedDuplicates = 0;
  Object.keys(latestMap).forEach(k => {
    if (existingKeys[k]) {
      skippedDuplicates++;
    } else {
      rowsToAppend.push(latestMap[k]);
    }
  });

  if (rowsToAppend.length) {
    target.getRange(target.getLastRow() + 1, 1, rowsToAppend.length, 9).setValues(rowsToAppend);
  }

  setSetting_("T2_MIGRATION_DONE", "YES (" + new Date().toISOString() + ")");
  buildTermMasterResult_("T2");
  buildAnnualResult_();

  return {
    migrated: rowsToAppend.length,
    skippedDuplicates: skippedDuplicates,
    skippedInvalidSubjects: skippedInvalidSubjects,
    message: "Second Term migration complete. Migrated: " + rowsToAppend.length + ", Skipped duplicates: " + skippedDuplicates + ", Skipped unmatched legacy rows: " + skippedInvalidSubjects
  };
}

function setSetting_(key, value) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ensureSettingsSheet_(ss);
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === key) {
      sh.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sh.appendRow([key, value]);
}

// ============================================================
// AUTHENTICATION & USER MANAGEMENT (1 ADMIN + 6 SUBJECT TEACHERS)
// ============================================================

function getPublicInfo_() {
  return {
    schoolName: SCHOOL_NAME,
    academicYear: ACADEMIC_YEAR,
    logoUrl: "https://drive.google.com/thumbnail?id=" + SCHOOL_LOGO_FILE_ID + "&sz=w256",
    terms: TERMS
  };
}

function getSystemSettings_() {
  return {
    schoolName: SCHOOL_NAME,
    academicYear: ACADEMIC_YEAR,
    logoUrl: "https://drive.google.com/thumbnail?id=" + SCHOOL_LOGO_FILE_ID + "&sz=w256",
    terms: TERMS,
    subjectGroups: SUBJECT_GROUPS,
    classes: CLASS_ORDER
  };
}

function loginUser_(username, password) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureUsersSheet_(ss);
  const sh = ss.getSheetByName("Users");
  const data = sh.getDataRange().getValues();
  const uname = String(username || "").trim().toLowerCase();
  const passHash = hashPassword_(password);

  if (!uname || !password) {
    throw new Error("Username এবং Password দুটোই দিন।");
  }

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const rowUser = String(row[0] || "").trim().toLowerCase();
    const active = String(row[6] || "YES").trim().toUpperCase();
    if (rowUser === uname) {
      if (active !== "YES") {
        throw new Error("এই অ্যাকাউন্টটি নিষ্ক্রিয় (Inactive) করা আছে। Admin-এর সাথে যোগাযোগ করুন।");
      }
      if (String(row[3] || "").trim() !== passHash) {
        throw new Error("ভুল Password দিয়েছেন।");
      }
      const token = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "").slice(0, 16);
      const sessionObj = {
        username: rowUser,
        displayName: String(row[1] || rowUser).trim(),
        role: String(row[2] || "TEACHER").trim().toUpperCase(),
        assignedGroup: String(row[4] || "").trim().toUpperCase(),
        assignedSubjects: String(row[5] || "").trim(),
        createdAt: Date.now()
      };
      CacheService.getScriptCache().put("SESS_" + token, JSON.stringify(sessionObj), SESSION_TTL_SECONDS);
      return {
        sessionToken: token,
        user: sanitizeSessionUser_(sessionObj),
        settings: getSystemSettings_()
      };
    }
  }
  throw new Error("ভুল Username দিয়েছেন।");
}

function logoutUser_(sessionToken) {
  if (sessionToken) {
    CacheService.getScriptCache().remove("SESS_" + sessionToken);
  }
  return { loggedOut: true };
}

function requireSession_(sessionToken) {
  if (!sessionToken) {
    throw new Error("SESSION_EXPIRED: অনুগ্রহ করে আবার Login করুন।");
  }
  const raw = CacheService.getScriptCache().get("SESS_" + sessionToken);
  if (!raw) {
    throw new Error("SESSION_EXPIRED: আপনার সেশন শেষ হয়ে গেছে। অনুগ্রহ করে আবার Login করুন।");
  }
  const sess = JSON.parse(raw);
  // Refresh live permissions from Users sheet so Admin changes apply immediately
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Users");
  if (sh) {
    const data = sh.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0] || "").trim().toLowerCase() === sess.username) {
        if (String(data[i][6] || "YES").trim().toUpperCase() !== "YES") {
          CacheService.getScriptCache().remove("SESS_" + sessionToken);
          throw new Error("SESSION_EXPIRED: এই অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।");
        }
        sess.displayName = String(data[i][1] || sess.username).trim();
        sess.role = String(data[i][2] || "TEACHER").trim().toUpperCase();
        sess.assignedGroup = String(data[i][4] || "").trim().toUpperCase();
        sess.assignedSubjects = String(data[i][5] || "").trim();
        break;
      }
    }
  }
  return sess;
}

function requireAdmin_(session) {
  if (!session || session.role !== "ADMIN") {
    throw new Error("Unauthorized: এই কাজটি শুধুমাত্র Admin করতে পারবেন।");
  }
}

function sanitizeSessionUser_(session) {
  return {
    username: session.username,
    displayName: session.displayName,
    role: session.role,
    assignedGroup: session.assignedGroup,
    assignedGroupLabel: SUBJECT_GROUPS[session.assignedGroup] ? SUBJECT_GROUPS[session.assignedGroup].label : session.assignedGroup,
    assignedSubjects: session.assignedSubjects
  };
}

function isSubjectAllowedForSession_(session, className, subjectObj) {
  if (!session) return false;
  if (session.role === "ADMIN") return true;
  const cls = normalizeClass_(className);
  const subName = typeof subjectObj === "string" ? subjectObj : subjectObj.subject;
  const subGroup = typeof subjectObj === "object" && subjectObj.subjectGroup ? subjectObj.subjectGroup : "";

  // Check explicit Assigned Subjects list first (format: "LKG:Bengali, 1:Bengali" or "Bengali")
  const explicit = String(session.assignedSubjects || "").trim();
  if (explicit) {
    const tokens = explicit.split(",").map(s => s.trim()).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (tk === "*") return true;
      if (tk.indexOf(":") >= 0) {
        const parts = tk.split(":");
        if (normalizeClass_(parts[0]) === cls && parts.slice(1).join(":").trim().toLowerCase() === subName.toLowerCase()) {
          return true;
        }
      } else if (tk.toLowerCase() === subName.toLowerCase()) {
        return true;
      }
    }
    return false;
  }

  // Otherwise match by Assigned Group (GRP1..GRP6)
  if (session.assignedGroup && subGroup) {
    return session.assignedGroup === subGroup;
  }
  return false;
}

function assertCanEditSubject_(session, className, subjectName) {
  if (session.role === "ADMIN") return;
  const cls = normalizeClass_(className);
  const sub = String(subjectName || "").trim();
  const subs = getAllSubjects_().filter(s => s.className === cls && s.subject === sub);
  if (!subs.length) {
    throw new Error("সঠিক Class এবং Subject নির্বাচন করুন।");
  }
  if (!isSubjectAllowedForSession_(session, cls, subs[0])) {
    throw new Error("Unauthorized: আপনি শুধুমাত্র আপনার নির্ধারিত বিষয়ের নম্বর এন্ট্রি করতে পারবেন।");
  }
}

function getUsersForAdmin_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ensureUsersSheet_(ss);
  const data = sh.getDataRange().getValues();
  const users = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    if (!r[0]) continue;
    users.push({
      rowNumber: i + 1,
      username: String(r[0]).trim(),
      displayName: String(r[1] || "").trim(),
      role: String(r[2] || "TEACHER").trim().toUpperCase(),
      assignedGroup: String(r[4] || "").trim().toUpperCase(),
      assignedSubjects: String(r[5] || "").trim(),
      active: String(r[6] || "YES").trim().toUpperCase() === "YES"
    });
  }
  return users;
}

function updateUserByAdmin_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ensureUsersSheet_(ss);
  const rows = sh.getDataRange().getValues();
  const targetUser = String(data.username || "").trim().toLowerCase();
  if (!targetUser) throw new Error("Username is required.");

  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || "").trim().toLowerCase() === targetUser) {
      const displayName = String(data.displayName || rows[i][1]).trim();
      const newPass = String(data.newPassword || "").trim();
      const passHash = newPass ? hashPassword_(newPass) : rows[i][3];
      const role = String(rows[i][2]).trim().toUpperCase();
      const assignedGroup = role === "ADMIN" ? "ALL" : String(data.assignedGroup || rows[i][4]).trim().toUpperCase();
      const assignedSubjects = role === "ADMIN" ? "*" : String(data.assignedSubjects !== undefined ? data.assignedSubjects : rows[i][5]).trim();
      const active = role === "ADMIN" ? "YES" : (data.active === false ? "NO" : "YES");

      sh.getRange(i + 1, 2, 1, 7).setValues([[
        displayName, role, passHash, assignedGroup, assignedSubjects, active, new Date()
      ]]);
      return { success: true, message: targetUser + " সফলভাবে আপডেট হয়েছে।" };
    }
  }
  throw new Error("User পাওয়া যায়নি: " + targetUser);
}

// ============================================================
// STUDENTS MANAGEMENT (SHARED ACROSS ALL TERMS)
// ============================================================

function getClasses_() {
  return CLASS_ORDER.slice();
}

function getAllStudents_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Students");
  if (!sh) return [];
  const data = sh.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    const sid = String(r[0] || "").trim();
    if (!sid) continue;
    list.push({
      rowNumber: i + 1,
      studentId: sid,
      roll: Number(r[1]) || 0,
      name: String(r[2] || "").trim(),
      className: normalizeClass_(r[3])
    });
  }
  list.sort((a, b) => {
    const ia = CLASS_ORDER.indexOf(a.className);
    const ib = CLASS_ORDER.indexOf(b.className);
    if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    return a.roll - b.roll;
  });
  return list;
}

function getStudents_(className) {
  const cls = normalizeClass_(className);
  return getAllStudents_().filter(s => s.className === cls);
}

function addStudent_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Students");
  if (!sh) throw new Error("Students sheet not found.");

  const sid = String(data.studentId || "").trim().toUpperCase();
  const roll = Number(data.roll);
  const name = String(data.name || "").trim();
  const cls = normalizeClass_(data.className);

  if (!sid || !name || !cls || isNaN(roll) || roll < 1) {
    throw new Error("Student ID, Roll No, Name এবং Class সঠিকভাবে দিন।");
  }

  const all = getAllStudents_();
  if (all.some(s => s.studentId.toUpperCase() === sid)) {
    throw new Error("এই Student ID (" + sid + ") আগে থেকেই আছে।");
  }
  if (all.some(s => s.className === cls && s.roll === roll)) {
    throw new Error("Class " + cls + "-এ Roll No " + roll + " আগে থেকেই আছে।");
  }

  sh.appendRow([sid, roll, name, cls]);
  resequenceClassRolls_(cls, sid, roll);
  syncAllTermMarksWithStudents_();
  return { success: true, message: name + " সফলভাবে যোগ হয়েছে।" };
}

function updateStudent_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Students");
  if (!sh) throw new Error("Students sheet not found.");

  const sid = String(data.studentId || "").trim();
  const roll = Number(data.roll);
  const name = String(data.name || "").trim();
  const cls = normalizeClass_(data.className);

  if (!sid || !name || !cls || isNaN(roll) || roll < 1) {
    throw new Error("সঠিক তথ্য দিন।");
  }

  const vals = sh.getDataRange().getValues();
  let oldClass = "";
  let foundRow = -1;
  for (let i = 1; i < vals.length; i++) {
    if (String(vals[i][0] || "").trim() === sid) {
      oldClass = normalizeClass_(vals[i][3]);
      foundRow = i + 1;
      break;
    }
  }
  if (foundRow < 0) throw new Error("Student পাওয়া যায়নি: " + sid);

  sh.getRange(foundRow, 2, 1, 3).setValues([[roll, name, cls]]);
  if (oldClass && oldClass !== cls) {
    resequenceClassRolls_(oldClass);
  }
  resequenceClassRolls_(cls, sid, roll);
  syncAllTermMarksWithStudents_();
  return { success: true, message: "Student তথ্য আপডেট হয়েছে।" };
}

function deleteStudent_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Students");
  if (!sh) throw new Error("Students sheet not found.");
  const sid = String(data.studentId || "").trim();
  const vals = sh.getDataRange().getValues();
  let deletedClass = "";

  for (let i = vals.length - 1; i >= 1; i--) {
    if (String(vals[i][0] || "").trim() === sid) {
      deletedClass = normalizeClass_(vals[i][3]);
      sh.deleteRow(i + 1);
      break;
    }
  }
  if (!deletedClass) throw new Error("Student পাওয়া যায়নি।");

  // Clean student marks from T1, T2, T3 sheets
  ["First_Term_Marks", "Second_Term_Marks", "Third_Term_Marks"].forEach(mName => {
    const mSh = ss.getSheetByName(mName);
    if (!mSh || mSh.getLastRow() < 2) return;
    const mVals = mSh.getDataRange().getValues();
    const keep = [mVals[0]];
    for (let i = 1; i < mVals.length; i++) {
      if (String(mVals[i][3] || "").trim() !== sid) keep.push(mVals[i]);
    }
    if (keep.length !== mVals.length) {
      mSh.clearContents();
      mSh.getRange(1, 1, keep.length, keep[0].length).setValues(keep);
    }
  });

  resequenceClassRolls_(deletedClass);
  syncAllTermMarksWithStudents_();
  return { success: true, message: "Student সফলভাবে ডিলিট হয়েছে।" };
}

function resequenceClassRolls_(className, preferredStudentId, preferredRoll) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Students");
  if (!sh || sh.getLastRow() < 2) return;
  const vals = sh.getDataRange().getValues();
  const classRows = [];
  for (let i = 1; i < vals.length; i++) {
    if (normalizeClass_(vals[i][3]) === className) {
      classRows.push({ rowIndex: i + 1, sid: String(vals[i][0]).trim(), roll: Number(vals[i][1]) || 9999 });
    }
  }
  classRows.sort((a, b) => {
    if (a.roll !== b.roll) return a.roll - b.roll;
    if (preferredStudentId && a.sid === preferredStudentId) return -1;
    if (preferredStudentId && b.sid === preferredStudentId) return 1;
    return a.sid.localeCompare(b.sid);
  });
  classRows.forEach((item, idx) => {
    sh.getRange(item.rowIndex, 2).setValue(idx + 1);
  });
}

function syncAllTermMarksWithStudents_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const stuMap = {};
  getAllStudents_().forEach(s => { stuMap[s.studentId] = s; });

  ["First_Term_Marks", "Second_Term_Marks", "Third_Term_Marks"].forEach(mName => {
    const sh = ss.getSheetByName(mName);
    if (!sh || sh.getLastRow() < 2) return;
    const vals = sh.getDataRange().getValues();
    let changed = false;
    for (let i = 1; i < vals.length; i++) {
      const sid = String(vals[i][3] || "").trim();
      const stu = stuMap[sid];
      if (stu) {
        if (normalizeClass_(vals[i][1]) !== stu.className || Number(vals[i][4]) !== stu.roll || String(vals[i][5]).trim() !== stu.name) {
          vals[i][1] = stu.className;
          vals[i][4] = stu.roll;
          vals[i][5] = stu.name;
          changed = true;
        }
      }
    }
    if (changed) {
      sh.getRange(1, 1, vals.length, vals[0].length).setValues(vals);
    }
  });
}

// ============================================================
// SUBJECTS MANAGEMENT (CORE & OPTIONAL + TERM FULL MARKS)
// ============================================================

function getAllSubjects_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Subjects");
  if (!sh) return [];
  upgradeSubjectsSheetIfNeeded_(sh);
  const data = sh.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    const cls = normalizeClass_(r[0]);
    const sub = String(r[1] || "").trim();
    if (!cls || !sub) continue;
    const type = String(r[2] || "Core").trim().toLowerCase() === "optional" ? "Optional" : "Core";
    const order = Number(r[3]) || i;
    const t1 = Number(r[4]) || 50;
    const t2 = Number(r[5]) || 50;
    const t3 = Number(r[6]) || 100;
    const grp = String(r[9] || "").trim().toUpperCase() || inferSubjectGroup_(sub, order);
    list.push({
      rowNumber: i + 1,
      className: cls,
      subject: sub,
      subjectType: type,
      displayOrder: order,
      t1FullMarks: t1,
      t2FullMarks: t2,
      t3FullMarks: t3,
      annualFullMarks: t1 + t2 + t3,
      teacherInitials: String(r[7] || "").trim(),
      teacherName: String(r[8] || "").trim(),
      subjectGroup: grp
    });
  }
  list.sort((a, b) => {
    const ia = CLASS_ORDER.indexOf(a.className);
    const ib = CLASS_ORDER.indexOf(b.className);
    if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    if (a.subjectType !== b.subjectType) return a.subjectType === "Core" ? -1 : 1;
    return a.displayOrder - b.displayOrder;
  });
  return list;
}

function getSubjects_(className, session, forMarksEntry) {
  const cls = normalizeClass_(className);
  let list = getAllSubjects_().filter(s => s.className === cls);
  if (forMarksEntry && session && session.role !== "ADMIN") {
    list = list.filter(s => isSubjectAllowedForSession_(session, cls, s));
  }
  return list;
}

function getSubjectFullMarksForTerm_(subjectObj, term) {
  if (term === "T1") return Number(subjectObj.t1FullMarks) || 50;
  if (term === "T2") return Number(subjectObj.t2FullMarks) || 50;
  if (term === "T3") return Number(subjectObj.t3FullMarks) || 100;
  return (Number(subjectObj.t1FullMarks) || 50) + (Number(subjectObj.t2FullMarks) || 50) + (Number(subjectObj.t3FullMarks) || 100);
}

function addSubject_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Subjects");
  if (!sh) throw new Error("Subjects sheet not found.");
  upgradeSubjectsSheetIfNeeded_(sh);

  const cls = normalizeClass_(data.className);
  const sub = String(data.subject || "").trim();
  const type = String(data.subjectType || "Optional").trim().toLowerCase() === "core" ? "Core" : "Optional";
  const t1 = Number(data.t1FullMarks) || 50;
  const t2 = Number(data.t2FullMarks) || 50;
  const t3 = Number(data.t3FullMarks) || 100;
  const grp = String(data.subjectGroup || "GRP6").trim().toUpperCase();
  const tName = String(data.teacherName || "").trim();

  if (!cls || !sub) throw new Error("Class এবং Subject Name দিন।");

  const existing = getAllSubjects_().filter(s => s.className === cls);
  if (existing.some(s => s.subject.toLowerCase() === sub.toLowerCase())) {
    throw new Error("Class " + cls + "-এ '" + sub + "' বিষয়টি আগে থেকেই আছে।");
  }
  const nextOrder = Number(data.displayOrder) || (existing.length + 1);
  sh.appendRow([cls, sub, type, nextOrder, t1, t2, t3, "", tName, grp]);
  return { success: true, message: sub + " (" + type + ") সফলভাবে যোগ হয়েছে।" };
}

function updateSubject_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Subjects");
  if (!sh) throw new Error("Subjects sheet not found.");
  upgradeSubjectsSheetIfNeeded_(sh);

  const rowNumber = Number(data.rowNumber);
  if (!rowNumber || rowNumber < 2 || rowNumber > sh.getLastRow()) {
    throw new Error("সঠিক Subject নির্বাচন করুন।");
  }

  const oldRow = sh.getRange(rowNumber, 1, 1, 10).getValues()[0];
  const cls = normalizeClass_(oldRow[0]);
  const oldName = String(oldRow[1] || "").trim();
  const newName = String(data.subject || oldName).trim();
  const type = String(data.subjectType || oldRow[2] || "Core").trim().toLowerCase() === "optional" ? "Optional" : "Core";
  const order = Number(data.displayOrder) || Number(oldRow[3]) || 1;
  const t1 = Number(data.t1FullMarks) || Number(oldRow[4]) || 50;
  const t2 = Number(data.t2FullMarks) || Number(oldRow[5]) || 50;
  const t3 = Number(data.t3FullMarks) || Number(oldRow[6]) || 100;
  const grp = String(data.subjectGroup || oldRow[9] || "GRP1").trim().toUpperCase();
  const tName = data.teacherName !== undefined ? String(data.teacherName).trim() : String(oldRow[8] || "").trim();

  if (!newName) throw new Error("Subject Name ফাঁকা রাখা যাবে না।");

  sh.getRange(rowNumber, 1, 1, 10).setValues([[
    cls, newName, type, order, t1, t2, t3, oldRow[7] || "", tName, grp
  ]]);

  // Propagate renamed subject across all 3 term marks sheets
  if (oldName !== newName) {
    ["First_Term_Marks", "Second_Term_Marks", "Third_Term_Marks"].forEach(mName => {
      const mSh = ss.getSheetByName(mName);
      if (!mSh || mSh.getLastRow() < 2) return;
      const vals = mSh.getDataRange().getValues();
      let changed = false;
      for (let i = 1; i < vals.length; i++) {
        if (normalizeClass_(vals[i][1]) === cls && String(vals[i][2]).trim() === oldName) {
          vals[i][2] = newName;
          changed = true;
        }
      }
      if (changed) mSh.getRange(1, 1, vals.length, vals[0].length).setValues(vals);
    });
  }

  return { success: true, message: "Subject সফলভাবে আপডেট হয়েছে।" };
}

function deleteSubject_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Subjects");
  if (!sh) throw new Error("Subjects sheet not found.");
  const rowNumber = Number(data.rowNumber);
  if (!rowNumber || rowNumber < 2 || rowNumber > sh.getLastRow()) {
    throw new Error("সঠিক Subject নির্বাচন করুন।");
  }
  sh.deleteRow(rowNumber);
  return { success: true, message: "Subject ডিলিট হয়েছে।" };
}

// ============================================================
// MARKS ENTRY & UPDATE (TERM-AWARE + VALIDATED)
// ============================================================

function getMarksForEntry_(term, className, subject) {
  if (term === "ANNUAL") throw new Error("Annual Result-এ আলাদা Marks Entry নেই।");
  const cls = normalizeClass_(className);
  const sub = String(subject || "").trim();
  const subObj = getAllSubjects_().find(s => s.className === cls && s.subject === sub);
  if (!subObj) throw new Error("Subject পাওয়া যায়নি।");

  const fullMarks = getSubjectFullMarksForTerm_(subObj, term);
  const students = getStudents_(cls);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const mSh = ss.getSheetByName(TERMS[term].marksSheet);
  const markMap = {};
  let lastTeacher = subObj.teacherName || "";

  if (mSh && mSh.getLastRow() >= 2) {
    const data = mSh.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (normalizeClass_(data[i][1]) === cls && String(data[i][2]).trim() === sub) {
        const sid = String(data[i][3]).trim();
        markMap[sid] = data[i][6];
        if (data[i][7]) lastTeacher = String(data[i][7]).trim();
      }
    }
  }

  return {
    term: term,
    className: cls,
    subject: sub,
    subjectType: subObj.subjectType,
    fullMarks: fullMarks,
    teacher: lastTeacher,
    students: students.map(s => ({
      studentId: s.studentId,
      roll: s.roll,
      name: s.name,
      marks: markMap[s.studentId] !== undefined && markMap[s.studentId] !== "" ? markMap[s.studentId] : ""
    }))
  };
}

function saveMarks_(term, formData, session) {
  if (term === "ANNUAL") throw new Error("Annual Result স্বয়ংক্রিয়ভাবে তৈরি হয়।");
  const cls = normalizeClass_(formData.className);
  const sub = String(formData.subject || "").trim();
  const teacher = String(formData.teacher || session.displayName || "").trim();
  const entries = Array.isArray(formData.marks) ? formData.marks : [];

  const subObj = getAllSubjects_().find(s => s.className === cls && s.subject === sub);
  if (!subObj) throw new Error("Subject পাওয়া যায়নি।");
  const fullMarks = getSubjectFullMarksForTerm_(subObj, term);

  // Validate all marks strictly before writing anything
  const stuMap = {};
  getStudents_(cls).forEach(s => { stuMap[s.studentId] = s; });

  const cleanEntries = {};
  entries.forEach(item => {
    const sid = String(item.studentId || "").trim();
    if (!stuMap[sid]) return;
    if (item.marks === "" || item.marks === null || item.marks === undefined) {
      cleanEntries[sid] = ""; // allow clearing an accidental entry
      return;
    }
    const num = Number(item.marks);
    if (isNaN(num) || num < 0 || num > fullMarks) {
      throw new Error(stuMap[sid].name + " (Roll " + stuMap[sid].roll + ")-এর নম্বর 0 থেকে " + fullMarks + "-এর মধ্যে হতে হবে।");
    }
    cleanEntries[sid] = num;
  });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const mName = TERMS[term].marksSheet;
  let mSh = ss.getSheetByName(mName);
  if (!mSh) {
    initializeThreeTermSystem();
    mSh = ss.getSheetByName(mName);
  }

  const data = mSh.getDataRange().getValues();
  const headers = data.length ? data[0] : [
    "Submission Time", "Class", "Subject", "Student ID",
    "Roll No", "Student Name", "Marks", "Teacher", "Entered By"
  ];
  const keepRows = [headers];
  for (let i = 1; i < data.length; i++) {
    const rCls = normalizeClass_(data[i][1]);
    const rSub = String(data[i][2] || "").trim();
    if (rCls === cls && rSub === sub) continue; // replace cleanly (no duplicates!)
    keepRows.push(data[i]);
  }

  const now = new Date();
  let savedCount = 0;
  Object.keys(cleanEntries).forEach(sid => {
    const val = cleanEntries[sid];
    if (val === "") return; // do not store blank as 0
    const stu = stuMap[sid];
    keepRows.push([now, cls, sub, sid, stu.roll, stu.name, val, teacher, session.username]);
    savedCount++;
  });

  mSh.clearContents();
  mSh.getRange(1, 1, keepRows.length, headers.length).setValues(keepRows);

  // Auto-update term master result and combined annual result
  buildTermMasterResult_(term);
  buildAnnualResult_();

  return {
    success: true,
    savedCount: savedCount,
    message: TERMS[term].shortName + " — " + sub + " (" + savedCount + " জন ছাত্রছাত্রীর নম্বর) সফলভাবে Save হয়েছে।"
  };
}

function getStudentMarksForEdit_(term, studentId) {
  if (term === "ANNUAL") throw new Error("Annual নম্বর এডিট করতে নির্দিষ্ট টার্ম (1st/2nd/3rd Term) নির্বাচন করুন।");
  const sid = String(studentId || "").trim();
  const stu = getAllStudents_().find(s => s.studentId === sid);
  if (!stu) throw new Error("Student পাওয়া যায়নি।");

  const subjects = getSubjects_(stu.className);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const mSh = ss.getSheetByName(TERMS[term].marksSheet);
  const markMap = {};
  if (mSh && mSh.getLastRow() >= 2) {
    const data = mSh.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][3]).trim() === sid) {
        markMap[String(data[i][2]).trim()] = data[i][6];
      }
    }
  }

  return {
    term: term,
    student: stu,
    subjects: subjects.map(s => ({
      subject: s.subject,
      subjectType: s.subjectType,
      fullMarks: getSubjectFullMarksForTerm_(s, term),
      marks: markMap[s.subject] !== undefined && markMap[s.subject] !== "" ? markMap[s.subject] : ""
    }))
  };
}

function updateStudentMarks_(term, data, session) {
  if (term === "ANNUAL") throw new Error("Annual নম্বর সরাসরি এডিট করা যায় না।");
  const sid = String(data.studentId || "").trim();
  const stu = getAllStudents_().find(s => s.studentId === sid);
  if (!stu) throw new Error("Student পাওয়া যায়নি।");

  const subjects = getSubjects_(stu.className);
  const subMap = {};
  subjects.forEach(s => { subMap[s.subject] = s; });

  const incoming = data.marks || {};
  Object.keys(incoming).forEach(subName => {
    const subObj = subMap[subName];
    if (!subObj) return;
    const fm = getSubjectFullMarksForTerm_(subObj, term);
    const v = incoming[subName];
    if (v === "" || v === null || v === undefined) return;
    const n = Number(v);
    if (isNaN(n) || n < 0 || n > fm) {
      throw new Error(subName + "-এর নম্বর 0 থেকে " + fm + "-এর মধ্যে হতে হবে।");
    }
  });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const mSh = ss.getSheetByName(TERMS[term].marksSheet);
  const vals = mSh.getDataRange().getValues();
  const headers = vals[0];
  const keep = [headers];
  for (let i = 1; i < vals.length; i++) {
    if (String(vals[i][3]).trim() === sid) continue;
    keep.push(vals[i]);
  }
  const now = new Date();
  Object.keys(incoming).forEach(subName => {
    const v = incoming[subName];
    if (v === "" || v === null || v === undefined || !subMap[subName]) return;
    keep.push([now, stu.className, subName, sid, stu.roll, stu.name, Number(v), session.displayName, session.username]);
  });

  mSh.clearContents();
  mSh.getRange(1, 1, keep.length, headers.length).setValues(keep);

  buildTermMasterResult_(term);
  buildAnnualResult_();
  return { success: true, message: stu.name + "-এর " + TERMS[term].shortName + " নম্বর আপডেট হয়েছে।" };
}

// ============================================================
// GRADING, RESULT CALCULATION & RANKING ENGINE
// ============================================================

function normalizeGradePercentage_(percentage) {
  const p = Number(percentage) || 0;
  const whole = Math.floor(p);
  return (p - whole) >= 0.5 ? whole + 1 : whole;
}

function calculateGrade_(percentage) {
  const p = normalizeGradePercentage_(percentage);
  if (p >= 90) return "AA";
  if (p >= 80) return "A+";
  if (p >= 60) return "A";
  if (p >= 45) return "B+";
  if (p >= 35) return "B";
  if (p >= 25) return "C";
  return "D";
}

function getPerformanceIndicator_(grade) {
  switch (String(grade || "").trim()) {
    case "AA": return "Outstanding";
    case "A+": return "Excellent";
    case "A": return "Very Good";
    case "B+": return "Good";
    case "B": return "Satisfactory";
    case "C": return "Marginal";
    default: return "Disqualified";
  }
}

function getResultStatus_(percentage) {
  return (Number(percentage) || 0) >= 25 ? "Passed" : "Failed";
}

function loadTermMarksMap_(term) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(TERMS[term].marksSheet);
  const map = {}; // sid -> { subjectName: numericMark }
  if (!sh || sh.getLastRow() < 2) return map;
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const sid = String(data[i][3] || "").trim();
    const sub = String(data[i][2] || "").trim();
    const val = data[i][6];
    if (!sid || !sub || val === "" || val === null || val === undefined) continue;
    const num = Number(val);
    if (isNaN(num)) continue;
    if (!map[sid]) map[sid] = {};
    map[sid][sub] = num;
  }
  return map;
}

function computeTermResultsData_(term) {
  const students = getAllStudents_();
  const allSubjects = getAllSubjects_();
  const marksMap = loadTermMarksMap_(term);

  const subsByClass = {};
  allSubjects.forEach(s => {
    if (!subsByClass[s.className]) subsByClass[s.className] = [];
    subsByClass[s.className].push(s);
  });

  const rows = students.map(stu => {
    const clsSubs = subsByClass[stu.className] || [];
    const coreSubs = clsSubs.filter(s => s.subjectType === "Core");
    const optSubs = clsSubs.filter(s => s.subjectType === "Optional");
    const sMarks = marksMap[stu.studentId] || {};

    let coreTotal = 0;
    let coreFull = 0;
    let enteredCoreCount = 0;
    const subjectDetails = [];
    const optionalDetails = [];

    coreSubs.forEach(s => {
      const fm = getSubjectFullMarksForTerm_(s, term);
      coreFull += fm;
      const hasMark = sMarks[s.subject] !== undefined;
      const mk = hasMark ? sMarks[s.subject] : null;
      if (hasMark) {
        coreTotal += mk;
        enteredCoreCount++;
      }
      subjectDetails.push({
        subject: s.subject,
        subjectType: "Core",
        fullMarks: fm,
        marks: mk,
        grade: hasMark ? calculateGrade_((mk / fm) * 100) : "-"
      });
    });

    optSubs.forEach(s => {
      const fm = getSubjectFullMarksForTerm_(s, term);
      const hasMark = sMarks[s.subject] !== undefined;
      const mk = hasMark ? sMarks[s.subject] : null;
      optionalDetails.push({
        subject: s.subject,
        subjectType: "Optional",
        fullMarks: fm,
        marks: mk,
        grade: hasMark ? calculateGrade_((mk / fm) * 100) : "-"
      });
    });

    const isComplete = coreSubs.length > 0 && enteredCoreCount === coreSubs.length;
    const hasAnyMarks = enteredCoreCount > 0;
    const pct = (coreFull > 0 && hasAnyMarks) ? Number(((coreTotal / coreFull) * 100).toFixed(2)) : 0;
    const grade = hasAnyMarks ? calculateGrade_(pct) : "-";
    const status = !hasAnyMarks ? "Pending" : (isComplete ? getResultStatus_(pct) : "Incomplete");

    return {
      studentId: stu.studentId,
      roll: stu.roll,
      name: stu.name,
      className: stu.className,
      subjects: subjectDetails,
      optionalSubjects: optionalDetails,
      total: hasAnyMarks ? coreTotal : "",
      fullMarks: coreFull,
      percentage: hasAnyMarks ? pct : "",
      grade: grade,
      status: status,
      isComplete: isComplete,
      hasAnyMarks: hasAnyMarks,
      rank: "-"
    };
  });

  // Class-wise Standard Competition Tie-Rank (1, 2, 2, 4) based ONLY on Core Total
  const byClass = {};
  rows.forEach(r => {
    if (!byClass[r.className]) byClass[r.className] = [];
    if (r.hasAnyMarks) byClass[r.className].push(r);
  });
  Object.values(byClass).forEach(list => {
    list.sort((a, b) => Number(b.total) - Number(a.total));
    let prev = null;
    let rank = 0;
    list.forEach((item, idx) => {
      if (prev === null || Number(item.total) < prev) {
        rank = idx + 1;
      }
      item.rank = rank;
      prev = Number(item.total);
    });
  });

  return rows;
}

function buildTermMasterResult_(term) {
  if (term === "ANNUAL") return buildAnnualResult_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shName = TERMS[term].resultSheet;
  let sh = ss.getSheetByName(shName);
  if (!sh) sh = ss.insertSheet(shName);

  const rows = computeTermResultsData_(term);
  const allSubNames = [];
  getAllSubjects_().forEach(s => {
    if (allSubNames.indexOf(s.subject) < 0) allSubNames.push(s.subject);
  });

  const headers = ["Student ID", "Roll No", "Student Name", "Class"]
    .concat(allSubNames)
    .concat(["Total", "Full Marks", "Percentage", "Grade", "Status", "Rank"]);

  const out = [headers];
  rows.forEach(r => {
    const subLookup = {};
    r.subjects.forEach(s => { subLookup[s.subject] = s.marks === null ? "" : s.marks; });
    r.optionalSubjects.forEach(s => { subLookup[s.subject] = s.marks === null ? "" : s.marks; });
    const line = [r.studentId, r.roll, r.name, r.className];
    allSubNames.forEach(sn => line.push(subLookup[sn] !== undefined ? subLookup[sn] : ""));
    line.push(r.total, r.fullMarks, r.percentage, r.grade, r.status, r.rank);
    out.push(line);
  });

  sh.clearContents();
  sh.getRange(1, 1, out.length, headers.length).setValues(out);
  sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  sh.setFrozenRows(1);
  return { success: true, term: term, count: rows.length };
}

function computeAnnualResultsData_() {
  const students = getAllStudents_();
  const allSubjects = getAllSubjects_();
  const t1Map = loadTermMarksMap_("T1");
  const t2Map = loadTermMarksMap_("T2");
  const t3Map = loadTermMarksMap_("T3");

  const subsByClass = {};
  allSubjects.forEach(s => {
    if (!subsByClass[s.className]) subsByClass[s.className] = [];
    subsByClass[s.className].push(s);
  });

  const rows = students.map(stu => {
    const clsSubs = subsByClass[stu.className] || [];
    const coreSubs = clsSubs.filter(s => s.subjectType === "Core");
    const optSubs = clsSubs.filter(s => s.subjectType === "Optional");
    const m1 = t1Map[stu.studentId] || {};
    const m2 = t2Map[stu.studentId] || {};
    const m3 = t3Map[stu.studentId] || {};

    let annualTotal = 0;
    let annualFull = 0;
    let missingT1 = false, missingT2 = false, missingT3 = false;
    const subjectDetails = [];
    const optionalDetails = [];

    coreSubs.forEach(s => {
      const fm1 = Number(s.t1FullMarks) || 50;
      const fm2 = Number(s.t2FullMarks) || 50;
      const fm3 = Number(s.t3FullMarks) || 100;
      const fmAnn = fm1 + fm2 + fm3;
      annualFull += fmAnn;

      const v1 = m1[s.subject] !== undefined ? m1[s.subject] : null;
      const v2 = m2[s.subject] !== undefined ? m2[s.subject] : null;
      const v3 = m3[s.subject] !== undefined ? m3[s.subject] : null;
      if (v1 === null) missingT1 = true;
      if (v2 === null) missingT2 = true;
      if (v3 === null) missingT3 = true;

      const subComplete = v1 !== null && v2 !== null && v3 !== null;
      const subTotal = subComplete ? (v1 + v2 + v3) : null;
      if (subComplete) annualTotal += subTotal;

      subjectDetails.push({
        subject: s.subject,
        subjectType: "Core",
        t1Full: fm1, t2Full: fm2, t3Full: fm3, fullMarks: fmAnn,
        t1Marks: v1, t2Marks: v2, t3Marks: v3,
        marks: subTotal,
        grade: subComplete ? calculateGrade_((subTotal / fmAnn) * 100) : "Pending"
      });
    });

    optSubs.forEach(s => {
      const fm1 = Number(s.t1FullMarks) || 50;
      const fm2 = Number(s.t2FullMarks) || 50;
      const fm3 = Number(s.t3FullMarks) || 100;
      const fmAnn = fm1 + fm2 + fm3;
      const v1 = m1[s.subject] !== undefined ? m1[s.subject] : null;
      const v2 = m2[s.subject] !== undefined ? m2[s.subject] : null;
      const v3 = m3[s.subject] !== undefined ? m3[s.subject] : null;
      const hasAny = v1 !== null || v2 !== null || v3 !== null;
      const subTotal = hasAny ? ((v1 || 0) + (v2 || 0) + (v3 || 0)) : null;
      optionalDetails.push({
        subject: s.subject,
        subjectType: "Optional",
        t1Full: fm1, t2Full: fm2, t3Full: fm3, fullMarks: fmAnn,
        t1Marks: v1, t2Marks: v2, t3Marks: v3,
        marks: subTotal,
        grade: subTotal !== null ? calculateGrade_((subTotal / fmAnn) * 100) : "-"
      });
    });

    const missingTerms = [];
    if (missingT1) missingTerms.push("First Term");
    if (missingT2) missingTerms.push("Second Term");
    if (missingT3) missingTerms.push("Third Term");

    const isComplete = coreSubs.length > 0 && missingTerms.length === 0;
    const pct = (isComplete && annualFull > 0) ? Number(((annualTotal / annualFull) * 100).toFixed(2)) : "";
    const grade = isComplete ? calculateGrade_(pct) : "Pending";
    const status = isComplete ? getResultStatus_(pct) : ("Pending (" + missingTerms.join(", ") + ")");

    return {
      studentId: stu.studentId,
      roll: stu.roll,
      name: stu.name,
      className: stu.className,
      subjects: subjectDetails,
      optionalSubjects: optionalDetails,
      total: isComplete ? annualTotal : "",
      fullMarks: annualFull,
      percentage: pct,
      grade: grade,
      status: status,
      isComplete: isComplete,
      missingTerms: missingTerms,
      rank: "Pending"
    };
  });

  // Annual Rank ONLY for Complete students (never ranks incomplete/missing term data!)
  const byClass = {};
  rows.forEach(r => {
    if (!byClass[r.className]) byClass[r.className] = [];
    if (r.isComplete) byClass[r.className].push(r);
  });
  Object.values(byClass).forEach(list => {
    list.sort((a, b) => Number(b.total) - Number(a.total));
    let prev = null;
    let rank = 0;
    list.forEach((item, idx) => {
      if (prev === null || Number(item.total) < prev) {
        rank = idx + 1;
      }
      item.rank = rank;
      prev = Number(item.total);
    });
  });

  return rows;
}

function buildAnnualResult_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName("Annual_Result");
  if (!sh) sh = ss.insertSheet("Annual_Result");

  const rows = computeAnnualResultsData_();
  const headers = [
    "Student ID", "Roll No", "Student Name", "Class",
    "Annual Total", "Annual Full Marks", "Percentage", "Grade", "Status", "Annual Rank"
  ];
  const out = [headers];
  rows.forEach(r => {
    out.push([
      r.studentId, r.roll, r.name, r.className,
      r.total, r.fullMarks, r.percentage, r.grade, r.status, r.rank
    ]);
  });

  sh.clearContents();
  sh.getRange(1, 1, out.length, headers.length).setValues(out);
  sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  sh.setFrozenRows(1);
  return { success: true, term: "ANNUAL", count: rows.length };
}

function rebuildAllResults_() {
  buildTermMasterResult_("T1");
  buildTermMasterResult_("T2");
  buildTermMasterResult_("T3");
  buildAnnualResult_();
  return { success: true, message: "সকল Term এবং Combined Annual Result পুনরায় হিসাব করা হয়েছে।" };
}

// ============================================================
// WEB DATA ENDPOINTS (DASHBOARD, MASTER RESULT, RANK LIST)
// ============================================================

function getDashboardData_(term) {
  const rows = term === "ANNUAL" ? computeAnnualResultsData_() : computeTermResultsData_(term);
  let totalStudents = rows.length;
  let completedCount = 0;
  let passedCount = 0;
  let failedCount = 0;
  let pendingCount = 0;
  let pctSum = 0;
  let highestTotal = 0;
  let highestFull = term === "ANNUAL" ? 1200 : (term === "T3" ? 600 : 300);

  const classMap = {};
  CLASS_ORDER.forEach(c => {
    classMap[c] = { className: c, students: 0, completed: 0, passed: 0, failed: 0, pending: 0, pctSum: 0, highest: 0 };
  });

  rows.forEach(r => {
    if (!classMap[r.className]) {
      classMap[r.className] = { className: r.className, students: 0, completed: 0, passed: 0, failed: 0, pending: 0, pctSum: 0, highest: 0 };
    }
    const c = classMap[r.className];
    c.students++;
    const counted = term === "ANNUAL" ? r.isComplete : r.hasAnyMarks;
    if (counted) {
      completedCount++;
      c.completed++;
      const p = Number(r.percentage) || 0;
      pctSum += p;
      c.pctSum += p;
      const tot = Number(r.total) || 0;
      if (tot > highestTotal) { highestTotal = tot; highestFull = r.fullMarks || highestFull; }
      if (tot > c.highest) c.highest = tot;
      if (p >= 25) { passedCount++; c.passed++; } else { failedCount++; c.failed++; }
    } else {
      pendingCount++;
      c.pending++;
    }
  });

  const classStats = CLASS_ORDER.map(cn => {
    const c = classMap[cn];
    return {
      className: cn,
      students: c.students,
      completed: c.completed,
      pending: c.pending,
      passed: c.passed,
      failed: c.failed,
      averagePercentage: c.completed ? Number((c.pctSum / c.completed).toFixed(2)) : 0,
      highestTotal: c.highest
    };
  });

  return {
    term: term,
    termName: TERMS[term].name,
    totalStudents: totalStudents,
    completedCount: completedCount,
    pendingCount: pendingCount,
    passedCount: passedCount,
    failedCount: failedCount,
    averagePercentage: completedCount ? Number((pctSum / completedCount).toFixed(2)) : 0,
    highestTotal: highestTotal,
    highestFull: highestFull,
    classStats: classStats
  };
}

function getMasterResultForWeb_(term, className) {
  const cls = normalizeClass_(className);
  const rows = term === "ANNUAL" ? computeAnnualResultsData_() : computeTermResultsData_(term);
  const filtered = cls ? rows.filter(r => r.className === cls) : rows;
  return {
    term: term,
    termName: TERMS[term].name,
    rows: filtered
  };
}

function getStudentResultForWeb_(term, studentId) {
  const sid = String(studentId || "").trim();
  const rows = term === "ANNUAL" ? computeAnnualResultsData_() : computeTermResultsData_(term);
  const stu = rows.find(r => r.studentId === sid);
  if (!stu) throw new Error("Student পাওয়া যায়নি: " + sid);
  return {
    term: term,
    termName: TERMS[term].name,
    schoolName: SCHOOL_NAME,
    academicYear: ACADEMIC_YEAR,
    student: stu
  };
}

function getRankListForWeb_(term, className) {
  const cls = normalizeClass_(className);
  if (!cls) throw new Error("Class নির্বাচন করুন।");
  const rows = (term === "ANNUAL" ? computeAnnualResultsData_() : computeTermResultsData_(term))
    .filter(r => r.className === cls);

  rows.sort((a, b) => {
    const ra = Number(a.rank);
    const rb = Number(b.rank);
    const aValid = !isNaN(ra);
    const bValid = !isNaN(rb);
    if (aValid && bValid && ra !== rb) return ra - rb;
    if (aValid && !bValid) return -1;
    if (!aValid && bValid) return 1;
    return a.roll - b.roll;
  });

  return {
    term: term,
    termName: TERMS[term].name,
    className: cls,
    rows: rows
  };
}

// ============================================================
// MARKSHEET & PDF GENERATION (TERM + COMBINED ANNUAL + BULK ZIP)
// ============================================================

function validatePublishDate_(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("Result Publish Date নির্বাচন করুন।");
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  return Utilities.formatDate(d, "Asia/Kolkata", "dd MMMM, yyyy");
}

function classNameInWords_(className) {
  const map = { "1": "ONE", "2": "TWO", "3": "THREE", "4": "FOUR", "5": "FIVE", "6": "SIX", "7": "SEVEN" };
  return map[String(className).trim()] || String(className).trim().toUpperCase();
}

function renderMarksheetOnSheet_(sheet, term, student, publishDate) {
  const isAnnual = term === "ANNUAL";
  const cols = isAnnual ? 6 : 4;
  sheet.clear();
  sheet.setHiddenGridlines(true);

  if (isAnnual) {
    sheet.setColumnWidth(1, 210);
    sheet.setColumnWidth(2, 85);
    sheet.setColumnWidth(3, 85);
    sheet.setColumnWidth(4, 90);
    sheet.setColumnWidth(5, 95);
    sheet.setColumnWidth(6, 75);
  } else {
    sheet.setColumnWidth(1, 260);
    sheet.setColumnWidth(2, 125);
    sheet.setColumnWidth(3, 135);
    sheet.setColumnWidth(4, 115);
  }

  let r = 1;
  // Header
  sheet.getRange(r, 1, 1, cols).merge().setValue(SCHOOL_NAME)
    .setFontSize(14).setFontWeight("bold").setHorizontalAlignment("center");
  sheet.setRowHeight(r, 26); r++;

  sheet.getRange(r, 1, 1, cols).merge().setValue(isAnnual ? "ANNUAL MARKSHEET" : "MARKSHEET")
    .setFontSize(15).setFontWeight("bold").setHorizontalAlignment("center");
  sheet.setRowHeight(r, 24); r++;

  sheet.getRange(r, 1, 1, cols).merge().setValue(TERMS[term].name + " (Academic Year " + ACADEMIC_YEAR + ")")
    .setFontSize(11).setFontWeight("bold").setHorizontalAlignment("center");
  sheet.setRowHeight(r, 20); r += 2;

  // Student Info Box
  const infoStart = r;
  const infoRows = [
    ["Student ID", student.studentId, "Class", student.className],
    ["Student Name", student.name, "Roll No", student.roll],
    ["Examination", TERMS[term].name, "Result Status", student.status]
  ];
  infoRows.forEach(ir => {
    sheet.getRange(r, 1).setValue(ir[0]).setFontWeight("bold");
    if (isAnnual) {
      sheet.getRange(r, 2, 1, 2).merge().setValue(ir[1]).setHorizontalAlignment("left");
      sheet.getRange(r, 4).setValue(ir[2]).setFontWeight("bold");
      sheet.getRange(r, 5, 1, 2).merge().setValue(ir[3]).setHorizontalAlignment("center");
    } else {
      sheet.getRange(r, 2).setValue(ir[1]).setHorizontalAlignment("left");
      sheet.getRange(r, 3).setValue(ir[2]).setFontWeight("bold");
      sheet.getRange(r, 4).setValue(ir[3]).setHorizontalAlignment("center");
    }
    sheet.setRowHeight(r, 22);
    r++;
  });
  sheet.getRange(infoStart, 1, 3, cols)
    .setBorder(true, true, true, true, true, true, "#000000", SpreadsheetApp.BorderStyle.SOLID)
    .setFontSize(11).setVerticalAlignment("middle").setWrap(true);
  r++;

  // Core Subjects Table
  const tblStart = r;
  if (isAnnual) {
    sheet.getRange(r, 1, 1, 6).setValues([[
      "CORE SUBJECT", "1ST TERM (50)", "2ND TERM (50)", "3RD TERM (100)", "ANNUAL (200)", "GRADE"
    ]]).setFontWeight("bold").setHorizontalAlignment("center").setBackground("#f3f4f6");
    sheet.setRowHeight(r, 26); r++;
    student.subjects.forEach(s => {
      sheet.getRange(r, 1, 1, 6).setValues([[
        s.subject,
        s.t1Marks === null ? "Pending" : s.t1Marks,
        s.t2Marks === null ? "Pending" : s.t2Marks,
        s.t3Marks === null ? "Pending" : s.t3Marks,
        s.marks === null ? "Pending" : s.marks,
        s.grade
      ]]);
      sheet.getRange(r, 2, 1, 5).setHorizontalAlignment("center");
      sheet.setRowHeight(r, 22); r++;
    });
  } else {
    sheet.getRange(r, 1, 1, 4).setValues([[
      "CORE SUBJECT", "FULL MARKS", "OBTAINED MARKS", "GRADE"
    ]]).setFontWeight("bold").setHorizontalAlignment("center").setBackground("#f3f4f6");
    sheet.setRowHeight(r, 26); r++;
    student.subjects.forEach(s => {
      sheet.getRange(r, 1, 1, 4).setValues([[
        s.subject, s.fullMarks, s.marks === null ? "Pending" : s.marks, s.grade
      ]]);
      sheet.getRange(r, 2, 1, 3).setHorizontalAlignment("center");
      sheet.setRowHeight(r, 22); r++;
    });
  }
  sheet.getRange(tblStart, 1, r - tblStart, cols)
    .setBorder(true, true, true, true, true, true, "#000000", SpreadsheetApp.BorderStyle.SOLID)
    .setFontSize(11).setVerticalAlignment("middle").setWrap(true);
  r++;

  // Optional Subjects Table (Separate — NOT included in Total or Rank)
  if (student.optionalSubjects && student.optionalSubjects.length) {
    const optStart = r;
    sheet.getRange(r, 1, 1, cols).merge()
      .setValue("OPTIONAL / EXTRA SUBJECTS (Not included in Total, Percentage or Rank)")
      .setFontWeight("bold").setFontSize(10).setBackground("#f9fafb").setHorizontalAlignment("left");
    sheet.setRowHeight(r, 22); r++;
    student.optionalSubjects.forEach(s => {
      if (isAnnual) {
        sheet.getRange(r, 1, 1, 6).setValues([[
          s.subject,
          s.t1Marks === null ? "-" : s.t1Marks,
          s.t2Marks === null ? "-" : s.t2Marks,
          s.t3Marks === null ? "-" : s.t3Marks,
          s.marks === null ? "-" : s.marks,
          s.grade
        ]]);
        sheet.getRange(r, 2, 1, 5).setHorizontalAlignment("center");
      } else {
        sheet.getRange(r, 1, 1, 4).setValues([[
          s.subject, s.fullMarks, s.marks === null ? "-" : s.marks, s.grade
        ]]);
        sheet.getRange(r, 2, 1, 3).setHorizontalAlignment("center");
      }
      sheet.setRowHeight(r, 21); r++;
    });
    sheet.getRange(optStart, 1, r - optStart, cols)
      .setBorder(true, true, true, true, true, true, "#000000", SpreadsheetApp.BorderStyle.SOLID)
      .setFontSize(10).setVerticalAlignment("middle");
    r++;
  }

  // Summary Table
  const sumStart = r;
  const perf = student.grade && student.grade !== "Pending" && student.grade !== "-"
    ? getPerformanceIndicator_(student.grade) : "Pending";
  const summaryRows = [
    ["TOTAL OBTAINED (CORE)", student.total === "" ? "Pending" : student.total],
    ["FULL MARKS (CORE)", student.fullMarks],
    ["PERCENTAGE", student.percentage === "" ? "Pending" : (student.percentage + "%")],
    ["OVERALL GRADE", student.grade],
    ["PERFORMANCE", perf],
    ["CLASS RANK", student.rank]
  ];
  summaryRows.forEach(sr => {
    sheet.getRange(r, 1, 1, 2).merge().setValue(sr[0]).setFontWeight("bold");
    sheet.getRange(r, 3, 1, cols - 2).merge().setValue(sr[1]).setFontWeight("bold").setHorizontalAlignment("center");
    sheet.setRowHeight(r, 21); r++;
  });
  sheet.getRange(sumStart, 1, summaryRows.length, cols)
    .setBorder(true, true, true, true, true, true, "#000000", SpreadsheetApp.BorderStyle.SOLID)
    .setFontSize(11).setVerticalAlignment("middle");
  r++;

  // Grading Scale
  const gStart = r;
  const gScale = [
    ["90-100%: AA (Outstanding)", "80-89%: A+ (Excellent)", "60-79%: A (Very Good)", "45-59%: B+ (Good)"],
    ["35-44%: B (Satisfactory)", "25-34%: C (Marginal)", "Below 25%: D (Disqualified)", "Pass Mark: 25%"]
  ];
  gScale.forEach(gr => {
    if (isAnnual) {
      sheet.getRange(r, 1, 1, 2).merge().setValue(gr[0]);
      sheet.getRange(r, 3).setValue(gr[1]);
      sheet.getRange(r, 4, 1, 2).merge().setValue(gr[2]);
      sheet.getRange(r, 6).setValue(gr[3]);
    } else {
      sheet.getRange(r, 1, 1, 4).setValues([gr]);
    }
    sheet.setRowHeight(r, 18); r++;
  });
  sheet.getRange(gStart, 1, 2, cols)
    .setBorder(true, true, true, true, true, true, "#000000", SpreadsheetApp.BorderStyle.SOLID)
    .setFontSize(8.5).setHorizontalAlignment("center").setVerticalAlignment("middle").setWrap(true);
  r += 2;

  // Footer & Signatures
  sheet.getRange(r, 1, 1, 2).merge().setValue("Result Publish Date: " + publishDate).setFontSize(10).setFontWeight("bold");
  sheet.setRowHeight(r, 20); r += 2;

  sheet.getRange(r, 1, 1, 2).merge().setValue("______________________").setHorizontalAlignment("center");
  sheet.getRange(r, cols - 1, 1, 2).merge().setValue("______________________").setHorizontalAlignment("center");
  r++;
  sheet.getRange(r, 1, 1, 2).merge().setValue("Exam In-charge").setFontWeight("bold").setHorizontalAlignment("center");
  sheet.getRange(r, cols - 1, 1, 2).merge().setValue("Principal / Head of Institution").setFontWeight("bold").setHorizontalAlignment("center");

  // Outer border & base styling
  sheet.getRange(1, 1, r, cols)
    .setFontFamily("Arial").setFontColor("#000000")
    .setBorder(true, true, true, true, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
}

function generateMarksheet_(term, studentId, publishDate) {
  const formattedDate = validatePublishDate_(publishDate);
  const res = getStudentResultForWeb_(term, studentId);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName("Marksheet");
  if (!sh) sh = ss.insertSheet("Marksheet");
  renderMarksheetOnSheet_(sh, term, res.student, formattedDate);
  SpreadsheetApp.flush();
  return {
    success: true,
    term: term,
    studentId: res.student.studentId,
    studentName: res.student.name,
    publishDate: formattedDate,
    message: res.student.name + "-এর " + TERMS[term].shortName + " Marksheet তৈরি হয়েছে।"
  };
}

function generateCurrentMarksheetPDF_(term) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName("Marksheet");
  if (!sh) throw new Error("Marksheet sheet পাওয়া যায়নি।");
  SpreadsheetApp.flush();
  const exportUrl = "https://docs.google.com/spreadsheets/d/" + ss.getId() + "/export" +
    "?format=pdf&gid=" + sh.getSheetId() + "&size=A4&portrait=true&fitw=true&scale=4" +
    "&sheetnames=false&printtitle=false&pagenumbers=false&gridlines=false&fzr=false" +
    "&horizontal_alignment=CENTER&vertical_alignment=TOP" +
    "&top_margin=0.35&bottom_margin=0.35&left_margin=0.35&right_margin=0.35";
  const resp = UrlFetchApp.fetch(exportUrl, {
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error("PDF তৈরি ব্যর্থ হয়েছে (HTTP " + resp.getResponseCode() + ")");
  }
  const sid = String(sh.getRange(5, 2).getValue() || "Student").trim();
  const fileName = "Marksheet_" + term + "_" + sid.replace(/[^A-Za-z0-9_-]/g, "_") + ".pdf";
  const file = DriveApp.createFile(resp.getBlob().setName(fileName));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  return {
    success: true,
    fileName: fileName,
    fileUrl: file.getUrl(),
    downloadUrl: "https://drive.google.com/uc?export=download&id=" + file.getId()
  };
}

function generateClassMarksheetsPDF_(term, className, publishDate) {
  const cls = normalizeClass_(className);
  if (!cls) throw new Error("Class নির্বাচন করুন।");
  const formattedDate = validatePublishDate_(publishDate);
  const rows = (term === "ANNUAL" ? computeAnnualResultsData_() : computeTermResultsData_(term))
    .filter(r => r.className === cls)
    .sort((a, b) => a.roll - b.roll);
  if (!rows.length) throw new Error("এই ক্লাসে কোনো ছাত্রছাত্রী নেই।");

  const BATCH_SIZE = 10;
  const batchBlobs = [];
  const tempIds = [];

  try {
    for (let start = 0; start < rows.length; start += BATCH_SIZE) {
      const batch = rows.slice(start, start + BATCH_SIZE);
      const batchNo = Math.floor(start / BATCH_SIZE) + 1;
      const tempSs = SpreadsheetApp.create("_RMS_TEMP_" + term + "_" + cls + "_B" + batchNo + "_" + Date.now());
      const tempId = tempSs.getId();
      tempIds.push(tempId);
      const first = tempSs.getSheets()[0];
      first.setName("Student_1");

      batch.forEach((stu, idx) => {
        const sh = idx === 0 ? first : tempSs.insertSheet("Student_" + (idx + 1));
        renderMarksheetOnSheet_(sh, term, stu, formattedDate);
      });
      SpreadsheetApp.flush();
      Utilities.sleep(250);

      const exportUrl = "https://docs.google.com/spreadsheets/d/" + tempId + "/export" +
        "?format=pdf&size=A4&portrait=true&fitw=true&scale=4&sheetnames=false&printtitle=false" +
        "&pagenumbers=false&gridlines=false&fzr=false&horizontal_alignment=CENTER&vertical_alignment=TOP" +
        "&top_margin=0.35&bottom_margin=0.35&left_margin=0.35&right_margin=0.35";
      const resp = UrlFetchApp.fetch(exportUrl, {
        headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true
      });
      if (resp.getResponseCode() !== 200) {
        throw new Error("Batch " + batchNo + " PDF ব্যর্থ হয়েছে (HTTP " + resp.getResponseCode() + ")");
      }
      batchBlobs.push(resp.getBlob().setName("Marksheet_" + term + "_Class_" + cls + "_Batch_" + batchNo + ".pdf"));
    }

    const zipName = "Marksheet_" + term + "_Class_" + cls.replace(/[^A-Za-z0-9_-]/g, "_") + "_All.zip";
    const file = DriveApp.createFile(Utilities.zip(batchBlobs, zipName));
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    return {
      success: true,
      className: cls,
      studentCount: rows.length,
      batchCount: batchBlobs.length,
      fileName: zipName,
      fileUrl: file.getUrl(),
      downloadUrl: "https://drive.google.com/uc?export=download&id=" + file.getId(),
      publishDate: formattedDate
    };
  } finally {
    tempIds.forEach(id => { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} });
  }
}

function generateRankListPDF_(term, className, publishDate) {
  const cls = normalizeClass_(className);
  if (!cls) throw new Error("Class নির্বাচন করুন।");
  const formattedDate = validatePublishDate_(publishDate);
  const rankRes = getRankListForWeb_(term, cls);
  const rows = rankRes.rows;
  if (!rows.length) throw new Error("এই ক্লাসে কোনো ছাত্রছাত্রী নেই।");

  const firstPageRows = 24, laterPageRows = 30;
  const pages = [];
  let offset = 0;
  pages.push(rows.slice(0, firstPageRows));
  offset = firstPageRows;
  while (offset < rows.length) {
    pages.push(rows.slice(offset, offset + laterPageRows));
    offset += laterPageRows;
  }

  const tempSs = SpreadsheetApp.create("_RMS_TEMP_Rank_" + term + "_" + cls + "_" + Date.now());
  const tempId = tempSs.getId();
  try {
    const first = tempSs.getSheets()[0];
    first.setName("Page_1");
    pages.forEach((pageRows, pIdx) => {
      const sh = pIdx === 0 ? first : tempSs.insertSheet("Page_" + (pIdx + 1));
      sh.clear();
      sh.setHiddenGridlines(true);
      sh.setColumnWidth(1, 62);
      sh.setColumnWidth(2, 95);
      sh.setColumnWidth(3, 60);
      sh.setColumnWidth(4, 195);
      sh.setColumnWidth(5, 55);
      sh.setColumnWidth(6, 75);
      sh.setColumnWidth(7, 78);
      sh.setColumnWidth(8, 82);
      sh.setColumnWidth(9, 68);

      let row = 1;
      if (pIdx === 0) {
        sh.getRange(row, 1, 1, 9).merge().setValue(SCHOOL_NAME).setFontSize(15).setFontWeight("bold").setHorizontalAlignment("center"); row++;
        sh.getRange(row, 1, 1, 9).merge().setValue(TERMS[term].name + " — RANK LIST").setFontSize(12).setFontWeight("bold").setHorizontalAlignment("center"); row++;
        sh.getRange(row, 1, 1, 9).merge().setValue("CLASS - " + classNameInWords_(cls)).setFontSize(16).setFontWeight("bold").setHorizontalAlignment("center"); row++;
        sh.getRange(row, 1, 1, 9).merge().setValue("Result Publish Date: " + formattedDate).setFontSize(10).setHorizontalAlignment("center"); row += 2;
      }

      sh.getRange(row, 1, 1, 9).setValues([[
        "RANK", "STUDENT ID", "ROLL", "STUDENT NAME", "CLASS", "TOTAL", "FULL MARKS", "PERCENTAGE", "GRADE"
      ]]).setFontWeight("bold").setFontSize(9).setHorizontalAlignment("center").setBackground("#f3f4f6")
        .setBorder(true, true, true, true, true, true, "#000000", SpreadsheetApp.BorderStyle.SOLID);
      sh.setRowHeight(row, 26); row++;

      const out = pageRows.map(r => [
        r.rank, r.studentId, r.roll, r.name, r.className,
        r.total === "" ? "Pending" : r.total,
        r.fullMarks,
        r.percentage === "" ? "Pending" : (r.percentage + "%"),
        r.grade
      ]);
      sh.getRange(row, 1, out.length, 9).setValues(out).setFontFamily("Arial").setFontSize(9)
        .setHorizontalAlignment("center").setVerticalAlignment("middle")
        .setBorder(true, true, true, true, true, true, "#000000", SpreadsheetApp.BorderStyle.SOLID);
      sh.getRange(row, 4, out.length, 1).setHorizontalAlignment("left").setWrap(true);
      for (let i = 0; i < out.length; i++) sh.setRowHeight(row + i, 24);
      sh.getRange(1, 1, row + out.length - 1, 9).setFontFamily("Arial").setFontColor("#000000");
    });

    SpreadsheetApp.flush();
    const exportUrl = "https://docs.google.com/spreadsheets/d/" + tempId + "/export" +
      "?format=pdf&size=A4&portrait=true&fitw=true&scale=4&sheetnames=false&printtitle=false" +
      "&pagenumbers=false&gridlines=false&fzr=false&horizontal_alignment=CENTER&vertical_alignment=TOP" +
      "&top_margin=0.30&bottom_margin=0.30&left_margin=0.30&right_margin=0.30";
    const resp = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) throw new Error("Rank List PDF ব্যর্থ হয়েছে।");
    const fileName = "Rank_List_" + term + "_Class_" + cls.replace(/[^A-Za-z0-9_-]/g, "_") + ".pdf";
    const file = DriveApp.createFile(resp.getBlob().setName(fileName));
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    return {
      success: true,
      className: cls,
      studentCount: rows.length,
      fileName: fileName,
      fileUrl: file.getUrl(),
      downloadUrl: "https://drive.google.com/uc?export=download&id=" + file.getId(),
      publishDate: formattedDate
    };
  } finally {
    try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e) {}
  }
}

// ============================================================
// GOOGLE SHEET CUSTOM MENU (ONE-CLICK SETUP FOR TEACHER)
// ============================================================

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("🏫 Result System 2026")
    .addItem("1. Initialize Database & Migrate 2nd Term Data", "runSetupFromSheetMenu_")
    .addItem("2. Rebuild All Term & Annual Results", "runRebuildFromSheetMenu_")
    .addToUi();
}

function runSetupFromSheetMenu_() {
  const res = initializeThreeTermSystem();
  SpreadsheetApp.getUi().alert("Setup Complete!\n\n" + JSON.stringify(res.report, null, 2));
}

function runRebuildFromSheetMenu_() {
  const res = rebuildAllResults_();
  SpreadsheetApp.getUi().alert(res.message);
}
