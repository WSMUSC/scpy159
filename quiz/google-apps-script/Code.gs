/**
 * Google Apps Script Backend สำหรับ SCPY159 Weekly Quiz
 * รองรับนักศึกษา 200–300+ คนส่งพร้อมกันด้วย LockService
 *
 * โครงสร้างชีต (ระบบจะสร้างให้อัตโนมัติเมื่อเรียกใช้งานครั้งแรก):
 * 1. Roster   — รายชื่อนักศึกษาลงทะเบียน (วางตารางจาก Excel ได้โดยตรง: ลำดับ | รหัสนักศึกษา | ชื่อ-นามสกุล | ชั้นปี | คณะ | หลักสูตร)
 * 2. Settings — เปิด/ปิดสัปดาห์ และการแสดงเฉลยแบบเรียลไทม์ (แก้ในชีตหรือผ่านโหมดอาจารย์ได้เลย ไม่ต้อง deploy เว็บใหม่)
 * 3. Scores   — คะแนนที่นักศึกษาส่งเข้ามา (บล็อกการส่งซ้ำ 1 คน 1 ครั้งต่อสัปดาห์)
 *
 * วิธี Deploy:
 * 1. เปิด Google Sheets -> Extensions -> Apps Script -> วางโค้ดนี้ทั้งหมดแล้วกด Save
 * 2. ตั้งรหัสผ่านอาจารย์ที่ INSTRUCTOR_PIN ด้านล่างให้ตรงกับ js/config.js (ค่าเริ่มต้น '1590')
 * 3. กด Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone)
 * 4. นำ Web app URL ไปวางใน appsScriptUrl ของไฟล์ js/config.js
 */

const SHEET_SCORES = 'Scores';
const SHEET_ROSTER = 'Roster';
const SHEET_SETTINGS = 'Settings';
const SHEET_QUESTIONS = 'Questions';
const SHEET_MAKEUPS = 'Makeups';
const SHEET_DELETED_SCORES = 'DeletedScores';
const SHEET_CLASSROOM = 'Classroom';
const SHEET_CLASSROOM_MAP = 'ClassroomMap';
const QUIZ_WEB_URL = 'https://wsmusc.github.io/scpy159/quiz/';
const GOOGLE_CLIENT_ID = '448196846067-i7m4uf4maqnuvjd8ubffmbi58ao0d5gl.apps.googleusercontent.com';
const ALLOWED_EMAIL_DOMAINS = ['student.mahidol.ac.th', 'student.mahidol.edu', 'mahidol.edu', 'mahidol.ac.th'];
const ALLOWED_TEST_EMAILS = ['w.singhsomroje@gmail.com'];
const TEACHER_TEST_EMAILS = ['wisit.sin@mahidol.ac.th', 'w.singhsomroje@gmail.com'];
const TEACHER_TEST_STUDENT = {
  order: 0,
  studentId: '0000000',
  studentName: 'อาจารย์ผู้สอน (บัญชีทดสอบ)',
  year: '',
  faculty: 'SC',
  program: 'บัญชีทดสอบสำหรับอาจารย์ผู้สอน',
  programShort: 'บัญชีทดสอบอาจารย์',
};
const INSTRUCTOR_PIN = '1590'; // เปลี่ยนให้ตรงกับ js/config.js

const DEFAULT_WEEKS = [
  ['w01', 1, 'บทนำ: หน่วยและเวกเตอร์', true, true],
  ['w02', 2, 'การเคลื่อนที่', true, true],
  ['w03', 3, 'แรงและสมดุล', true, true],
  ['w04', 4, 'งานและพลังงาน', false, true],
  ['w05', 5, 'ความร้อน', false, true],
  ['w06', 6, 'ของไหลสถิต', false, true],
  ['w07', 7, 'ของไหลพลศาสตร์', false, true],
  ['w08', 8, 'คลื่น', false, true],
  ['w09', 9, 'เสียง', false, true],
  ['w10', 10, 'ไฟฟ้าสถิต', false, true],
  ['w11', 11, 'ไฟฟ้ากระแส', false, true],
  ['w12', 12, 'แม่เหล็ก', false, true],
  ['w13', 13, 'คลื่นแม่เหล็กไฟฟ้า', false, true],
  ['w14', 14, 'ทัศนศาสตร์', false, true],
];

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getOrCreateScoresSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_SCORES);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_SCORES);
    sheet.appendRow([
      'Timestamp',
      'WeekID',
      'WeekNumber',
      'WeekTitle',
      'StudentID',
      'StudentName',
      'Faculty',
      'Program',
      'Score',
      'MaxScore',
      'Percent',
      'DurationSec',
      'AutoSubmitted',
      'ReceiptCode',
      'AnswersJSON',
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateRosterSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_ROSTER);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_ROSTER);
    sheet.appendRow(['ลำดับ', 'รหัสนักศึกษา', 'ชื่อ - นามสกุล', 'ชั้นปี', 'คณะ', 'หลักสูตร']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateSettingsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_SETTINGS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_SETTINGS);
    sheet.appendRow(['WeekID', 'WeekNumber', 'Title', 'IsOpen', 'ShowSolutions', 'TimeLimitMinutes']);
    DEFAULT_WEEKS.forEach((row) => sheet.appendRow(row.concat([15])));
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateQuestionsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_QUESTIONS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_QUESTIONS);
    sheet.appendRow(['QuestionID', 'WeekID', 'PayloadJSON', 'UpdatedAt']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readQuestionOverridesMap_() {
  const sheet = getOrCreateQuestionsSheet_();
  const lastRow = sheet.getLastRow();
  const result = {};
  if (lastRow < 2) return result;
  const values = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (let i = 0; i < values.length; i++) {
    const qid = String(values[i][0] || '').trim();
    const raw = String(values[i][2] || '').trim();
    if (!qid || !raw) continue;
    try {
      result[qid] = JSON.parse(raw);
    } catch (_) {}
  }
  return result;
}

function getOrCreateMakeupsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_MAKEUPS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_MAKEUPS);
    sheet.appendRow(['StudentID', 'WeekID', 'StudentName', 'GrantedAt', 'ExpiresAt']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getMakeupsForStudent_(studentId) {
  const sheet = getOrCreateMakeupsSheet_();
  const lastRow = sheet.getLastRow();
  const list = [];
  if (lastRow < 2) return list;
  const nowMs = Date.now();
  const target = String(studentId || '').trim();
  const numCols = Math.max(5, sheet.getLastColumn());
  const values = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0] || '').trim() === target) {
      const wid = String(values[i][1] || '').trim();
      if (!wid) continue;
      const expRaw = values[i][4];
      const expDate = expRaw ? new Date(expRaw) : null;
      const expMs = expDate && !isNaN(expDate.getTime()) ? expDate.getTime() : null;
      if (expMs !== null && expMs <= nowMs) continue; // หมดเวลาสิทธิ์ย้อนหลังแล้ว
      list.push({
        weekId: wid,
        expiresAt: expMs ? new Date(expMs).toISOString() : null,
      });
    }
  }
  return list;
}

function getAllMakeups_() {
  const sheet = getOrCreateMakeupsSheet_();
  const lastRow = sheet.getLastRow();
  const list = [];
  if (lastRow < 2) return list;
  const nowMs = Date.now();
  const numCols = Math.max(5, sheet.getLastColumn());
  const values = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  for (let i = 0; i < values.length; i++) {
    const sid = String(values[i][0] || '').trim();
    const wid = String(values[i][1] || '').trim();
    if (!sid || !wid) continue;
    const expRaw = values[i][4];
    const expDate = expRaw ? new Date(expRaw) : null;
    const expMs = expDate && !isNaN(expDate.getTime()) ? expDate.getTime() : null;
    if (expMs !== null && expMs <= nowMs) continue; // ซ่อนรายการที่หมดเวลาแล้ว
    list.push({
      studentId: sid,
      weekId: wid,
      studentName: String(values[i][2] || '').trim(),
      grantedAt: values[i][3] ? new Date(values[i][3]).toISOString() : '',
      expiresAt: expMs ? new Date(expMs).toISOString() : null,
    });
  }
  return list;
}

