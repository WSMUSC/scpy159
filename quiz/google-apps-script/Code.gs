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
const INSTRUCTOR_PIN = '1590'; // เปลี่ยนให้ตรงกับ js/config.js

const DEFAULT_WEEKS = [
  ['w01', 1, 'บทนำ หน่วย และการแปลงหน่วย', true, true],
  ['w02', 2, 'การเคลื่อนที่ (Kinematics)', true, true],
  ['w03', 3, 'แรงและกฎการเคลื่อนที่ของนิวตัน', true, true],
  ['w04', 4, 'งาน พลังงาน กำลัง และประสิทธิภาพของมนุษย์', false, true],
  ['w05', 5, 'ความร้อนและอุณหพลศาสตร์', false, true],
  ['w06', 6, 'สถิตศาสตร์ของไหล (Static Fluids)', false, true],
  ['w07', 7, 'พลศาสตร์ของไหล (Dynamic Fluids)', false, true],
  ['w08', 8, 'คลื่น (Waves)', false, true],
  ['w09', 9, 'เสียงและอัลตราซาวด์ทางการแพทย์', false, true],
  ['w10', 10, 'ไฟฟ้าสถิต (Electrostatics)', false, true],
  ['w11', 11, 'กระแสไฟฟ้าและวงจรไฟฟ้า', false, true],
  ['w12', 12, 'แม่เหล็กไฟฟ้า (Magnetism)', false, true],
  ['w13', 13, 'คลื่นแม่เหล็กไฟฟ้า (EM Waves)', false, true],
  ['w14', 14, 'ทัศนศาสตร์และการมองเห็น (Optics)', false, true],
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
      const res = lookupRosterStudent_(params.studentId);
      const submittedMap = getSubmittedWeeksForStudent_(params.studentId);
      const makeups = getMakeupsForStudent_(params.studentId);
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

    // 2) นักศึกษาส่งคะแนนควิซ
    const studentId = String(data.studentId || '').trim();
    const weekId = String(data.weekId || '').trim();
    if (!studentId || !weekId) {
      return jsonOutput_({ status: 'error', message: 'Missing studentId or weekId' });
    }

    // ตรวจกับ Roster ฝั่งเซิร์ฟเวอร์ (ถ้ามีข้อมูลในแท็บ Roster)
    const rosterCheck = lookupRosterStudent_(studentId);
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
