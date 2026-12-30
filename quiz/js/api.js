/**
 * ชั้นจัดการข้อมูลและการส่งคะแนน (Google Apps Script + Local Demo Fallback)
 */
window.QuizAPI = (function () {
  const STORAGE_KEYS = {
    STUDENT: 'scpy159_student_v1',
    SUBMISSIONS: 'scpy159_submissions_v1',
    WEEK_OVERRIDES: 'scpy159_week_overrides_v1',
    QUESTION_OVERRIDES: 'scpy159_question_overrides_v1',
    SCRIPT_URL_OVERRIDE: 'scpy159_script_url_v1',
  };

  function getAppsScriptUrl() {
    const override = (localStorage.getItem(STORAGE_KEYS.SCRIPT_URL_OVERRIDE) || '').trim();
    if (override) return override;
    return (window.QUIZ_CONFIG && window.QUIZ_CONFIG.appsScriptUrl || '').trim();
  }

  function setScriptUrlOverride(url) {
    const clean = (url || '').trim();
    if (clean) {
      localStorage.setItem(STORAGE_KEYS.SCRIPT_URL_OVERRIDE, clean);
    } else {
      localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL_OVERRIDE);
    }
  }

  function isCloudEnabled() {
    return Boolean(getAppsScriptUrl());
  }

  function loadStudent() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.STUDENT) || 'null');
    } catch {
      return null;
    }
  }

  function saveStudent(student) {
    localStorage.setItem(STORAGE_KEYS.STUDENT, JSON.stringify(student));
  }

  function loadAllSubmissions() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.SUBMISSIONS) || '[]');
    } catch {
      return [];
    }
  }

  function saveAllSubmissions(list) {
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
  }

  function findLocalSubmission(studentId, weekId) {
    const all = loadAllSubmissions();
    return all.find((item) => item.studentId === studentId && item.weekId === weekId) || null;
  }

  function removeLocalSubmission(studentId, weekId) {
    const all = loadAllSubmissions();
    const next = all.filter(
      (item) => !(item.studentId === studentId && item.weekId === weekId)
    );
    if (next.length !== all.length) {
      saveAllSubmissions(next);
    }
  }

  function clearLocalSubmissions() {
    localStorage.removeItem(STORAGE_KEYS.SUBMISSIONS);
  }

  function loadWeekOverrides() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.WEEK_OVERRIDES) || '{}');
    } catch {
      return {};
    }
  }

  function saveWeekOverride(weekId, patch) {
    const current = loadWeekOverrides();
    current[weekId] = { ...(current[weekId] || {}), ...patch };
    localStorage.setItem(STORAGE_KEYS.WEEK_OVERRIDES, JSON.stringify(current));
  }

  function loadQuestionOverrides() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.QUESTION_OVERRIDES) || '{}');
    } catch {
      return {};
    }
  }

  function saveLocalQuestionOverride(questionId, payload) {
    const current = loadQuestionOverrides();
    if (payload === null) {
      delete current[questionId];
    } else {
      current[questionId] = payload;
    }
    localStorage.setItem(STORAGE_KEYS.QUESTION_OVERRIDES, JSON.stringify(current));
  }

  /**
   * ดึงสถานะเปิด/ปิดสัปดาห์และการแก้ไขข้อสอบแบบเรียลไทม์จากฐานข้อมูล
   */
  async function fetchCloudSettings() {
    const url = getAppsScriptUrl();
    if (!url) return null;
    try {
      const res = await fetch(`${url}?action=settings&_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.status === 'ok') {
        return {
          settings: data.settings || {},
          questionOverrides: data.questionOverrides || {},
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * (เฉพาะอาจารย์) บันทึกหรือคืนค่าเริ่มต้นการแก้ไขข้อสอบลงแท็บ Questions ในฐานข้อมูล
   */
  async function saveCloudQuestionOverride(pin, weekId, questionId, payload) {
    const url = getAppsScriptUrl();
    if (!url) {
      saveLocalQuestionOverride(questionId, payload);
      return { ok: true, localOnly: true };
    }
    try {
      const action = payload === null ? 'resetQuestion' : 'saveQuestion';
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action,
          pin,
          weekId,
          questionId,
          payload,
        }),
      });
      const data = await res.json();
      return { ok: Boolean(data && data.status === 'ok'), message: data && data.message };
    } catch {
      return { ok: false, message: 'Network error' };
    }
  }

  /**
   * ตรวจสอบรหัสนักศึกษาจากแท็บ Roster ใน Google Sheets (คืนเฉพาะข้อมูลของรหัสนี้เท่านั้น — ปลอดภัย PDPA)
   * พร้อมคืนรายการสัปดาห์ที่นักศึกษาคนนี้ส่งไปแล้ว (ป้องกันการเปลี่ยนเครื่องทำซ้ำ)
   */
  async function lookupStudentCloud(studentId) {
    const url = getAppsScriptUrl();
    if (!url) return null;
    try {
      const res = await fetch(
        `${url}?action=lookup&studentId=${encodeURIComponent(studentId)}&_t=${Date.now()}`,
        { method: 'GET', cache: 'no-store' }
      );
      if (!res.ok) return null;
      const data = await res.json();
      return data && data.status === 'ok' ? data : null;
    } catch {
      return null;
    }
  }

  /**
   * (เฉพาะอาจารย์) อัปเดตสถานะเปิด/ปิดสัปดาห์หรือการแสดงเฉลยลงแท็บ Settings ใน Google Sheets
   */
  async function updateCloudWeekSetting(pin, weekId, patch) {
    const url = getAppsScriptUrl();
    if (!url) return { ok: false, localOnly: true };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'updateSettings',
          pin,
          weekId,
          ...patch,
        }),
      });
      const data = await res.json();
      return { ok: Boolean(data && data.status === 'ok'), message: data && data.message };
    } catch {
      return { ok: false, message: 'Network error' };
    }
  }

  /**
   * (เฉพาะอาจารย์) อนุญาตหรือยกเลิกสิทธิ์ทำควิซย้อนหลัง (Make-up) รายบุคคล
   * ตั้งเวลาหมดอายุอัตโนมัติเท่ากับเวลาทำควิซของสัปดาห์นั้น (durationMinutes)
   */
  async function toggleCloudMakeup(pin, studentId, weekId, studentName, allow, durationMinutes = 15) {
    const url = getAppsScriptUrl();
    if (!url) {
      return {
        ok: true,
        localOnly: true,
        expiresAt: allow ? new Date(Date.now() + durationMinutes * 60000).toISOString() : null,
      };
    }
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'toggleMakeup',
          pin,
          studentId,
          weekId,
          studentName,
          allow: Boolean(allow),
          durationMinutes: Number(durationMinutes) || 15,
        }),
      });
      const data = await res.json();
      return {
        ok: Boolean(data && data.status === 'ok'),
        expiresAt: data && data.expiresAt ? data.expiresAt : null,
        message: data && data.message,
      };
    } catch {
      return { ok: false, message: 'Network error' };
    }
  }

  /**
   * (เฉพาะอาจารย์) ลบผลส่งเดิมของนักศึกษา และเปิดสิทธิ์ให้ทำใหม่ตามเวลาของสัปดาห์นั้น
   */
  async function resetCloudSubmission(pin, studentId, weekId, studentName, durationMinutes = 15) {
    const url = getAppsScriptUrl();
    if (!url) {
      removeLocalSubmission(studentId, weekId);
      return {
        ok: true,
        localOnly: true,
        expiresAt: new Date(Date.now() + durationMinutes * 60000).toISOString(),
      };
    }
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'resetSubmission',
          pin,
          studentId,
          weekId,
          studentName,
          durationMinutes: Number(durationMinutes) || 15,
        }),
      });
      const data = await res.json();
      return {
        ok: Boolean(data && data.status === 'ok'),
        expiresAt: data && data.expiresAt ? data.expiresAt : null,
        message: data && data.message,
      };
    } catch {
      return { ok: false, message: 'Network error' };
    }
  }

  /**
   * (เฉพาะอาจารย์) กู้คืนผลส่งเดิมที่เพิ่งลบ (Undo ลบผล)
   */
  async function restoreCloudSubmission(pin, studentId, weekId) {
    const url = getAppsScriptUrl();
    if (!url) return { ok: false, message: 'Local demo mode' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'restoreSubmission',
          pin,
          studentId,
          weekId,
        }),
      });
      const data = await res.json();
      return {
        ok: Boolean(data && data.status === 'ok'),
        restored: data && data.restored ? data.restored : null,
        message: data && data.message,
      };
    } catch {
      return { ok: false, message: 'Network error' };
    }
  }

  /**
   * (เฉพาะอาจารย์) ดึงรายชื่อคลาส + คะแนนที่ส่งทั้งหมดจาก Google Sheets
   */
  async function fetchCloudSummary(pin) {
    const url = getAppsScriptUrl();
    if (!url) return null;
    try {
      const res = await fetch(
        `${url}?action=summary&pin=${encodeURIComponent(pin)}`,
        { method: 'GET' }
      );
      if (!res.ok) return null;
      const data = await res.json();
      return data && data.status === 'ok' ? data : null;
    } catch {
      return null;
    }
  }

  /**
   * ตรวจสอบกับ Google Sheets ว่านักศึกษาเคยส่งสัปดาห์นี้ไปแล้วหรือไม่ (เฉพาะเมื่อต่อ Apps Script)
   */
  async function checkAlreadySubmittedCloud(studentId, weekId) {
    const url = getAppsScriptUrl();
    if (!url) return { exists: false };

    try {
      const checkUrl = `${url}?action=check&studentId=${encodeURIComponent(studentId)}&weekId=${encodeURIComponent(weekId)}`;
      const res = await fetch(checkUrl, { method: 'GET' });
      if (!res.ok) return { exists: false };
      const data = await res.json();
      return { exists: Boolean(data && data.exists), record: data.record || null };
    } catch {
      // หากเครือข่ายมีปัญหา ให้ fallback ไปใช้การเช็คในเครื่องและตอน POST
      return { exists: false };
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * ส่งคะแนนไปยัง Google Sheets (ถ้าตั้งค่า URL ไว้) พร้อมระบบลองส่งซ้ำอัตโนมัติสูงสุด 3 ครั้ง
   * เพื่อรองรับกรณีนักศึกษา 200+ คนกดส่งพร้อมกันในช่วงใกล้หมดเวลา
   */
  async function submitAttempt(payload) {
    const url = getAppsScriptUrl();
    let syncStatus = 'local';
    let syncMessage = 'บันทึกในโหมดทดสอบ (เครื่องนี้เท่านั้น)';

    if (url) {
      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          // ใช้ text/plain เพื่อหลีกเลี่ยง CORS preflight ของ Google Apps Script Web App
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload),
          });
          const text = await res.text();
          let data = null;
          try {
            data = JSON.parse(text);
          } catch {
            data = null;
          }

          if (data && data.status === 'duplicate') {
            syncStatus = 'duplicate';
            syncMessage = 'ระบบพบว่านักศึกษาเคยส่งแบบทดสอบสัปดาห์นี้ไปแล้ว (เก็บคะแนนครั้งแรก)';
            break;
          } else if (res.ok && (!data || data.status === 'ok')) {
            syncStatus = 'synced';
            syncMessage = 'ส่งคะแนนเข้าฐานข้อมูลเรียบร้อยแล้ว';
            break;
          } else {
            syncStatus = 'error';
            syncMessage = 'ส่งเข้าฐานข้อมูลไม่สำเร็จ แต่สำรองผลไว้ในเครื่องนี้แล้ว';
          }
        } catch {
          syncStatus = 'error';
          syncMessage = 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ แต่สำรองผลไว้ในเครื่องนี้แล้ว';
        }

        if (attempt < maxAttempts) {
          // รอแบบ jittered backoff (1.2–2.8 วินาที) ก่อนลองใหม่
          await sleep(1000 * attempt + Math.floor(Math.random() * 800));
        }
      }
    }

    const record = {
      ...payload,
      syncStatus,
      syncMessage,
    };

    const all = loadAllSubmissions();
    const existingIdx = all.findIndex(
      (item) => item.studentId === payload.studentId && item.weekId === payload.weekId
    );
    if (existingIdx >= 0) {
      all[existingIdx] = record;
    } else {
      all.unshift(record);
    }
    saveAllSubmissions(all);

    return record;
  }

  function downloadCsvFile(filename, header, rowArrays) {
    const escapeCell = (v) => {
      const s = String(v == null ? '' : v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const lines = [
      header.join(','),
      ...rowArrays.map((row) => row.map(escapeCell).join(',')),
    ];

    const bom = '\uFEFF';
    const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /**
   * Export คะแนนที่ส่งในเครื่องเป็นไฟล์ CSV (ใส่ UTF-8 BOM เพื่อให้เปิดภาษาไทยใน Excel ได้ทันที)
   */
  function exportCsv() {
    const rows = loadAllSubmissions();
    const header = [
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
      'ReceiptCode',
      'SyncStatus',
    ];

    const data = rows.map((r) => [
      r.submittedAt,
      r.weekId,
      r.weekNumber,
      r.weekTitle,
      r.studentId,
      r.studentName,
      r.faculty || '',
      r.program || r.section || '',
      r.score,
      r.maxScore,
      r.percent,
      r.durationSec,
      r.receiptCode,
      r.syncStatus,
    ]);

    downloadCsvFile(
      `SCPY159_Submitted_${new Date().toISOString().slice(0, 10)}.csv`,
      header,
      data
    );
  }

  /**
   * Export ใบคะแนนทั้งคลาสตามลำดับรายชื่อลงทะเบียน (1–262) สำหรับสัปดาห์ที่เลือก
   * สามารถส่ง rosterList และ submissionsList จาก Google Sheets เข้ามาได้
   */
  function exportClassGradebookCsv(week, rosterOverride = null, submissionsOverride = null) {
    const roster = rosterOverride || (window.STUDENT_ROSTER ? window.STUDENT_ROSTER.list : []);
    const allSubs = submissionsOverride || loadAllSubmissions();
    const subByStudent = new Map();
    allSubs
      .filter((s) => s.weekId === week.id)
      .forEach((s) => subByStudent.set(s.studentId, s));

    const header = [
      'ลำดับ',
      'รหัสนักศึกษา',
      'ชื่อ - นามสกุล',
      'ชั้นปี',
      'คณะ',
      'หลักสูตร',
      `คะแนน_W${week.weekNumber}`,
      'คะแนนเต็ม',
      'เปอร์เซ็นต์',
      'สถานะ',
      'เวลาที่ส่ง',
    ];

    const data = roster.map((st) => {
      const sub = subByStudent.get(st.studentId);
      return [
        st.order,
        st.studentId,
        st.studentName,
        st.year,
        st.faculty,
        st.program,
        sub ? sub.score : '',
        week.questions.length,
        sub ? sub.percent : '',
        sub ? 'ส่งแล้ว' : 'ยังไม่ส่ง',
        sub ? sub.submittedAt : '',
      ];
    });

    downloadCsvFile(
      `SCPY159_Gradebook_Week${String(week.weekNumber).padStart(2, '0')}_${new Date().toISOString().slice(0, 10)}.csv`,
      header,
      data
    );
  }

  /**
   * Export ใบคะแนนรวมทั้งภาคการศึกษา (W1–W14 + คะแนนรวม) สำหรับนักศึกษาทุกคนในรายชื่อ
   */
  function exportFullSemesterCsv(rosterOverride = null, submissionsOverride = null) {
    const roster = rosterOverride || (window.STUDENT_ROSTER ? window.STUDENT_ROSTER.list : []);
    const allSubs = submissionsOverride || loadAllSubmissions();
    const weeks = window.QUIZ_BANK || [];

    const scoreLookup = new Map(); // `${studentId}:${weekId}` -> score
    allSubs.forEach((s) => {
      const key = `${s.studentId}:${s.weekId}`;
      if (!scoreLookup.has(key)) scoreLookup.set(key, Number(s.score || 0));
    });

    const totalPossible = weeks.reduce((acc, w) => acc + w.questions.length, 0);
    const header = [
      'ลำดับ',
      'รหัสนักศึกษา',
      'ชื่อ - นามสกุล',
      'ชั้นปี',
      'คณะ',
      'หลักสูตร',
      ...weeks.map((w) => `W${w.weekNumber}`),
      'ส่งแล้ว(สัปดาห์)',
      'คะแนนรวม',
      `คะแนนเต็ม(${totalPossible})`,
      'เปอร์เซ็นต์รวม',
    ];

    const data = roster.map((st) => {
      let submittedWeeks = 0;
      let totalScore = 0;
      const weekCells = weeks.map((w) => {
        const key = `${st.studentId}:${w.id}`;
        if (scoreLookup.has(key)) {
          const sc = scoreLookup.get(key);
          submittedWeeks++;
          totalScore += sc;
          return sc;
        }
        return '';
      });
      const totalPct = totalPossible > 0 ? Math.round((totalScore / totalPossible) * 1000) / 10 : 0;
      return [
        st.order,
        st.studentId,
        st.studentName,
        st.year,
        st.faculty,
        st.program,
        ...weekCells,
        submittedWeeks,
        totalScore,
        totalPossible,
        totalPct,
      ];
    });

    downloadCsvFile(
      `SCPY159_Full_Semester_W1_W${weeks.length}_${new Date().toISOString().slice(0, 10)}.csv`,
      header,
      data
    );
  }

  async function googleSignInCloud(idToken) {
    const url = getAppsScriptUrl();
    if (!url) return { status: 'error', message: 'ยังไม่ได้เชื่อมต่อฐานข้อมูล' };
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'googleSignIn', idToken }),
      });
      return await resp.json();
    } catch (err) {
      return { status: 'error', message: 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง' };
    }
  }

  async function linkGoogleStudentCloud(idToken, studentId) {
    const url = getAppsScriptUrl();
    if (!url) return { status: 'error', message: 'ยังไม่ได้เชื่อมต่อฐานข้อมูล' };
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'linkGoogleStudent', idToken, studentId }),
      });
      return await resp.json();
    } catch (err) {
      return { status: 'error', message: 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง' };
    }
  }

  return {
    getAppsScriptUrl,
    setScriptUrlOverride,
    isCloudEnabled,
    loadStudent,
    saveStudent,
    loadAllSubmissions,
    findLocalSubmission,
    removeLocalSubmission,
    clearLocalSubmissions,
    loadWeekOverrides,
    saveWeekOverride,
    loadQuestionOverrides,
    saveLocalQuestionOverride,
    fetchCloudSettings,
    saveCloudQuestionOverride,
    toggleCloudMakeup,
    resetCloudSubmission,
    restoreCloudSubmission,
    lookupStudentCloud,
    googleSignInCloud,
    linkGoogleStudentCloud,
    updateCloudWeekSetting,
    fetchCloudSummary,
    checkAlreadySubmittedCloud,
    submitAttempt,
    exportCsv,
    exportClassGradebookCsv,
    exportFullSemesterCsv,
  };
})();