function removeMakeupEntry_(studentId, weekId) {
  const sheet = getOrCreateMakeupsSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const targetSid = String(studentId || '').trim();
  const targetWid = String(weekId || '').trim();
  const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    if (
      String(values[i][0] || '').trim() === targetSid &&
      String(values[i][1] || '').trim() === targetWid
    ) {
      sheet.deleteRow(i + 2);
    }
  }
}

function getOrCreateDeletedScoresSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_DELETED_SCORES);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_DELETED_SCORES);
    sheet.appendRow([
      'Timestamp',
      'WeekID',
      'WeekNumber',
      'WeekTitle',
      'StudentID',
      'StudentName',
      'Faculty',
      'Program',
      'Score',
      'MaxScore',
      'Percent',
      'DurationSec',
      'AutoSubmitted',
      'ReceiptCode',
      'AnswersJSON',
      'DeletedAt',
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getAllDeletedScores_() {
  const sheet = getOrCreateDeletedScoresSheet_();
  const lastRow = sheet.getLastRow();
  const list = [];
  if (lastRow < 2) return list;
  const numCols = Math.max(16, sheet.getLastColumn());
  const values = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    const r = values[i];
    const sid = String(r[4] || '').trim();
    const wid = String(r[1] || '').trim();
    if (!sid || !wid) continue;
    list.push({
      submittedAt: r[0] ? new Date(r[0]).toISOString() : '',
      weekId: wid,
      weekNumber: Number(r[2]) || 0,
      weekTitle: String(r[3] || ''),
      studentId: sid,
      studentName: String(r[5] || ''),
      faculty: String(r[6] || ''),
      program: String(r[7] || ''),
      score: Number(r[8]) || 0,
      maxScore: Number(r[9]) || 0,
      percent: Number(r[10]) || 0,
      durationSec: Number(r[11]) || 0,
      receiptCode: String(r[13] || ''),
      deletedAt: r[15] ? new Date(r[15]).toISOString() : '',
    });
  }
  return list;
}

/**
 * เรียกฟังก์ชันนี้ 1 ครั้งจากหน้า Apps Script Editor (กด Run -> setupSheets)
 * เพื่อสร้างทั้ง 6 แท็บ (Roster, Settings, Scores, Questions, Makeups, DeletedScores) ล่วงหน้าได้เลย
 */
function setupSheets() {
  getOrCreateRosterSheet_();
  getOrCreateSettingsSheet_();
  getOrCreateScoresSheet_();
  getOrCreateQuestionsSheet_();
  getOrCreateMakeupsSheet_();
  getOrCreateDeletedScoresSheet_();
}

function shortenProgram_(fullProgram) {
  return String(fullProgram || '')
    .replace(/^วิทยาศาสตรบัณฑิต\s*สาขาวิชา/, '')
    .trim();
}

function toBool_(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v || '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'เปิด';
}

function toStatus_(v) {
  if (typeof v === 'boolean') return v ? 'open' : 'hidden';
  const s = String(v || '').trim().toLowerCase();
  if (s === 'closed' || s === 'ปิด') return 'closed';
  if (s === 'open' || s === 'true' || s === '1' || s === 'yes' || s === 'เปิด' || s === 'เปิดให้ทำ') {
    return 'open';
  }
  return 'hidden';
}

function readSettingsMap_() {
  const sheet = getOrCreateSettingsSheet_();
  const lastRow = sheet.getLastRow();
  const result = {};
  if (lastRow < 2) return result;
  const numCols = Math.max(6, sheet.getLastColumn());
  const values = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  for (let i = 0; i < values.length; i++) {
    const weekId = String(values[i][0] || '').trim();
    if (!weekId) continue;
    const status = toStatus_(values[i][3]);
    const tl = Number(values[i][5]);
    result[weekId] = {
      status: status,
      isOpen: status === 'open',
      showSolutionsAfterSubmit: toBool_(values[i][4]),
      timeLimitMinutes: tl > 0 ? tl : 15,
    };
  }
  return result;
}

function lookupRosterStudent_(studentId) {
  const sheet = getOrCreateRosterSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { hasRoster: false, student: null };

  const values = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
  const target = String(studentId || '').trim();
  let validCount = 0;

  for (let i = 0; i < values.length; i++) {
    const id = String(values[i][1] || '').trim();
    if (!id) continue;
    validCount++;
    if (id === target) {
      const program = String(values[i][5] || '').trim();
      return {
        hasRoster: true,
        student: {
          order: Number(values[i][0]) || i + 1,
          studentId: id,
          studentName: String(values[i][2] || '').trim(),
          year: String(values[i][3] || '').trim(),
          faculty: String(values[i][4] || '').trim(),
          program: program,
          programShort: shortenProgram_(program),
        },
      };
    }
  }
  return { hasRoster: validCount > 0, student: null };
}

function getAllRosterStudents_() {
  const sheet = getOrCreateRosterSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
  const list = [];
  for (let i = 0; i < values.length; i++) {
    const id = String(values[i][1] || '').trim();
    if (!id) continue;
    list.push({
      order: Number(values[i][0]) || i + 1,
      studentId: id,
      studentName: String(values[i][2] || '').trim(),
      year: String(values[i][3] || '').trim(),
      faculty: String(values[i][4] || '').trim(),
      program: String(values[i][5] || '').trim(),
    });
  }
  return list;
}

function getSubmittedWeeksForStudent_(studentId) {
  const sheet = getOrCreateScoresSheet_();
  const lastRow = sheet.getLastRow();
  const submitted = {};
  if (lastRow < 2) return submitted;

  // B=WeekID, E=StudentID, I=Score, J=MaxScore, K=Percent, M=AutoSubmitted, N=ReceiptCode
  const values = sheet.getRange(2, 1, lastRow - 1, 14).getValues();
  const target = String(studentId || '').trim();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][4] || '').trim() === target) {
      const weekId = String(values[i][1] || '').trim();
      submitted[weekId] = {
        weekId: weekId,
        weekNumber: Number(values[i][2]) || 0,
        weekTitle: String(values[i][3] || ''),
        score: Number(values[i][8]) || 0,
        maxScore: Number(values[i][9]) || 0,
        percent: Number(values[i][10]) || 0,
        durationSec: Number(values[i][11]) || 0,
        receiptCode: String(values[i][13] || ''),
        submittedAt: values[i][0] ? new Date(values[i][0]).toISOString() : '',
      };
    }
  }
  return submitted;
}

function hasSubmitted_(sheet, studentId, weekId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const values = sheet.getRange(2, 2, lastRow - 1, 4).getValues();
  const targetWeek = String(weekId).trim();
  const targetStudent = String(studentId).trim();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === targetWeek && String(values[i][3]).trim() === targetStudent) {
      return true;
    }
  }
  return false;
}

/**
 * GET Endpoints:
 * - ?action=settings                        -> ดึงสถานะเปิด/ปิดสัปดาห์ทั้งหมด
 * - ?action=lookup&studentId=6808045        -> ตรวจสอบรายชื่อนักศึกษา (คืนเฉพาะข้อมูลของรหัสนี้เท่านั้น + สัปดาห์ที่ส่งแล้ว)
 * - ?action=check&studentId=...&weekId=...  -> เช็คการส่งซ้ำ
 * - ?action=summary&pin=1590                -> (เฉพาะอาจารย์) ดึงรายชื่อคลาส + คะแนนทั้งหมดจาก Google Sheets
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || '').trim();

    if (action === 'settings') {
      return jsonOutput_({
        status: 'ok',
        settings: readSettingsMap_(),
        questionOverrides: readQuestionOverridesMap_(),
      });
    }

    if (action === 'lookup' && params.studentId) {
      const cleanSid = String(params.studentId).trim();
      const res =
        cleanSid === TEACHER_TEST_STUDENT.studentId
          ? { hasRoster: true, student: TEACHER_TEST_STUDENT }
          : lookupRosterStudent_(cleanSid);
      const submittedMap = getSubmittedWeeksForStudent_(cleanSid);
      const makeups = getMakeupsForStudent_(cleanSid);
      return jsonOutput_({
        status: 'ok',
        hasRoster: res.hasRoster,
        found: Boolean(res.student),
        student: res.student,
        submitted: submittedMap,
        makeups: makeups,
      });
    }

    if (action === 'check' && params.studentId && params.weekId) {
      const sheet = getOrCreateScoresSheet_();
      const exists = hasSubmitted_(sheet, params.studentId, params.weekId);
      return jsonOutput_({ status: 'ok', exists: exists });
    }

    if (action === 'summary') {
      if (String(params.pin || '').trim() !== INSTRUCTOR_PIN) {
        return jsonOutput_({ status: 'error', message: 'Invalid PIN' });
      }
      const rosterSheet = getOrCreateRosterSheet_();
      const scoresSheet = getOrCreateScoresSheet_();
      const roster = [];
      if (rosterSheet.getLastRow() >= 2) {
        const rv = rosterSheet.getRange(2, 1, rosterSheet.getLastRow() - 1, 6).getValues();
        rv.forEach((r, idx) => {
          const sid = String(r[1] || '').trim();
          if (!sid) return;
          const prog = String(r[5] || '').trim();
          roster.push({
            order: Number(r[0]) || idx + 1,
            studentId: sid,
            studentName: String(r[2] || '').trim(),
            year: String(r[3] || '').trim(),
            faculty: String(r[4] || '').trim(),
            program: prog,
            programShort: shortenProgram_(prog),
          });
        });
      }

      const submissions = [];
      if (scoresSheet.getLastRow() >= 2) {
        const numCols = Math.max(15, scoresSheet.getLastColumn());
        const sv = scoresSheet.getRange(2, 1, scoresSheet.getLastRow() - 1, numCols).getValues();
        sv.forEach((r) => {
          const sid = String(r[4] || '').trim();
          if (!sid) return;
          let itemResults = [];
          try {
            const parsed = JSON.parse(String(r[14] || '[]'));
            if (Array.isArray(parsed)) {
              itemResults = parsed.map((it) => Boolean(it && it.isCorrect));
            }
          } catch (_) {}
          submissions.push({
            submittedAt: r[0] ? new Date(r[0]).toISOString() : '',
            weekId: String(r[1] || '').trim(),
            weekNumber: Number(r[2]) || 0,
            weekTitle: String(r[3] || ''),
            studentId: sid,
            studentName: String(r[5] || ''),
            faculty: String(r[6] || ''),
            program: String(r[7] || ''),
            score: Number(r[8]) || 0,
            maxScore: Number(r[9]) || 0,
            percent: Number(r[10]) || 0,
            durationSec: Number(r[11]) || 0,
            receiptCode: String(r[13] || ''),
            itemResults: itemResults,
            syncStatus: 'synced',
          });
        });
      }

      return jsonOutput_({
        status: 'ok',
        settings: readSettingsMap_(),
        questionOverrides: readQuestionOverridesMap_(),
        makeups: getAllMakeups_(),
        deletedSubmissions: getAllDeletedScores_(),
        roster: roster,
        submissions: submissions.reverse(),
      });
    }

    return jsonOutput_({
      status: 'ok',
      service: 'SCPY159 Weekly Quiz API',
      settings: readSettingsMap_(),
    });
  } catch (err) {
    return jsonOutput_({ status: 'error', message: String(err) });
  }
}

/**
 * POST Endpoints:
 * 1. action === 'updateSettings' (ต้องมี pin) -> อัปเดตสถานะเปิด/ปิดสัปดาห์ลงแท็บ Settings
 * 2. ค่าเริ่มต้น (ส่งคำตอบควิซ)              -> ตรวจรายชื่อ + กันส่งซ้ำ + บันทึกคะแนนลงแท็บ Scores
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);

    const raw = (e && e.postData && e.postData.contents) || '{}';
    const data = JSON.parse(raw);

    // 1) อาจารย์อัปเดตสถานะสัปดาห์
    if (data.action === 'updateSettings') {
      if (String(data.pin || '').trim() !== INSTRUCTOR_PIN) {
        return jsonOutput_({ status: 'error', message: 'Invalid PIN' });
      }
      const weekId = String(data.weekId || '').trim();
      const sheet = getOrCreateSettingsSheet_();
      const lastRow = sheet.getLastRow();
      if (lastRow >= 2) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]).trim() === weekId) {
            if (typeof data.status === 'string' && (data.status === 'open' || data.status === 'closed' || data.status === 'hidden')) {
              sheet.getRange(i + 2, 4).setValue(data.status);
            } else if (typeof data.isOpen === 'boolean') {
              sheet.getRange(i + 2, 4).setValue(data.isOpen ? 'open' : 'hidden');
            }
            if (typeof data.showSolutionsAfterSubmit === 'boolean') {
              sheet.getRange(i + 2, 5).setValue(data.showSolutionsAfterSubmit);
            }
            if (typeof data.timeLimitMinutes === 'number' && data.timeLimitMinutes > 0) {
              if (!sheet.getRange(1, 6).getValue()) {
                sheet.getRange(1, 6).setValue('TimeLimitMinutes');
              }
              sheet.getRange(i + 2, 6).setValue(data.timeLimitMinutes);
            }
            return jsonOutput_({ status: 'ok', weekId: weekId });
          }
        }
      }
      return jsonOutput_({ status: 'error', message: 'Week not found' });
    }

    // 1.5) อาจารย์บันทึกหรือรีเซ็ตการแก้ไขข้อสอบลงแท็บ Questions
    if (data.action === 'saveQuestion' || data.action === 'resetQuestion') {
      if (String(data.pin || '').trim() !== INSTRUCTOR_PIN) {
        return jsonOutput_({ status: 'error', message: 'Invalid PIN' });
      }
      const questionId = String(data.questionId || '').trim();
      const weekId = String(data.weekId || '').trim();
      if (!questionId) {
        return jsonOutput_({ status: 'error', message: 'Missing questionId' });
      }
      const qSheet = getOrCreateQuestionsSheet_();
      const lastRow = qSheet.getLastRow();
      let foundRow = -1;
      if (lastRow >= 2) {
        const ids = qSheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0] || '').trim() === questionId) {
            foundRow = i + 2;
            break;
          }
        }
      }

      if (data.action === 'resetQuestion') {
        if (foundRow > 0) qSheet.deleteRow(foundRow);
        return jsonOutput_({ status: 'ok', questionId: questionId, reset: true });
      }

      const payloadJson = JSON.stringify(data.payload || {});
      const now = new Date();
      if (foundRow > 0) {
        qSheet.getRange(foundRow, 2, 1, 3).setValues([[weekId, payloadJson, now]]);
      } else {
        qSheet.appendRow([questionId, weekId, payloadJson, now]);
      }
      return jsonOutput_({ status: 'ok', questionId: questionId });
    }

    // 1.6) อาจารย์อนุญาตหรือยกเลิกสิทธิ์ทำควิซย้อนหลัง (Make-up) รายบุคคล
    if (data.action === 'toggleMakeup') {
      if (String(data.pin || '').trim() !== INSTRUCTOR_PIN) {
        return jsonOutput_({ status: 'error', message: 'Invalid PIN' });
      }
      const studentId = String(data.studentId || '').trim();
      const weekId = String(data.weekId || '').trim();
      const studentName = String(data.studentName || '').trim();
      const allow = Boolean(data.allow);
      if (!studentId || !weekId) {
        return jsonOutput_({ status: 'error', message: 'Missing studentId or weekId' });
      }

      removeMakeupEntry_(studentId, weekId);
      let expiresAtIso = null;
      if (allow) {
        const settingsMap = readSettingsMap_();
        const weekSetting = settingsMap[weekId];
        const reqMins = Number(data.durationMinutes);
        const mins =
          reqMins > 0
            ? reqMins
            : weekSetting && weekSetting.timeLimitMinutes > 0
              ? weekSetting.timeLimitMinutes
              : 15;
        const now = new Date();
        const expiresAt = new Date(now.getTime() + mins * 60000);
        expiresAtIso = expiresAt.toISOString();
        const mSheet = getOrCreateMakeupsSheet_();
        if (!mSheet.getRange(1, 5).getValue()) {
          mSheet.getRange(1, 5).setValue('ExpiresAt');
        }
        mSheet.appendRow([studentId, weekId, studentName, now, expiresAt]);
      }
      return jsonOutput_({
        status: 'ok',
        studentId: studentId,
        weekId: weekId,
        allow: allow,
        expiresAt: expiresAtIso,
      });
    }

    // 1.7) อาจารย์ลบผลส่งเดิมของนักศึกษา และเปิดสิทธิ์ให้ทำใหม่ตามเวลาที่กำหนด
    if (data.action === 'resetSubmission') {
      if (String(data.pin || '').trim() !== INSTRUCTOR_PIN) {
        return jsonOutput_({ status: 'error', message: 'Invalid PIN' });
      }
      const studentId = String(data.studentId || '').trim();
      const weekId = String(data.weekId || '').trim();
      const studentName = String(data.studentName || '').trim();
      if (!studentId || !weekId) {
        return jsonOutput_({ status: 'error', message: 'Missing studentId or weekId' });
      }

      // สำรองแถวคะแนนเดิมลงแท็บ DeletedScores ก่อนลบออกจาก Scores (เพื่อให้ Undo ได้)
      const scoresSheet = getOrCreateScoresSheet_();
      const deletedSheet = getOrCreateDeletedScoresSheet_();
      const lastRow = scoresSheet.getLastRow();
      let deletedCount = 0;
      const deletedAt = new Date();
      if (lastRow >= 2) {
        const numCols = Math.max(15, scoresSheet.getLastColumn());
        const vals = scoresSheet.getRange(2, 1, lastRow - 1, numCols).getValues();
        for (let i = vals.length - 1; i >= 0; i--) {
          if (
            String(vals[i][1] || '').trim() === weekId &&
            String(vals[i][4] || '').trim() === studentId
          ) {
            const row15 = vals[i].slice(0, 15);
            while (row15.length < 15) row15.push('');
            deletedSheet.appendRow(row15.concat([deletedAt]));
            scoresSheet.deleteRow(i + 2);
            deletedCount++;
          }
        }
      }

      // เปิดสิทธิ์ทำใหม่แบบมีเวลาจำกัดเท่ากับเวลาของสัปดาห์นั้น
      removeMakeupEntry_(studentId, weekId);
      const settingsMap = readSettingsMap_();
      const weekSetting = settingsMap[weekId];
      const reqMins = Number(data.durationMinutes);
      const mins =
        reqMins > 0
          ? reqMins
          : weekSetting && weekSetting.timeLimitMinutes > 0
            ? weekSetting.timeLimitMinutes
            : 15;
      const now = new Date();
      const expiresAt = new Date(now.getTime() + mins * 60000);
      const mSheet = getOrCreateMakeupsSheet_();
      if (!mSheet.getRange(1, 5).getValue()) {
        mSheet.getRange(1, 5).setValue('ExpiresAt');
      }
      mSheet.appendRow([studentId, weekId, studentName, now, expiresAt]);

      return jsonOutput_({
        status: 'ok',
        studentId: studentId,
        weekId: weekId,
        deletedCount: deletedCount,
        expiresAt: expiresAt.toISOString(),
      });
    }

    // 1.8) อาจารย์กู้คืนผลส่งเดิมที่เพิ่งลบ (Undo ลบผล)
    if (data.action === 'restoreSubmission') {
      if (String(data.pin || '').trim() !== INSTRUCTOR_PIN) {
        return jsonOutput_({ status: 'error', message: 'Invalid PIN' });
      }
      const studentId = String(data.studentId || '').trim();
      const weekId = String(data.weekId || '').trim();
      if (!studentId || !weekId) {
        return jsonOutput_({ status: 'error', message: 'Missing studentId or weekId' });
      }

      const deletedSheet = getOrCreateDeletedScoresSheet_();
      const scoresSheet = getOrCreateScoresSheet_();
      const lastRow = deletedSheet.getLastRow();
      let restoredRow = null;
      if (lastRow >= 2) {
        const numCols = Math.max(16, deletedSheet.getLastColumn());
        const vals = deletedSheet.getRange(2, 1, lastRow - 1, numCols).getValues();
        // หาแถวที่ถูกลบล่าสุดของนักศึกษาและสัปดาห์นี้
        for (let i = vals.length - 1; i >= 0; i--) {
          if (
            String(vals[i][1] || '').trim() === weekId &&
            String(vals[i][4] || '').trim() === studentId
          ) {
            restoredRow = vals[i].slice(0, 15);
            deletedSheet.deleteRow(i + 2);
            break;
          }
        }
      }

      if (!restoredRow) {
        return jsonOutput_({ status: 'error', message: 'No deleted submission found to restore' });
      }

      // หากยังไม่มีแถวใหม่ใน Scores ให้กู้คืนกลับเข้าไป และยกเลิกสิทธิ์ทำย้อนหลังชั่วคราว
      if (!hasSubmitted_(scoresSheet, studentId, weekId)) {
        scoresSheet.appendRow(restoredRow);
      }
      removeMakeupEntry_(studentId, weekId);

      return jsonOutput_({
        status: 'ok',
        restored: {
          submittedAt: restoredRow[0] ? new Date(restoredRow[0]).toISOString() : '',
          weekId: String(restoredRow[1] || '').trim(),
          weekNumber: Number(restoredRow[2]) || 0,
          weekTitle: String(restoredRow[3] || ''),
          studentId: String(restoredRow[4] || '').trim(),
          studentName: String(restoredRow[5] || ''),
          faculty: String(restoredRow[6] || ''),
          program: String(restoredRow[7] || ''),
          score: Number(restoredRow[8]) || 0,
          maxScore: Number(restoredRow[9]) || 0,
          percent: Number(restoredRow[10]) || 0,
          durationSec: Number(restoredRow[11]) || 0,
          receiptCode: String(restoredRow[13] || ''),
          syncStatus: 'synced',
        },
      });
    }

    // 1.9) ยืนยันตัวตนด้วย Google Sign-In (@student.mahidol.ac.th)
    if (data.action === 'googleSignIn') {
      const auth = verifyGoogleIdToken_(data.idToken);
      if (!auth.ok) {
        return jsonOutput_({ status: 'error', message: auth.message });
      }
      if (TEACHER_TEST_EMAILS.indexOf(auth.email) >= 0) {
        return jsonOutput_({
          status: 'ok',
          linked: true,
          email: auth.email,
          googleName: auth.name,
          student: TEACHER_TEST_STUDENT,
          submitted: getSubmittedWeeksForStudent_(TEACHER_TEST_STUDENT.studentId),
          makeups: getMakeupsForStudent_(TEACHER_TEST_STUDENT.studentId),
        });
      }
      const existingLink = findClassroomMapByEmail_(auth.email);
      if (existingLink && existingLink.studentId) {
        const lookup = lookupRosterStudent_(existingLink.studentId);
        if (lookup.student) {
          return jsonOutput_({
            status: 'ok',
            linked: true,
            email: auth.email,
            googleName: auth.name,
            student: lookup.student,
            submitted: getSubmittedWeeksForStudent_(existingLink.studentId),
            makeups: getMakeupsForStudent_(existingLink.studentId),
          });
        }
      }
      return jsonOutput_({
        status: 'ok',
        linked: false,
        email: auth.email,
        googleName: auth.name,
      });
    }

    // 1.10) ผูกบัญชี Google (@student.mahidol.edu) กับรหัสนักศึกษา 7 หลัก (ทำครั้งเดียวตลอดเทอม)
    if (data.action === 'linkGoogleStudent') {
      const auth = verifyGoogleIdToken_(data.idToken);
      if (!auth.ok) {
        return jsonOutput_({ status: 'error', message: auth.message });
      }
      const studentId = String(data.studentId || '').trim();
      if (!studentId) {
        return jsonOutput_({ status: 'error', message: 'กรุณากรอกรหัสนักศึกษา 7 หลัก' });
      }
      const rosterCheck = lookupRosterStudent_(studentId);
      if (rosterCheck.hasRoster && !rosterCheck.student) {
        return jsonOutput_({
          status: 'error',
          message: `ไม่พบรหัสนักศึกษา ${studentId} ในรายชื่อลงทะเบียน SCPY159`,
        });
      }

      const byEmail = findClassroomMapByEmail_(auth.email);
      if (byEmail && byEmail.studentId && byEmail.studentId !== studentId) {
        return jsonOutput_({
          status: 'error',
          code: 'EMAIL_ALREADY_BOUND',
          message: `บัญชี ${auth.email} ถูกผูกกับรหัสนักศึกษา ${byEmail.studentId} ไปแล้ว หากเกิดข้อผิดพลาดกรุณาแจ้งอาจารย์ผู้สอน`,
        });
      }

      const bySid = findClassroomMapByStudentId_(studentId);
      if (bySid && bySid.email && bySid.email.toLowerCase() !== auth.email.toLowerCase()) {
        return jsonOutput_({
          status: 'error',
          code: 'ID_ALREADY_BOUND',
          message: `รหัสนักศึกษา ${studentId} ถูกผูกกับบัญชี Google อื่นไปแล้ว หากไม่ใช่ตัวนักศึกษาเองกรุณาแจ้งอาจารย์ผู้สอน`,
        });
      }

      upsertClassroomMapLink_(
        studentId,
        rosterCheck.student ? rosterCheck.student.studentName : '',
        auth.email,
        auth.name
      );

      return jsonOutput_({
        status: 'ok',
        linked: true,
        email: auth.email,
        googleName: auth.name,
        student: rosterCheck.student || {
          studentId,
          studentName: auth.name || studentId,
          faculty: '',
          program: '',
          programShort: '',
        },
        submitted: getSubmittedWeeksForStudent_(studentId),
        makeups: getMakeupsForStudent_(studentId),
      });
    }

    // 1.11) นำเข้ารายชื่อนักศึกษาประจำภาคการศึกษาใหม่ + ผูกอีเมลล่วงหน้าใน ClassroomMap + ล้างข้อมูลทดสอบเก่า (เฉพาะอาจารย์)
    if (data.action === 'importSemesterRoster') {
      if (String(data.pin || '') !== INSTRUCTOR_PIN) {
        return jsonOutput_({ status: 'error', message: 'Invalid instructor PIN' });
      }
      let rosterCount = 0;
      let mapCount = 0;

      if (Array.isArray(data.rosterRows) && data.rosterRows.length > 0) {
        const rSheet = getOrCreateRosterSheet_();
        if (rSheet.getLastRow() >= 2) {
          rSheet.getRange(2, 1, rSheet.getLastRow() - 1, 6).clearContent();
        }
        rSheet.getRange(2, 1, data.rosterRows.length, 6).setValues(data.rosterRows);
        rosterCount = data.rosterRows.length;
      }

      if (Array.isArray(data.classroomMapRows) && data.classroomMapRows.length > 0) {
        const mSheet = getOrCreateClassroomMapSheet_();
        if (mSheet.getLastRow() >= 2) {
          mSheet.getRange(2, 1, mSheet.getLastRow() - 1, Math.max(6, mSheet.getLastColumn())).clearContent();
        }
        mSheet.getRange(2, 1, data.classroomMapRows.length, 6).setValues(data.classroomMapRows);
        mapCount = data.classroomMapRows.length;
      }

      let clearedTestData = false;
      if (data.clearTestData === true) {
        [getOrCreateScoresSheet_(), getOrCreateMakeupsSheet_(), getOrCreateDeletedScoresSheet_()].forEach((sh) => {
          if (sh.getLastRow() >= 2) {
            sh.deleteRows(2, sh.getLastRow() - 1);
          }
        });
        clearedTestData = true;
      }

      return jsonOutput_({
        status: 'ok',
        rosterCount,
        mapCount,
        clearedTestData,
      });
    }

    // 2) นักศึกษาส่งคะแนนควิซ
    const studentId = String(data.studentId || '').trim();
    const weekId = String(data.weekId || '').trim();
    if (!studentId || !weekId) {
      return jsonOutput_({ status: 'error', message: 'Missing studentId or weekId' });
    }

    // ตรวจสอบการผูกบัญชี Google (ถ้ามีการส่ง googleEmail หรือมีข้อมูลผูกไว้ใน ClassroomMap)
    const boundRow = findClassroomMapByStudentId_(studentId);
    const submittedEmail = String(data.googleEmail || '').trim().toLowerCase();
    if (boundRow && boundRow.email && submittedEmail && boundRow.email.toLowerCase() !== submittedEmail) {
      return jsonOutput_({
        status: 'error',
        message: 'บัญชี Google ไม่ตรงกับรหัสนักศึกษาที่ผูกไว้',
      });
    }

    // ตรวจกับ Roster ฝั่งเซิร์ฟเวอร์ (ถ้ามีข้อมูลในแท็บ Roster ยกเว้นบัญชีทดสอบอาจารย์ 0000000)
    const isTeacherTest = studentId === TEACHER_TEST_STUDENT.studentId;
    const rosterCheck = isTeacherTest
      ? { hasRoster: true, student: TEACHER_TEST_STUDENT }
      : lookupRosterStudent_(studentId);
    if (rosterCheck.hasRoster && !rosterCheck.student) {
      return jsonOutput_({
        status: 'error',
        message: 'Student ID not found in Roster',
      });
    }

    const sheet = getOrCreateScoresSheet_();
    if (hasSubmitted_(sheet, studentId, weekId)) {
      return jsonOutput_({
        status: 'duplicate',
        message: 'Student already submitted this week',
      });
    }

    const verified = rosterCheck.student;
    sheet.appendRow([
      new Date(),
      weekId,
      data.weekNumber || '',
      data.weekTitle || '',
      studentId,
      verified ? verified.studentName : (data.studentName || ''),
      verified ? verified.faculty : (data.faculty || ''),
      verified ? verified.program : (data.program || data.section || ''),
      Number(data.score || 0),
      Number(data.maxScore || 0),
      Number(data.percent || 0),
      Number(data.durationSec || 0),
      Boolean(data.autoSubmitted),
      data.receiptCode || '',
      JSON.stringify(data.gradedItems || []),
    ]);

    // หากเป็นการทำย้อนหลัง ให้ลบสิทธิ์ออกจากแท็บ Makeups เมื่อส่งเรียบร้อยแล้ว
    removeMakeupEntry_(studentId, weekId);

    return jsonOutput_({ status: 'ok' });
  } catch (err) {
    return jsonOutput_({ status: 'error', message: String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

/* ============================================================================
 * GOOGLE SIGN-IN TOKEN VERIFICATION & STUDENT BINDING (ClassroomMap)
 * ========================================================================== */

function verifyGoogleIdToken_(idToken) {
  const token = String(idToken || '').trim();
  if (!token) return { ok: false, message: 'ไม่พบโทเค็นยืนยันตัวตนจาก Google' };
  try {
    const resp = UrlFetchApp.fetch(
      'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
      { muteHttpExceptions: true }
    );
    if (resp.getResponseCode() !== 200) {
      return { ok: false, message: 'เซสชัน Google หมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่อีกครั้ง' };
    }
    const info = JSON.parse(resp.getContentText() || '{}');
    if (GOOGLE_CLIENT_ID && String(info.aud || '') !== GOOGLE_CLIENT_ID) {
      return { ok: false, message: 'Client ID ไม่ตรงกับระบบ SCPY159' };
    }
    if (String(info.email_verified) !== 'true') {
      return { ok: false, message: 'อีเมล Google นี้ยังไม่ได้ยืนยัน' };
    }
    const email = String(info.email || '').trim().toLowerCase();
    const domain = email.includes('@') ? email.split('@')[1] : '';
    const isAllowedDomain = ALLOWED_EMAIL_DOMAINS.indexOf(domain) >= 0;
    const isAllowedTest = ALLOWED_TEST_EMAILS.indexOf(email) >= 0;
    if (!isAllowedDomain && !isAllowedTest) {
      return {
        ok: false,
        message: 'กรุณาใช้บัญชี Google ของมหาวิทยาลัยมหิดล (@student.mahidol.ac.th) เท่านั้น',
      };
    }
    return {
      ok: true,
      email,
      name: String(info.name || '').trim(),
      sub: String(info.sub || '').trim(),
    };
  } catch (err) {
    return { ok: false, message: 'ตรวจสอบบัญชี Google ไม่สำเร็จ: ' + String(err) };
  }
}

function findClassroomMapByEmail_(email) {
  const target = String(email || '').trim().toLowerCase();
  if (!target) return null;
  const sheet = getOrCreateClassroomMapSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const values = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
  for (let i = 0; i < values.length; i++) {
    const rowEmail = String(values[i][2] || '').trim().toLowerCase();
    if (rowEmail === target) {
      return {
        rowIndex: i + 2,
        studentId: String(values[i][0] || '').trim(),
        rosterName: String(values[i][1] || '').trim(),
        email: rowEmail,
        userId: String(values[i][3] || '').trim(),
        classroomName: String(values[i][4] || '').trim(),
        status: String(values[i][5] || '').trim(),
      };
    }
  }
  return null;
}

function findClassroomMapByStudentId_(studentId) {
  const target = String(studentId || '').trim();
  if (!target) return null;
  const sheet = getOrCreateClassroomMapSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const values = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0] || '').trim() === target) {
      return {
        rowIndex: i + 2,
        studentId: target,
        rosterName: String(values[i][1] || '').trim(),
        email: String(values[i][2] || '').trim().toLowerCase(),
        userId: String(values[i][3] || '').trim(),
        classroomName: String(values[i][4] || '').trim(),
        status: String(values[i][5] || '').trim(),
      };
    }
  }
  return null;
}

function upsertClassroomMapLink_(studentId, rosterName, email, googleName) {
  const sheet = getOrCreateClassroomMapSheet_();
  const existing = findClassroomMapByStudentId_(studentId);
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (existing) {
    sheet.getRange(existing.rowIndex, 1, 1, 6).setValues([[
      studentId,
      rosterName || existing.rosterName,
      cleanEmail,
      existing.userId || '',
      googleName || existing.classroomName,
      'GOOGLE_SIGNIN',
    ]]);
  } else {
    sheet.appendRow([studentId, rosterName || '', cleanEmail, '', googleName || '', 'GOOGLE_SIGNIN']);
  }
}

/* ============================================================================
 * GOOGLE CLASSROOM GRADEBOOK SYNC (เมนูใน Google Sheets — รันในนามผู้ที่คลิกเมนู)
 * ต้องเปิด Advanced Service: Services (+) -> Google Classroom API (Identifier: Classroom)
 * ========================================================================== */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('SCPY159 Classroom')
    .addItem('1. เลือกห้องเรียน Google Classroom', 'classroomSelectCourseMenu')
    .addItem('2. จับคู่นักศึกษา (Roster ↔ Classroom)', 'classroomSyncStudentMapMenu')
    .addSeparator()
    .addItem('3. สร้างงาน Weekly Quiz ใน Classroom', 'classroomCreateAssignmentMenu')
    .addItem('4. ส่งคะแนนเข้า Classroom (เลือกสัปดาห์)', 'classroomPushWeekGradesMenu')
    .addItem('5. ส่งคะแนนเข้า Classroom (ทุกสัปดาห์ที่มีงานแล้ว)', 'classroomPushAllGradesMenu')
    .addToUi();
}

function getOrCreateClassroomSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_CLASSROOM);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_CLASSROOM);
    sheet.appendRow([
      'WeekID',
      'WeekNumber',
      'AssignmentTitle',
      'CourseID',
      'CourseWorkID',
      'State',
      'LastSyncedAt',
      'SyncedCount',
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateClassroomMapSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_CLASSROOM_MAP);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_CLASSROOM_MAP);
    sheet.appendRow([
      'StudentID',
      'RosterName',
      'ClassroomEmail',
      'ClassroomUserID',
      'ClassroomName',
      'MatchStatus',
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function assertClassroomService_() {
  if (typeof Classroom === 'undefined' || !Classroom.Courses) {
    throw new Error(
      'ยังไม่ได้เปิดบริการ Google Classroom API ใน Apps Script กรุณาเปิดที่เมนู Services (+) -> Google Classroom API'
    );
  }
}

function getSavedClassroomCourse_() {
  const props = PropertiesService.getDocumentProperties();
  return {
    courseId: props.getProperty('CLASSROOM_COURSE_ID') || '',
    courseName: props.getProperty('CLASSROOM_COURSE_NAME') || '',
  };
}

function normalizeNameForMatch_(name) {
  return String(name || '')
    .replace(/^(น\.ส\.|นางสาว|นาง|นาย|ด\.ช\.|ด\.ญ\.|Mr\.|Mrs\.|Ms\.|Miss)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractStudentIdFromText_(text) {
  const m = String(text || '').match(/(?:^|\D)(\d{7})(?:\D|$)/);
  return m ? m[1] : '';
}

function listAllClassroomStudents_(courseId) {
  const students = [];
  let pageToken = null;
  do {
    const opts = { pageSize: 100 };
    if (pageToken) opts.pageToken = pageToken;
    const resp = Classroom.Courses.Students.list(courseId, opts);
    if (resp && Array.isArray(resp.students)) {
      resp.students.forEach((st) => students.push(st));
    }
    pageToken = resp && resp.nextPageToken ? resp.nextPageToken : null;
  } while (pageToken);
  return students;
}

function listAllClassroomSubmissions_(courseId, courseWorkId) {
  const list = [];
  let pageToken = null;
  do {
    const opts = { pageSize: 100 };
    if (pageToken) opts.pageToken = pageToken;
    const resp = Classroom.Courses.CourseWork.StudentSubmissions.list(courseId, courseWorkId, opts);
    if (resp && Array.isArray(resp.studentSubmissions)) {
      resp.studentSubmissions.forEach((sub) => list.push(sub));
    }
    pageToken = resp && resp.nextPageToken ? resp.nextPageToken : null;
  } while (pageToken);
  return list;
}

function classroomSelectCourseMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    assertClassroomService_();
    const resp = Classroom.Courses.list({ teacherId: 'me', courseStates: ['ACTIVE'], pageSize: 50 });
    const courses = (resp && resp.courses) || [];
    if (courses.length === 0) {
      ui.alert(
        'ไม่พบห้องเรียน Google Classroom',
        'บัญชีที่กำลังใช้งาน (' +
          Session.getActiveUser().getEmail() +
          ') ไม่มีห้องเรียนที่เป็นผู้สอน (ACTIVE)\nกรุณาเปิดชีตนี้ด้วยบัญชีผู้สอน Google Classroom (เช่น wisit.sin@mahidol.ac.th)',
        ui.ButtonSet.OK
      );
      return;
    }

    const lines = courses.map(
      (c, idx) => `${idx + 1}. ${c.name}${c.section ? ' (' + c.section + ')' : ''} [ID: ${c.id}]`
    );
    const current = getSavedClassroomCourse_();
    const promptMsg =
      (current.courseId ? `ห้องเรียนปัจจุบัน: ${current.courseName} (${current.courseId})\n\n` : '') +
      'พิมพ์หมายเลขห้องเรียนที่ต้องการเชื่อมต่อ:\n\n' +
      lines.join('\n');

    const res = ui.prompt('เลือกห้องเรียน Google Classroom', promptMsg, ui.ButtonSet.OK_CANCEL);
    if (res.getSelectedButton() !== ui.Button.OK) return;

    const num = Number(res.getResponseText().trim());
    if (!Number.isInteger(num) || num < 1 || num > courses.length) {
      ui.alert('หมายเลขไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
      return;
    }

    const chosen = courses[num - 1];
    const props = PropertiesService.getDocumentProperties();
    props.setProperty('CLASSROOM_COURSE_ID', chosen.id);
    props.setProperty('CLASSROOM_COURSE_NAME', chosen.name + (chosen.section ? ' (' + chosen.section + ')' : ''));

    ui.alert(
      'เชื่อมต่อห้องเรียนเรียบร้อยแล้ว',
      `ห้องเรียน: ${chosen.name}\nCourse ID: ${chosen.id}\n\nขั้นตอนถัดไป: กดเมนู "2. จับคู่นักศึกษา (Roster ↔ Classroom)"`,
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert('เกิดข้อผิดพลาด', String(err), ui.ButtonSet.OK);
  }
}

function classroomSyncStudentMapMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    assertClassroomService_();
    const course = getSavedClassroomCourse_();
    if (!course.courseId) {
      ui.alert('กรุณาเลือกห้องเรียน Google Classroom ในเมนูข้อ 1 ก่อนครับ');
      return;
    }

    const classroomStudents = listAllClassroomStudents_(course.courseId);
    const byId = {};
    const byNormName = {};
    const byEmail = {};

    classroomStudents.forEach((st) => {
      const profile = st.profile || {};
      const email = String(profile.emailAddress || '').trim().toLowerCase();
      const fullName = String((profile.name && profile.name.fullName) || '').trim();
      const info = {
        userId: String(st.userId || profile.id || '').trim(),
        email,
        fullName,
      };
      if (email) byEmail[email] = info;
      const extractedId = extractStudentIdFromText_(email) || extractStudentIdFromText_(fullName);
      if (extractedId) byId[extractedId] = info;
      const norm = normalizeNameForMatch_(fullName);
      if (norm) byNormName[norm] = info;
    });

    // อ่านการจับคู่เดิมที่อาจารย์อาจกรอกอีเมลไว้เองในแท็บ ClassroomMap
    const mapSheet = getOrCreateClassroomMapSheet_();
    const existingEmailBySid = {};
    if (mapSheet.getLastRow() >= 2) {
      const existingVals = mapSheet.getRange(2, 1, mapSheet.getLastRow() - 1, 6).getValues();
      existingVals.forEach((r) => {
        const sid = String(r[0] || '').trim();
        const em = String(r[2] || '').trim().toLowerCase();
        if (sid && em) existingEmailBySid[sid] = em;
      });
    }

    const roster = getAllRosterStudents_();
    if (roster.length === 0) {
      ui.alert('ไม่พบรายชื่อนักศึกษาในแท็บ Roster');
      return;
    }

    let matchedCount = 0;
    let unmatchedCount = 0;
    const rows = roster.map((r) => {
      const sid = String(r.studentId || '').trim();
      const rosterName = String(r.studentName || '').trim();
      let hit = null;
      let status = 'UNMATCHED';

      if (existingEmailBySid[sid] && byEmail[existingEmailBySid[sid]]) {
        hit = byEmail[existingEmailBySid[sid]];
        status = 'MANUAL_EMAIL';
      } else if (byId[sid]) {
        hit = byId[sid];
        status = 'AUTO_ID';
      } else {
        const norm = normalizeNameForMatch_(rosterName);
        if (norm && byNormName[norm]) {
          hit = byNormName[norm];
          status = 'AUTO_NAME';
        }
      }

      if (hit) {
        matchedCount++;
        return [sid, rosterName, hit.email, hit.userId, hit.fullName, status];
      }
      unmatchedCount++;
      return [sid, rosterName, existingEmailBySid[sid] || '', '', '', 'UNMATCHED'];
    });

    if (mapSheet.getLastRow() >= 2) {
      mapSheet.getRange(2, 1, mapSheet.getLastRow() - 1, 6).clearContent();
    }
    if (rows.length > 0) {
      mapSheet.getRange(2, 1, rows.length, 6).setValues(rows);
    }

    // บันทึกรายชื่อจาก Google Classroom ทั้งหมดไว้ในคอลัมน์ H–J เพื่อใช้อ้างอิงและตรวจสอบรูปแบบอีเมล/ชื่อ
    mapSheet.getRange(1, 8, 1, 3).setValues([['CR_Email', 'CR_Name', 'CR_UserID']]);
    if (mapSheet.getMaxRows() >= 2) {
      mapSheet.getRange(2, 8, Math.max(1, mapSheet.getLastRow() - 1), 3).clearContent();
    }
    if (classroomStudents.length > 0) {
      const crRows = classroomStudents.map((st) => {
        const p = st.profile || {};
        return [
          String(p.emailAddress || '').trim(),
          String((p.name && p.name.fullName) || '').trim(),
          String(st.userId || p.id || '').trim(),
        ];
      });
      mapSheet.getRange(2, 8, crRows.length, 3).setValues(crRows);
    }

    ui.alert(
      'จับคู่นักศึกษาเสร็จสิ้น',
      `ห้องเรียน: ${course.courseName}\n` +
        `นักศึกษาใน Classroom: ${classroomStudents.length} คน\n` +
        `จับคู่สำเร็จ: ${matchedCount} / ${roster.length} คน\n` +
        `ยังไม่จับคู่: ${unmatchedCount} คน\n\n` +
        (unmatchedCount > 0
          ? 'หมายเหตุ: สำหรับรายชื่อที่เป็น UNMATCHED (เช่น ชื่อภาษาอังกฤษใน Classroom) สามารถกรอกอีเมล Classroom ในคอลัมน์ C ของแท็บ "ClassroomMap" แล้วกดเมนูนี้อีกครั้งได้เลยครับ'
          : 'จับคู่ครบทุกคนแล้ว พร้อมส่งคะแนนเข้า Classroom ได้ทันที!'),
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert('เกิดข้อผิดพลาด', String(err), ui.ButtonSet.OK);
  }
}

function classroomCreateAssignmentMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    assertClassroomService_();
    const course = getSavedClassroomCourse_();
    if (!course.courseId) {
      ui.alert('กรุณาเลือกห้องเรียน Google Classroom ในเมนูข้อ 1 ก่อนครับ');
      return;
    }

    const res = ui.prompt(
      'สร้างงาน Weekly Quiz ใน Classroom',
      'พิมพ์เลขสัปดาห์ที่ต้องการสร้าง (1–14) หรือพิมพ์ ALL เพื่อสร้างทั้งหมด 14 สัปดาห์ (แบบฉบับร่าง Draft):',
      ui.ButtonSet.OK_CANCEL
    );
    if (res.getSelectedButton() !== ui.Button.OK) return;

    const input = res.getResponseText().trim().toUpperCase();
    const settingsSheet = getOrCreateSettingsSheet_();
    const settingsRows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 3).getValues();
    const weekMetaByNum = {};
    settingsRows.forEach((r) => {
      const wn = Number(r[1]);
      if (wn) weekMetaByNum[wn] = { weekId: String(r[0]).trim(), weekNum: wn, title: String(r[2] || '').trim() };
    });

    const targetWeeks = [];
    if (input === 'ALL') {
      for (let w = 1; w <= 14; w++) {
        if (weekMetaByNum[w]) targetWeeks.push(weekMetaByNum[w]);
      }
    } else {
      const wn = Number(input);
      if (!Number.isInteger(wn) || wn < 1 || wn > 14 || !weekMetaByNum[wn]) {
        ui.alert('กรุณาพิมพ์เลขสัปดาห์ 1–14 หรือพิมพ์ ALL');
        return;
      }
      targetWeeks.push(weekMetaByNum[wn]);
    }

    const crSheet = getOrCreateClassroomSheet_();
    const existingByWeek = {};
    if (crSheet.getLastRow() >= 2) {
      const existing = crSheet.getRange(2, 1, crSheet.getLastRow() - 1, 8).getValues();
      existing.forEach((r) => {
        if (String(r[3]).trim() === course.courseId && String(r[4]).trim()) {
          existingByWeek[String(r[0]).trim()] = String(r[4]).trim();
        }
      });
    }

    const stateMode = input === 'ALL' ? 'DRAFT' : 'PUBLISHED';
    let createdCount = 0;
    let skippedCount = 0;

    targetWeeks.forEach((wk) => {
      if (existingByWeek[wk.weekId]) {
        skippedCount++;
        return;
      }
      const title = `SCPY159 Weekly Quiz — สัปดาห์ที่ ${wk.weekNum}: ${wk.title}`;
      const work = {
        title,
        description: `แบบทดสอบประจำสัปดาห์ที่ ${wk.weekNum} (${wk.title}) วิชา SCPY159\nทำแบบทดสอบได้ที่: ${QUIZ_WEB_URL}`,
        materials: [{ link: { url: QUIZ_WEB_URL, title: 'SCPY159 Weekly Quiz' } }],
        workType: 'ASSIGNMENT',
        maxPoints: 5,
        state: stateMode,
      };
      const created = Classroom.Courses.CourseWork.create(work, course.courseId);
      crSheet.appendRow([wk.weekId, wk.weekNum, title, course.courseId, created.id, stateMode, '', 0]);
      createdCount++;
    });

    ui.alert(
      'สร้างงานใน Classroom เรียบร้อยแล้ว',
      `สร้างงานใหม่: ${createdCount} งาน (${stateMode})\nข้ามงานที่มีอยู่แล้ว: ${skippedCount} งาน\n\nบันทึก CourseWorkID ไว้ในแท็บ "Classroom" แล้ว`,
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert('เกิดข้อผิดพลาด', String(err), ui.ButtonSet.OK);
  }
}

function readClassroomUserIdMap_() {
  const mapSheet = getOrCreateClassroomMapSheet_();
  const userIdToSid = {};
  if (mapSheet.getLastRow() < 2) return userIdToSid;
  const values = mapSheet.getRange(2, 1, mapSheet.getLastRow() - 1, 6).getValues();
  values.forEach((r) => {
    const sid = String(r[0] || '').trim();
    const uid = String(r[3] || '').trim();
    if (sid && uid) userIdToSid[uid] = sid;
  });
  return userIdToSid;
}

function pushGradesForWeekInternal_(courseId, weekId, courseWorkId, publishFinalGrade) {
  const userIdToSid = readClassroomUserIdMap_();
  const scoresSheet = getOrCreateScoresSheet_();
  const scoreBySid = {};

  if (scoresSheet.getLastRow() >= 2) {
    const vals = scoresSheet.getRange(2, 1, scoresSheet.getLastRow() - 1, 10).getValues();
    vals.forEach((r) => {
      if (String(r[1] || '').trim() === weekId) {
        const sid = String(r[4] || '').trim();
        if (sid) scoreBySid[sid] = Number(r[8]) || 0;
      }
    });
  }

  const submissions = listAllClassroomSubmissions_(courseId, courseWorkId);
  let synced = 0;
  let noScore = 0;
  let unmapped = 0;

  submissions.forEach((sub) => {
    const uid = String(sub.userId || '').trim();
    const sid = userIdToSid[uid];
    if (!sid) {
      unmapped++;
      return;
    }
    if (!(sid in scoreBySid)) {
      noScore++;
      return;
    }
    const grade = scoreBySid[sid];
    const body = publishFinalGrade ? { draftGrade: grade, assignedGrade: grade } : { draftGrade: grade };
    const mask = publishFinalGrade ? 'draftGrade,assignedGrade' : 'draftGrade';
    Classroom.Courses.CourseWork.StudentSubmissions.patch(body, courseId, courseWorkId, sub.id, {
      updateMask: mask,
    });
    synced++;
  });

  return { synced, noScore, unmapped, totalSubmissions: submissions.length };
}

function classroomPushWeekGradesMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    assertClassroomService_();
    const course = getSavedClassroomCourse_();
    if (!course.courseId) {
      ui.alert('กรุณาเลือกห้องเรียน Google Classroom ในเมนูข้อ 1 ก่อนครับ');
      return;
    }

    const res = ui.prompt(
      'ส่งคะแนนเข้า Google Classroom',
      'พิมพ์เลขสัปดาห์ที่ต้องการส่งคะแนน (1–14):',
      ui.ButtonSet.OK_CANCEL
    );
    if (res.getSelectedButton() !== ui.Button.OK) return;

    const wn = Number(res.getResponseText().trim());
    if (!Number.isInteger(wn) || wn < 1 || wn > 14) {
      ui.alert('กรุณาพิมพ์เลขสัปดาห์ 1–14');
      return;
    }
    const weekId = 'w' + String(wn).padStart(2, '0');

    const crSheet = getOrCreateClassroomSheet_();
    let rowIdx = -1;
    let courseWorkId = '';
    if (crSheet.getLastRow() >= 2) {
      const rows = crSheet.getRange(2, 1, crSheet.getLastRow() - 1, 8).getValues();
      for (let i = 0; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === weekId && String(rows[i][3]).trim() === course.courseId) {
          rowIdx = i + 2;
          courseWorkId = String(rows[i][4]).trim();
          break;
        }
      }
    }

    if (!courseWorkId) {
      ui.alert(
        'ยังไม่มีงานของสัปดาห์นี้ใน Classroom',
        `กรุณากดเมนู "3. สร้างงาน Weekly Quiz ใน Classroom" สำหรับสัปดาห์ที่ ${wn} ก่อนครับ`,
        ui.ButtonSet.OK
      );
      return;
    }

    const modeChoice = ui.alert(
      'รูปแบบการบันทึกคะแนนใน Classroom',
      'กด "Yes" เพื่อบันทึกและแสดงคะแนนให้นักศึกษาเห็นทันที (Assigned)\nกด "No" เพื่อบันทึกเป็นฉบับร่างไว้ตรวจก่อน (Draft)',
      ui.ButtonSet.YES_NO_CANCEL
    );
    if (modeChoice === ui.Button.CANCEL) return;
    const publishFinal = modeChoice === ui.Button.YES;

    const stats = pushGradesForWeekInternal_(course.courseId, weekId, courseWorkId, publishFinal);
    crSheet.getRange(rowIdx, 7, 1, 2).setValues([[new Date(), stats.synced]]);

    ui.alert(
      `ส่งคะแนนสัปดาห์ที่ ${wn} เสร็จสิ้น`,
      `ส่งคะแนนสำเร็จ: ${stats.synced} คน\n` +
        `ยังไม่ได้ทำแบบทดสอบ: ${stats.noScore} คน\n` +
        `ยังไม่จับคู่ใน ClassroomMap: ${stats.unmapped} คน`,
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert('เกิดข้อผิดพลาด', String(err), ui.ButtonSet.OK);
  }
}

function classroomPushAllGradesMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    assertClassroomService_();
    const course = getSavedClassroomCourse_();
    if (!course.courseId) {
      ui.alert('กรุณาเลือกห้องเรียน Google Classroom ในเมนูข้อ 1 ก่อนครับ');
      return;
    }

    const crSheet = getOrCreateClassroomSheet_();
    if (crSheet.getLastRow() < 2) {
      ui.alert('ยังไม่มีงานที่สร้างไว้ในแท็บ Classroom กรุณากดเมนูข้อ 3 ก่อนครับ');
      return;
    }

    const modeChoice = ui.alert(
      'ส่งคะแนนทุกสัปดาห์เข้า Classroom',
      'กด "Yes" เพื่อบันทึกและแสดงคะแนนให้นักศึกษาเห็นทันที (Assigned)\nกด "No" เพื่อบันทึกเป็นฉบับร่างไว้ตรวจก่อน (Draft)',
      ui.ButtonSet.YES_NO_CANCEL
    );
    if (modeChoice === ui.Button.CANCEL) return;
    const publishFinal = modeChoice === ui.Button.YES;

    const rows = crSheet.getRange(2, 1, crSheet.getLastRow() - 1, 8).getValues();
    let totalWeeks = 0;
    let totalSynced = 0;

    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]).trim() !== course.courseId) continue;
      const weekId = String(rows[i][0]).trim();
      const cwId = String(rows[i][4]).trim();
      if (!weekId || !cwId) continue;
      const stats = pushGradesForWeekInternal_(course.courseId, weekId, cwId, publishFinal);
      crSheet.getRange(i + 2, 7, 1, 2).setValues([[new Date(), stats.synced]]);
      totalWeeks++;
      totalSynced += stats.synced;
    }

    ui.alert(
      'ส่งคะแนนทุกสัปดาห์เสร็จสิ้น',
      `อัปเดตทั้งหมด ${totalWeeks} สัปดาห์\nส่งคะแนนรวม ${totalSynced} รายการ`,
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert('เกิดข้อผิดพลาด', String(err), ui.ButtonSet.OK);
  }
}
