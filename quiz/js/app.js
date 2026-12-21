/**
 * ตัวควบคุมหลักของแอป SCPY159 Weekly Quiz
 */
(function () {
  const state = {
    student: null,
    activeWeek: null,
    activeQuestions: [],
    answers: {},
    startedAtMs: null,
    remainingSec: 0,
    timerId: null,
    isSubmitting: false,
    instructorUnlocked: false,
    instructorPinEntered: '',
    cloudSettings: null,
    cloudSubmittedByWeek: {},
    cloudSummary: null,
    cloudLookupCache: {},
    lookupDebounceTimer: null,
  };

  // DOM References
  const el = {
    brandHome: document.getElementById('brandHome'),
    heroQuote: document.getElementById('heroQuote'),
    heroQuoteAuthor: document.getElementById('heroQuoteAuthor'),
    headerCourseCode: document.getElementById('headerCourseCode'),
    headerCourseName: document.getElementById('headerCourseName'),
    connectionBadge: document.getElementById('connectionBadge'),
    studentChip: document.getElementById('studentChip'),
    studentChipText: document.getElementById('studentChipText'),
    btnSwitchStudent: document.getElementById('btnSwitchStudent'),

    screenHome: document.getElementById('screenHome'),
    screenQuiz: document.getElementById('screenQuiz'),
    screenResult: document.getElementById('screenResult'),

    studentForm: document.getElementById('studentForm'),
    btnSaveStudent: document.getElementById('btnSaveStudent'),
    verifiedStudentCard: document.getElementById('verifiedStudentCard'),
    verifiedStudentId: document.getElementById('verifiedStudentId'),
    verifiedStudentName: document.getElementById('verifiedStudentName'),
    verifiedStudentMeta: document.getElementById('verifiedStudentMeta'),
    btnChangeUser: document.getElementById('btnChangeUser'),
    inputStudentId: document.getElementById('inputStudentId'),
    rosterPreview: document.getElementById('rosterPreview'),
    rosterPreviewName: document.getElementById('rosterPreviewName'),
    rosterPreviewMeta: document.getElementById('rosterPreviewMeta'),
    manualStudentFields: document.getElementById('manualStudentFields'),
    inputSection: document.getElementById('inputSection'),
    inputStudentName: document.getElementById('inputStudentName'),
    studentFormError: document.getElementById('studentFormError'),
    weekSummaryText: document.getElementById('weekSummaryText'),
    weeksGrid: document.getElementById('weeksGrid'),

    quizWeekBadge: document.getElementById('quizWeekBadge'),
    quizTitleInline: document.getElementById('quizTitleInline'),
    timerBox: document.getElementById('timerBox'),
    timerDisplay: document.getElementById('timerDisplay'),
    progressCountText: document.getElementById('progressCountText'),
    seedInfoText: document.getElementById('seedInfoText'),
    progressFill: document.getElementById('progressFill'),
    questionNav: document.getElementById('questionNav'),
    quizForm: document.getElementById('quizForm'),
    questionsContainer: document.getElementById('questionsContainer'),
    btnExitQuiz: document.getElementById('btnExitQuiz'),
    btnSubmitQuiz: document.getElementById('btnSubmitQuiz'),

    resultWeekLabel: document.getElementById('resultWeekLabel'),
    resultSyncBadge: document.getElementById('resultSyncBadge'),
    resultScoreBig: document.getElementById('resultScoreBig'),
    resultScorePct: document.getElementById('resultScorePct'),
    resultHeadline: document.getElementById('resultHeadline'),
    resultSubtext: document.getElementById('resultSubtext'),
    receiptStudentId: document.getElementById('receiptStudentId'),
    receiptStudentName: document.getElementById('receiptStudentName'),
    receiptDuration: document.getElementById('receiptDuration'),
    receiptCode: document.getElementById('receiptCode'),
    btnBackToWeeks: document.getElementById('btnBackToWeeks'),
    reviewLockedBanner: document.getElementById('reviewLockedBanner'),
    reviewList: document.getElementById('reviewList'),

    confirmModal: document.getElementById('confirmModal'),
    confirmModalBody: document.getElementById('confirmModalBody'),
    btnCancelConfirm: document.getElementById('btnCancelConfirm'),
    btnConfirmSubmit: document.getElementById('btnConfirmSubmit'),

    btnOpenInstructor: document.getElementById('btnOpenInstructor'),
    instructorModal: document.getElementById('instructorModal'),
    btnCloseInstructor: document.getElementById('btnCloseInstructor'),
    instructorPinGate: document.getElementById('instructorPinGate'),
    instructorPinForm: document.getElementById('instructorPinForm'),
    inputInstructorPin: document.getElementById('inputInstructorPin'),
    pinError: document.getElementById('pinError'),
    instructorPanelBody: document.getElementById('instructorPanelBody'),
    instructorWeeksList: document.getElementById('instructorWeeksList'),
    rosterTotalCount: document.getElementById('rosterTotalCount'),
    rosterSummaryBar: document.getElementById('rosterSummaryBar'),
    selectRosterWeek: document.getElementById('selectRosterWeek'),
    selectRosterProgram: document.getElementById('selectRosterProgram'),
    selectRosterStatus: document.getElementById('selectRosterStatus'),
    btnExportGradebookCsv: document.getElementById('btnExportGradebookCsv'),
    rosterTableBody: document.getElementById('rosterTableBody'),
    localRecordCount: document.getElementById('localRecordCount'),
    recordsTableBody: document.getElementById('recordsTableBody'),
    btnExportCsv: document.getElementById('btnExportCsv'),
    btnClearLocalAttempts: document.getElementById('btnClearLocalAttempts'),
    sheetsStatusText: document.getElementById('sheetsStatusText'),
    inputOverrideScriptUrl: document.getElementById('inputOverrideScriptUrl'),
    btnSaveScriptUrl: document.getElementById('btnSaveScriptUrl'),

    toast: document.getElementById('toast'),
  };

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.toast.classList.add('hidden'), 3200);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatMMSS(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function formatThaiDateTime(iso) {
    try {
      return new Date(iso).toLocaleString('th-TH', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
    } catch {
      return iso;
    }
  }

  /**
   * แปลงสถานะสัปดาห์ให้เป็น 1 ใน 3 ค่า: 'open' | 'closed' | 'hidden'
   */
  function normalizeWeekStatus(ov, fallbackIsOpen) {
    if (ov && (ov.status === 'open' || ov.status === 'closed' || ov.status === 'hidden')) {
      return ov.status;
    }
    if (ov && typeof ov.isOpen === 'boolean') {
      return ov.isOpen ? 'open' : 'hidden';
    }
    return fallbackIsOpen ? 'open' : 'hidden';
  }

  /**
   * รวมการตั้งค่าสัปดาห์จาก QUIZ_BANK -> ฐานข้อมูล Settings -> Local override (โหมดทดสอบ)
   */
  function getEffectiveWeeks() {
    const overrides = window.QuizAPI.isCloudEnabled()
      ? state.cloudSettings || {}
      : window.QuizAPI.loadWeekOverrides();
    return window.QUIZ_BANK.map((w) => {
      const ov = overrides[w.id] || {};
      const status = normalizeWeekStatus(ov, w.isOpen);
      return {
        ...w,
        status,
        isOpen: status === 'open',
        isClosed: status === 'closed',
        showSolutionsAfterSubmit:
          typeof ov.showSolutionsAfterSubmit === 'boolean'
            ? ov.showSolutionsAfterSubmit
            : w.showSolutionsAfterSubmit,
      };
    });
  }

  function updateConnectionBadge() {
    const connected = window.QuizAPI.isCloudEnabled();
    el.connectionBadge.textContent = connected ? 'เชื่อมฐานข้อมูลแล้ว' : 'โหมดทดสอบ (Local)';
    el.connectionBadge.classList.toggle('connected', connected);
  }

  function isRosterModeActive() {
    if (!window.QUIZ_CONFIG.requireRoster) return false;
    if (window.QuizAPI.isCloudEnabled()) return true;
    return Boolean(window.STUDENT_ROSTER && window.STUDENT_ROSTER.hasRoster());
  }

  function showRosterPreview(student) {
    if (!student) {
      el.rosterPreview.classList.add('hidden');
      if (isRosterModeActive()) el.btnSaveStudent.classList.add('hidden');
      return;
    }
    el.rosterPreviewName.textContent = student.studentName;
    const yearTxt = student.year ? ` (ชั้นปี ${student.year})` : '';
    el.rosterPreviewMeta.textContent = `คณะ ${student.faculty || '-'} • ${student.programShort || student.program || '-'}${yearTxt}`;
    el.rosterPreview.classList.remove('hidden');
    el.studentFormError.classList.add('hidden');
    el.btnSaveStudent.classList.remove('hidden');
  }

  function updateRosterLookupPreview(rawId) {
    if (!isRosterModeActive()) {
      el.rosterPreview.classList.add('hidden');
      el.manualStudentFields.classList.remove('hidden');
      el.btnSaveStudent.classList.remove('hidden');
      return null;
    }

    el.manualStudentFields.classList.add('hidden');
    const cleanId = String(rawId || '').trim();

    if (window.QuizAPI.isCloudEnabled()) {
      if (state.student && state.student.studentId === cleanId) {
        showRosterPreview(state.student);
        return state.student;
      }
      const cached = state.cloudLookupCache[cleanId];
      if (cached && cached.found && cached.student) {
        showRosterPreview(cached.student);
        return cached.student;
      }
      el.rosterPreview.classList.add('hidden');
      el.btnSaveStudent.classList.add('hidden');
      el.studentFormError.classList.add('hidden');

      // เมื่อพิมพ์ครบ 7 หลักในโหมด Google Sheets ให้ดึงชื่อขึ้นมาแสดงอัตโนมัติ
      clearTimeout(state.lookupDebounceTimer);
      if (window.QUIZ_CONFIG.studentIdRegex.test(cleanId)) {
        state.lookupDebounceTimer = setTimeout(async () => {
          if (el.inputStudentId.value.trim() !== cleanId) return;
          el.rosterPreviewName.textContent = 'กำลังค้นหารายชื่อ...';
          el.rosterPreviewMeta.textContent = `ตรวจสอบรหัส ${cleanId} จากฐานข้อมูล`;
          el.rosterPreview.classList.remove('hidden');
          el.btnSaveStudent.classList.add('hidden');
          const res = await window.QuizAPI.lookupStudentCloud(cleanId);
          if (el.inputStudentId.value.trim() !== cleanId) return;
          if (res) {
            state.cloudLookupCache[cleanId] = res;
            if (res.found && res.student) {
              showRosterPreview(res.student);
            } else if (res.hasRoster) {
              el.rosterPreview.classList.add('hidden');
              el.btnSaveStudent.classList.add('hidden');
              el.studentFormError.textContent = `ไม่พบรหัสนักศึกษา ${cleanId} ในรายชื่อลงทะเบียน SCPY159`;
              el.studentFormError.classList.remove('hidden');
            } else {
              el.rosterPreview.classList.add('hidden');
              el.manualStudentFields.classList.remove('hidden');
              el.btnSaveStudent.classList.remove('hidden');
            }
          } else {
            el.rosterPreview.classList.add('hidden');
            el.btnSaveStudent.classList.add('hidden');
          }
        }, 280);
      }
      return null;
    }

    const match = window.STUDENT_ROSTER ? window.STUDENT_ROSTER.findById(cleanId) : null;
    showRosterPreview(match);
    return match;
  }

  function updateStudentUI() {
    if (state.student) {
      el.inputStudentId.value = state.student.studentId;
      if (el.inputStudentName) el.inputStudentName.value = state.student.studentName;
      if (el.inputSection) el.inputSection.value = state.student.section || '';

      // ซ่อนฟอร์มยืนยันตัวตน และแสดงการ์ดข้อมูลผู้ใช้พร้อมปุ่มเปลี่ยนผู้ใช้งาน
      el.studentForm.classList.add('hidden');
      el.verifiedStudentCard.classList.remove('hidden');
      el.verifiedStudentId.textContent = `รหัส ${state.student.studentId}`;
      el.verifiedStudentName.textContent = state.student.studentName;
      const yearTxt = state.student.year ? ` (ชั้นปี ${state.student.year})` : '';
      const facProg =
        state.student.faculty || state.student.programShort
          ? `คณะ ${state.student.faculty || '-'} • ${state.student.programShort || state.student.program || '-'}${yearTxt}`
          : state.student.section || 'นักศึกษา SCPY159';
      el.verifiedStudentMeta.textContent = facProg;

      const tagPart = state.student.faculty
        ? ` (${state.student.faculty})`
        : state.student.section
          ? ` (${state.student.section})`
          : '';
      el.studentChipText.textContent = `${state.student.studentId} • ${state.student.studentName}${tagPart}`;
      el.studentChip.classList.remove('hidden');
      const progPart = state.student.programShort ? ` — ${state.student.programShort}` : '';
      el.weekSummaryText.textContent = `พร้อมทำแบบทดสอบในนาม ${state.student.studentName} (${state.student.studentId}${progPart})`;
    } else {
      el.studentForm.classList.remove('hidden');
      el.verifiedStudentCard.classList.add('hidden');
      el.studentChip.classList.add('hidden');
      updateRosterLookupPreview(el.inputStudentId.value);
      if (window.QuizAPI.isCloudEnabled()) {
        el.weekSummaryText.textContent =
          'กรุณากรอกรหัสนักศึกษา 7 หลัก แล้วกดยืนยัน (ระบบจะตรวจสอบรายชื่อกับฐานข้อมูล)';
      } else if (isRosterModeActive()) {
        el.weekSummaryText.textContent = `กรุณากรอกรหัสนักศึกษา 7 หลัก (ระบบตรวจสอบกับรายชื่อลงทะเบียน ${window.STUDENT_ROSTER.total} คน)`;
      } else {
        el.weekSummaryText.textContent =
          'กรุณากรอกรหัสนักศึกษาและชื่อ-นามสกุลด้านบนก่อนเริ่มทำแบบทดสอบ';
      }
    }
  }

  function showScreen(name) {
    el.screenHome.classList.toggle('hidden', name !== 'home');
    el.screenQuiz.classList.toggle('hidden', name !== 'quiz');
    el.screenResult.classList.toggle('hidden', name !== 'result');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * สร้างชุดข้อสอบเฉพาะรหัสนักศึกษาและสัปดาห์นั้น (deterministic)
   */
  function materializeQuestions(week, studentId) {
    const seedBase = `${window.QUIZ_CONFIG.courseCode}:${week.id}:${studentId}`;
    return week.questions.map((q, index) => {
      const rng = window.QuizRNG.create(`${seedBase}:${q.id}`);
      if (q.type === 'mcq') {
        const indexed = q.choices.map((text, origIdx) => ({ text, origIdx }));
        const shuffled = rng.shuffle(indexed);
        const correctShuffledIndex = shuffled.findIndex((c) => c.origIdx === q.answerIndex);
        return {
          id: q.id,
          index,
          type: 'mcq',
          prompt: q.prompt,
          choices: shuffled.map((c) => c.text),
          correctIndex: correctShuffledIndex,
          explanation: q.explanation,
        };
      } else {
        const gen = q.generate(rng);
        return {
          id: q.id,
          index,
          type: 'numeric',
          prompt: gen.prompt,
          formulaHint: gen.formulaHint || '',
          unit: gen.unit || '',
          answer: gen.answer,
          tolerancePct: gen.tolerancePct ?? window.QUIZ_CONFIG.defaultNumericTolerancePct,
          explanation: gen.explanation || '',
        };
      }
    });
  }

  /**
   * แสดงรายการแบบทดสอบเฉพาะสัปดาห์ที่:
   * - เปิดให้ทำ ('open') -> วงกลมสีเขียว (หรือแดงถ้าทำเสร็จแล้ว)
   * - ปิดแล้ว ('closed') -> วงกลมสีแดง (ดูย้อนหลังได้แต่ทำซ้ำไม่ได้)
   * - นักศึกษาส่งไปแล้ว -> วงกลมสีแดง
   * สัปดาห์ในอนาคต ('hidden') จะถูกซ่อนไม่ให้นักศึกษาเห็นล่วงหน้า
   */
  function renderWeeksGrid() {
    const weeks = getEffectiveWeeks();
    const visibleWeeks = weeks.filter((week) => {
      const localExisting = state.student
        ? window.QuizAPI.findLocalSubmission(state.student.studentId, week.id)
        : null;
      const cloudExisting = state.student ? state.cloudSubmittedByWeek[week.id] : null;
      return week.status === 'open' || week.status === 'closed' || Boolean(localExisting || cloudExisting);
    });

    if (visibleWeeks.length === 0) {
      el.weeksGrid.innerHTML = `
        <div class="empty-weeks-card">
          <strong>ยังไม่มีแบบทดสอบที่เปิดให้ทำในขณะนี้</strong>
          <p>เมื่ออาจารย์เปิดแบบทดสอบประจำสัปดาห์ รายการจะปรากฏที่นี่โดยอัตโนมัติ</p>
        </div>
      `;
      return;
    }

    el.weeksGrid.innerHTML = visibleWeeks
      .map((week) => {
        const localExisting = state.student
          ? window.QuizAPI.findLocalSubmission(state.student.studentId, week.id)
          : null;
        const cloudExisting = state.student ? state.cloudSubmittedByWeek[week.id] : null;
        const existing = localExisting || cloudExisting;

        let statusHtml = `<span class="status-dot-open" title="เปิดให้ทำ" aria-label="เปิดให้ทำ"></span>`;
        let btnHtml = `<button type="button" class="btn btn-primary btn-full" data-action="start-quiz" data-week="${week.id}">เริ่มทำแบบทดสอบ</button>`;

        if (existing) {
          statusHtml = `
            <span class="week-status-group">
              <span class="status-badge status-done">ส่งแล้ว (${existing.score}/${existing.maxScore})</span>
              <span class="status-dot-closed" title="ทำเสร็จแล้ว" aria-label="ทำเสร็จแล้ว"></span>
            </span>
          `;
          btnHtml = localExisting
            ? `<button type="button" class="btn btn-ghost btn-full" data-action="view-result" data-week="${week.id}">ดูผลคะแนนและเฉลย</button>`
            : `<button type="button" class="btn btn-ghost btn-full" disabled>ส่งคะแนนแล้ว (#${escapeHtml(existing.receiptCode || 'CLOUD')})</button>`;
        } else if (week.status === 'closed') {
          statusHtml = `<span class="status-dot-closed" title="ปิดรับคำตอบแล้ว" aria-label="ปิดรับคำตอบแล้ว"></span>`;
          btnHtml = `<button type="button" class="btn btn-ghost btn-full" disabled>ปิดรับคำตอบแล้ว</button>`;
        }

        const numCalc = week.questions.filter((q) => q.type === 'numeric').length;
        const numMcq = week.questions.length - numCalc;

        return `
          <article class="week-card ${week.status === 'closed' && !existing ? 'locked' : ''}">
            <div class="week-card-top">
              <span class="week-num">สัปดาห์ที่ ${week.weekNumber} • ${escapeHtml(week.chapter)}</span>
              ${statusHtml}
            </div>
            <h3>${escapeHtml(week.title)}</h3>
            <p class="week-card-desc">${escapeHtml(week.subtitle)}</p>
            <div class="week-meta">
              <span>${week.questions.length} ข้อ (ปรนัย ${numMcq} / คำนวณ ${numCalc})</span>
              <span>เวลา ${week.timeLimitMinutes} นาที</span>
            </div>
            ${btnHtml}
          </article>
        `;
      })
      .join('');
  }

  /**
   * เริ่มทำแบบทดสอบ
   */
  async function startQuiz(weekId) {
    if (!state.student) {
      el.inputStudentId.focus();
      showToast('กรุณากรอกและยืนยันข้อมูลนักศึกษาก่อนครับ');
      return;
    }

    const week = getEffectiveWeeks().find((w) => w.id === weekId);
    if (!week || week.status !== 'open') {
      showToast(
        week && week.status === 'closed'
          ? 'แบบทดสอบสัปดาห์นี้ปิดรับคำตอบแล้ว'
          : 'แบบทดสอบสัปดาห์นี้ยังไม่เปิดให้ทำ'
      );
      return;
    }

    // เช็คในเครื่องก่อน
    const localExisting = window.QuizAPI.findLocalSubmission(state.student.studentId, week.id);
    if (localExisting) {
      renderResultScreen(localExisting, week);
      return;
    }

    // ถ้าต่อ Google Sheets ให้เช็คฝั่งเซิร์ฟเวอร์ด้วย
    if (window.QuizAPI.isCloudEnabled()) {
      showToast('กำลังตรวจสอบสิทธิ์การทำแบบทดสอบ...');
      const check = await window.QuizAPI.checkAlreadySubmittedCloud(state.student.studentId, week.id);
      if (check.exists) {
        showToast('รหัสนักศึกษานี้ได้ส่งแบบทดสอบสัปดาห์นี้ไปแล้ว');
        return;
      }
    }

    state.activeWeek = week;
    state.activeQuestions = materializeQuestions(week, state.student.studentId);
    state.answers = {};
    state.startedAtMs = Date.now();
    state.remainingSec = week.timeLimitMinutes * 60;
    state.isSubmitting = false;

    el.quizWeekBadge.textContent = `สัปดาห์ที่ ${week.weekNumber}`;
    el.quizTitleInline.textContent = week.title;
    const setCode = window.QuizRNG.shortCode(`${state.student.studentId}:${week.id}`);
    el.seedInfoText.textContent = `ชุดโจทย์ #${setCode}`;

    renderQuizQuestions();
    updateProgressUI();
    startTimer();
    showScreen('quiz');
  }

  function renderQuizQuestions() {
    el.questionNav.innerHTML = state.activeQuestions
      .map(
        (q, i) =>
          `<button type="button" class="q-pill" data-jump="${q.id}" aria-label="ไปข้อที่ ${i + 1}">${i + 1}</button>`
      )
      .join('');

    el.questionsContainer.innerHTML = state.activeQuestions
      .map((q, i) => {
        if (q.type === 'mcq') {
          const choicesHtml = q.choices
            .map(
              (choiceText, cIdx) => `
                <label class="choice-label" data-qid="${q.id}" data-cidx="${cIdx}">
                  <input type="radio" name="q_${q.id}" value="${cIdx}" />
                  <span>${escapeHtml(choiceText)}</span>
                </label>
              `
            )
            .join('');

          return `
            <article class="question-card" id="card_${q.id}">
              <div class="q-header">
                <span class="q-number">ข้อที่ ${i + 1}</span>
                <span class="q-type-tag">ปรนัยเชิงแนวคิด</span>
              </div>
              <p class="q-prompt">${escapeHtml(q.prompt)}</p>
              <div class="choices-list">${choicesHtml}</div>
            </article>
          `;
        } else {
          return `
            <article class="question-card" id="card_${q.id}">
              <div class="q-header">
                <span class="q-number">ข้อที่ ${i + 1}</span>
                <span class="q-type-tag numeric">คำนวณ (สุ่มตัวเลขเฉพาะบุคคล)</span>
              </div>
              <p class="q-prompt">${escapeHtml(q.prompt)}</p>
              ${q.formulaHint ? `<div class="q-hint">คำใบ้สูตร/หน่วย: ${escapeHtml(q.formulaHint)}</div>` : ''}
              <div class="numeric-input-wrap">
                <input
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="กรอกเฉพาะตัวเลข"
                  data-numeric-qid="${q.id}"
                />
                <span class="numeric-unit">${escapeHtml(q.unit || '-')}</span>
              </div>
              <div class="numeric-note">พิมพ์เฉพาะตัวเลข (เช่น 12.5 หรือ -2.5) ยอมรับค่าคลาดเคลื่อนจากการปัดเศษ ±${q.tolerancePct}%</div>
            </article>
          `;
        }
      })
      .join('');
  }

  function updateProgressUI() {
    const total = state.activeQuestions.length;
    let answeredCount = 0;

    state.activeQuestions.forEach((q) => {
      const val = state.answers[q.id];
      const isAnswered = val !== undefined && val !== null && String(val).trim() !== '';
      if (isAnswered) answeredCount++;

      const pill = el.questionNav.querySelector(`[data-jump="${q.id}"]`);
      if (pill) pill.classList.toggle('answered', isAnswered);
    });

    el.progressCountText.textContent = `ตอบแล้ว ${answeredCount} / ${total} ข้อ`;
    el.progressFill.style.width = `${total > 0 ? Math.round((answeredCount / total) * 100) : 0}%`;
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    const tick = () => {
      el.timerDisplay.textContent = formatMMSS(state.remainingSec);
      el.timerBox.classList.toggle('warn', state.remainingSec <= 120 && state.remainingSec > 30);
      el.timerBox.classList.toggle('danger', state.remainingSec <= 30);

      if (state.remainingSec <= 0) {
        stopTimer();
        showToast('หมดเวลาทำแบบทดสอบ ระบบกำลังส่งคำตอบอัตโนมัติ...');
        finalizeAndSubmit(true);
      } else {
        state.remainingSec -= 1;
      }
    };
    tick();
    state.timerId = setInterval(tick, 1000);
  }

  /**
   * ตรวจคำตอบและส่งคะแนน
   */
  async function finalizeAndSubmit(autoSubmitted = false) {
    if (state.isSubmitting || !state.activeWeek) return;
    state.isSubmitting = true;
    stopTimer();

    el.confirmModal.classList.add('hidden');
    el.btnSubmitQuiz.disabled = true;
    el.btnSubmitQuiz.textContent = 'กำลังบันทึกคะแนน...';

    const week = state.activeWeek;
    const durationSec = Math.max(1, Math.round((Date.now() - state.startedAtMs) / 1000));
    let score = 0;

    const gradedItems = state.activeQuestions.map((q) => {
      const rawVal = state.answers[q.id];
      if (q.type === 'mcq') {
        const chosenIdx = rawVal !== undefined ? Number(rawVal) : -1;
        const isCorrect = chosenIdx === q.correctIndex;
        if (isCorrect) score++;
        return {
          id: q.id,
          type: 'mcq',
          prompt: q.prompt,
          userAnswerDisplay: chosenIdx >= 0 ? q.choices[chosenIdx] : '(ไม่ได้ตอบ)',
          correctAnswerDisplay: q.choices[q.correctIndex],
          isCorrect,
          explanation: q.explanation,
        };
      } else {
        const cleaned = String(rawVal == null ? '' : rawVal).replace(/,/g, '').trim();
        const parsed = cleaned === '' ? NaN : Number(cleaned);
        const isCorrect = window.QuizRNG.isNumericClose(parsed, q.answer, q.tolerancePct);
        if (isCorrect) score++;
        return {
          id: q.id,
          type: 'numeric',
          prompt: q.prompt,
          userAnswerDisplay: cleaned === '' ? '(ไม่ได้ตอบ)' : `${cleaned} ${q.unit}`.trim(),
          correctAnswerDisplay: `${q.answer} ${q.unit}`.trim(),
          isCorrect,
          explanation: q.explanation,
        };
      }
    });

    const maxScore = state.activeQuestions.length;
    const percent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const submittedAt = new Date().toISOString();
    const receiptCode = window.QuizRNG.shortCode(
      `${state.student.studentId}:${week.id}:${score}:${submittedAt}`
    );

    const payload = {
      courseCode: window.QUIZ_CONFIG.courseCode,
      weekId: week.id,
      weekNumber: week.weekNumber,
      weekTitle: week.title,
      studentId: state.student.studentId,
      studentName: state.student.studentName,
      faculty: state.student.faculty || '',
      program: state.student.program || '',
      section: state.student.section || state.student.programShort || '',
      score,
      maxScore,
      percent,
      durationSec,
      autoSubmitted,
      submittedAt,
      receiptCode,
      gradedItems,
    };

    const savedRecord = await window.QuizAPI.submitAttempt(payload);

    el.btnSubmitQuiz.disabled = false;
    el.btnSubmitQuiz.textContent = 'ส่งคำตอบทั้งหมด';
    state.isSubmitting = false;

    renderWeeksGrid();
    renderResultScreen(savedRecord, week);
  }

  function renderResultScreen(record, week) {
    const showSolutions = week ? week.showSolutionsAfterSubmit : true;

    el.resultWeekLabel.textContent = `สัปดาห์ที่ ${record.weekNumber} • ${record.weekTitle}`;
    el.resultScoreBig.textContent = `${record.score}/${record.maxScore}`;
    el.resultScorePct.textContent = `${record.percent}%`;

    if (record.percent >= 80) {
      el.resultHeadline.textContent = 'ยอดเยี่ยม! ความเข้าใจแน่นมาก';
    } else if (record.percent >= 50) {
      el.resultHeadline.textContent = 'ผ่านเกณฑ์ ลองทบทวนข้อที่พลาดเพิ่มเติม';
    } else {
      el.resultHeadline.textContent = 'บันทึกคะแนนแล้ว แนะนำให้ทบทวนเนื้อหาสัปดาห์นี้อีกครั้ง';
    }

    el.resultSubtext.textContent = record.syncMessage || 'บันทึกผลเรียบร้อยแล้ว';
    el.resultSyncBadge.textContent =
      record.syncStatus === 'synced'
        ? 'ส่งเข้าฐานข้อมูลแล้ว'
        : record.syncStatus === 'duplicate'
          ? 'ส่งซ้ำ (ยึดคะแนนครั้งแรก)'
          : 'บันทึกในโหมดทดสอบ';
    el.resultSyncBadge.classList.toggle('local', record.syncStatus !== 'synced');

    el.receiptStudentId.textContent = record.studentId;
    el.receiptStudentName.textContent = record.studentName;
    el.receiptDuration.textContent = formatMMSS(record.durationSec);
    el.receiptCode.textContent = `#${record.receiptCode}`;

    if (!showSolutions) {
      el.reviewLockedBanner.classList.remove('hidden');
      el.reviewList.innerHTML = '';
    } else {
      el.reviewLockedBanner.classList.add('hidden');
      el.reviewList.innerHTML = (record.gradedItems || [])
        .map(
          (item, i) => `
            <article class="review-card ${item.isCorrect ? 'correct' : 'incorrect'}">
              <div class="q-header">
                <span class="q-number">ข้อที่ ${i + 1}</span>
                <span class="review-badge ${item.isCorrect ? 'correct' : 'incorrect'}">
                  ${item.isCorrect ? 'ถูกต้อง' : 'ยังไม่ถูกต้อง'}
                </span>
              </div>
              <p class="q-prompt">${escapeHtml(item.prompt)}</p>
              <div class="review-answers">
                <div class="ans-box">
                  <strong>คำตอบของนักศึกษา</strong>
                  <span>${escapeHtml(item.userAnswerDisplay)}</span>
                </div>
                <div class="ans-box">
                  <strong>คำตอบที่ถูกต้อง</strong>
                  <span>${escapeHtml(item.correctAnswerDisplay)}</span>
                </div>
              </div>
              ${item.explanation ? `<div class="review-explanation"><strong>คำอธิบาย:</strong> ${escapeHtml(item.explanation)}</div>` : ''}
            </article>
          `
        )
        .join('');
    }

    showScreen('result');
  }

  // ===================== INSTRUCTOR PANEL =====================
  function renderInstructorPanel() {
    const weeks = getEffectiveWeeks();
    el.instructorWeeksList.innerHTML = weeks
      .map(
        (w) => `
          <div class="inst-week-row">
            <div>
              <strong>สัปดาห์ที่ ${w.weekNumber}: ${escapeHtml(w.title)}</strong>
              <div class="mono-subtle">${w.chapter} • ${w.questions.length} ข้อ • ${w.timeLimitMinutes} นาที</div>
            </div>
            <div class="inst-week-toggles">
              <select class="inst-status-select" data-inst-status="${w.id}" aria-label="สถานะสัปดาห์ที่ ${w.weekNumber}">
                <option value="hidden" ${w.status === 'hidden' ? 'selected' : ''}>ยังไม่เปิด (ซ่อน)</option>
                <option value="open" ${w.status === 'open' ? 'selected' : ''}>เปิดให้ทำ</option>
                <option value="closed" ${w.status === 'closed' ? 'selected' : ''}>ปิด</option>
              </select>
              <label class="toggle-label">
                <input type="checkbox" data-inst-sol="${w.id}" ${w.showSolutionsAfterSubmit ? 'checked' : ''} />
                แสดงเฉลย
              </label>
            </div>
          </div>
        `
      )
      .join('');

    const records =
      state.cloudSummary && state.cloudSummary.submissions
        ? state.cloudSummary.submissions
        : window.QuizAPI.loadAllSubmissions();
    el.localRecordCount.textContent = String(records.length);
    if (records.length === 0) {
      el.recordsTableBody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#64748b;">ยังไม่มีข้อมูลการส่งในเครื่องนี้</td></tr>`;
    } else {
      el.recordsTableBody.innerHTML = records
        .map(
          (r) => `
            <tr>
              <td>${escapeHtml(formatThaiDateTime(r.submittedAt))}</td>
              <td>สัปดาห์ ${r.weekNumber}</td>
              <td class="mono">${escapeHtml(r.studentId)}</td>
              <td>${escapeHtml(r.studentName)}</td>
              <td class="mono"><strong>${r.score}/${r.maxScore}</strong> (${r.percent}%)</td>
              <td>${escapeHtml(r.syncStatus)}</td>
            </tr>
          `
        )
        .join('');
    }

    const currentUrl = window.QuizAPI.getAppsScriptUrl();
    el.sheetsStatusText.textContent = currentUrl
      ? `เชื่อมต่อแล้ว (${currentUrl.slice(0, 48)}...)`
      : 'ยังไม่ได้เชื่อมต่อ (กำลังใช้โหมดทดสอบ Local Demo)';
    el.inputOverrideScriptUrl.value = currentUrl;

    renderInstructorRosterTab();
  }

  function renderInstructorRosterTab() {
    const roster =
      state.cloudSummary && state.cloudSummary.roster && state.cloudSummary.roster.length > 0
        ? state.cloudSummary.roster
        : window.STUDENT_ROSTER
          ? window.STUDENT_ROSTER.list
          : [];
    el.rosterTotalCount.textContent = String(roster.length);

    if (el.selectRosterWeek.options.length === 0) {
      window.QUIZ_BANK.forEach((w) => {
        const opt = document.createElement('option');
        opt.value = w.id;
        opt.textContent = `สัปดาห์ที่ ${w.weekNumber}: ${w.title}`;
        el.selectRosterWeek.appendChild(opt);
      });
    }

    const progCounts = {};
    roster.forEach((s) => {
      const key = s.programShort || s.faculty || 'อื่นๆ';
      progCounts[key] = (progCounts[key] || 0) + 1;
    });
    const prevProg = el.selectRosterProgram.value || 'all';
    el.selectRosterProgram.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = `ทุกสาขาวิชา (${roster.length} คน)`;
    el.selectRosterProgram.appendChild(allOpt);
    Object.entries(progCounts).forEach(([prog, cnt]) => {
      const opt = document.createElement('option');
      opt.value = prog;
      opt.textContent = `${prog} (${cnt} คน)`;
      el.selectRosterProgram.appendChild(opt);
    });
    el.selectRosterProgram.value = progCounts[prevProg] ? prevProg : 'all';

    const selectedWeekId = el.selectRosterWeek.value || 'w01';
    const selectedProg = el.selectRosterProgram.value || 'all';
    const selectedStatus = el.selectRosterStatus.value || 'all';

    const allSubs =
      state.cloudSummary && state.cloudSummary.submissions
        ? state.cloudSummary.submissions
        : window.QuizAPI.loadAllSubmissions();
    const subByStudent = new Map();
    allSubs
      .filter((s) => s.weekId === selectedWeekId)
      .forEach((s) => subByStudent.set(s.studentId, s));

    const filtered = roster.filter((st) => {
      if (selectedProg !== 'all' && st.programShort !== selectedProg) return false;
      const hasSub = subByStudent.has(st.studentId);
      if (selectedStatus === 'submitted' && !hasSub) return false;
      if (selectedStatus === 'pending' && hasSub) return false;
      return true;
    });

    const submittedInScope = roster.filter(
      (st) => (selectedProg === 'all' || st.programShort === selectedProg) && subByStudent.has(st.studentId)
    ).length;
    const totalInScope = roster.filter(
      (st) => selectedProg === 'all' || st.programShort === selectedProg
    ).length;

    const sourceLabel = state.cloudSummary
      ? 'ฐานข้อมูล (สด)'
      : window.STUDENT_ROSTER
        ? window.STUDENT_ROSTER.semesterLabel
        : '-';

    el.rosterSummaryBar.innerHTML = `
      <span class="summary-pill">แหล่งข้อมูล: <strong>${escapeHtml(sourceLabel)}</strong></span>
      <span class="summary-pill">ส่งแล้ว: <strong>${submittedInScope} / ${totalInScope} คน</strong></span>
      <span class="summary-pill">ยังไม่ส่ง: <strong>${totalInScope - submittedInScope} คน</strong></span>
    `;

    if (filtered.length === 0) {
      el.rosterTableBody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;">ไม่พบรายชื่อตามเงื่อนไขที่เลือก</td></tr>`;
    } else {
      el.rosterTableBody.innerHTML = filtered
        .map((st) => {
          const sub = subByStudent.get(st.studentId);
          const statusHtml = sub
            ? `<span class="status-badge status-done">${sub.score}/${sub.maxScore} (${sub.percent}%)</span>`
            : `<span class="status-badge status-locked">ยังไม่ส่ง</span>`;
          return `
            <tr>
              <td class="mono">${st.order}</td>
              <td class="mono">${escapeHtml(st.studentId)}</td>
              <td>${escapeHtml(st.studentName)}</td>
              <td>${escapeHtml(st.faculty)} • ${escapeHtml(st.programShort)}</td>
              <td>${statusHtml}</td>
            </tr>
          `;
        })
        .join('');
    }
  }

  // ===================== EVENT LISTENERS =====================
  function bindEvents() {
    el.brandHome.addEventListener('click', () => {
      if (!el.screenQuiz.classList.contains('hidden')) {
        if (!confirm('กำลังทำแบบทดสอบอยู่ ต้องการออกกลับหน้าหลักหรือไม่? (คำตอบที่ยังไม่ได้ส่งจะไม่ถูกบันทึก)')) {
          return;
        }
        stopTimer();
      }
      renderWeeksGrid();
      showScreen('home');
    });

    el.inputStudentId.addEventListener('input', () => {
      updateRosterLookupPreview(el.inputStudentId.value);
    });

    el.studentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const studentId = el.inputStudentId.value.trim();

      if (!window.QUIZ_CONFIG.studentIdRegex.test(studentId)) {
        el.studentFormError.textContent = window.QUIZ_CONFIG.studentIdErrorText;
        el.studentFormError.classList.remove('hidden');
        el.inputStudentId.focus();
        return;
      }

      if (window.QuizAPI.isCloudEnabled()) {
        const cached = state.cloudLookupCache[studentId];
        let res = cached || null;
        if (!res) {
          const btn = document.getElementById('btnSaveStudent');
          btn.disabled = true;
          btn.textContent = 'กำลังตรวจสอบรายชื่อกับฐานข้อมูล...';
          res = await window.QuizAPI.lookupStudentCloud(studentId);
          btn.disabled = false;
          btn.textContent = 'ยืนยันตัวตน';
          if (res) state.cloudLookupCache[studentId] = res;
        }

        if (!res) {
          el.studentFormError.textContent = 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง';
          el.studentFormError.classList.remove('hidden');
          return;
        }
        if (res.hasRoster && !res.found) {
          el.studentFormError.textContent = `ไม่พบรหัสนักศึกษา ${studentId} ในรายชื่อลงทะเบียน SCPY159 กรุณาตรวจสอบตัวเลขอีกครั้ง`;
          el.studentFormError.classList.remove('hidden');
          el.inputStudentId.focus();
          return;
        }
        el.studentFormError.classList.add('hidden');
        state.cloudSubmittedByWeek = res.submitted || {};
        if (res.student) {
          state.student = {
            ...res.student,
            section: res.student.programShort,
          };
        } else {
          el.manualStudentFields.classList.remove('hidden');
          const manualName = el.inputStudentName.value.trim();
          if (manualName.length < 2) {
            el.studentFormError.textContent = 'กรุณากรอกชื่อ-นามสกุลเพิ่มเติม';
            el.studentFormError.classList.remove('hidden');
            el.inputStudentName.focus();
            return;
          }
          state.student = {
            studentId,
            studentName: manualName,
            section: el.inputSection.value.trim(),
            faculty: '',
            program: '',
            programShort: '',
          };
        }
      } else if (isRosterModeActive()) {
        const match = window.STUDENT_ROSTER.findById(studentId);
        if (!match) {
          el.studentFormError.textContent = `ไม่พบรหัสนักศึกษา ${studentId} ในรายชื่อลงทะเบียน SCPY159 กรุณาตรวจสอบตัวเลขอีกครั้ง`;
          el.studentFormError.classList.remove('hidden');
          el.inputStudentId.focus();
          return;
        }
        el.studentFormError.classList.add('hidden');
        state.student = {
          studentId: match.studentId,
          studentName: match.studentName,
          faculty: match.faculty,
          program: match.program,
          programShort: match.programShort,
          year: match.year,
          section: match.programShort,
        };
      } else {
        const studentName = el.inputStudentName.value.trim();
        const section = el.inputSection.value.trim();
        if (studentName.length < 2) {
          el.studentFormError.textContent = 'กรุณากรอกชื่อ-นามสกุลให้ครบถ้วน';
          el.studentFormError.classList.remove('hidden');
          el.inputStudentName.focus();
          return;
        }
        el.studentFormError.classList.add('hidden');
        state.student = { studentId, studentName, section, faculty: '', program: '', programShort: '' };
      }

      window.QuizAPI.saveStudent(state.student);
      updateStudentUI();
      renderWeeksGrid();
      showToast(`ยืนยันตัวตน ${state.student.studentName} เรียบร้อยแล้ว`);
    });

    function handleSwitchUser() {
      if (!el.screenQuiz.classList.contains('hidden')) {
        showToast('ไม่สามารถเปลี่ยนผู้ใช้งานระหว่างทำแบบทดสอบได้');
        return;
      }
      state.student = null;
      state.cloudSubmittedByWeek = {};
      localStorage.removeItem('scpy159_student_v1');
      el.inputStudentId.value = '';
      if (el.inputStudentName) el.inputStudentName.value = '';
      if (el.inputSection) el.inputSection.value = '';
      el.rosterPreview.classList.add('hidden');
      el.studentFormError.classList.add('hidden');
      updateStudentUI();
      renderWeeksGrid();
      showScreen('home');
      setTimeout(() => el.inputStudentId.focus(), 50);
    }

    el.btnSwitchStudent.addEventListener('click', handleSwitchUser);
    el.btnChangeUser.addEventListener('click', handleSwitchUser);

    el.weeksGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const weekId = btn.dataset.week;
      const action = btn.dataset.action;

      if (action === 'start-quiz') {
        startQuiz(weekId);
      } else if (action === 'view-result') {
        const week = getEffectiveWeeks().find((w) => w.id === weekId);
        const rec = state.student
          ? window.QuizAPI.findLocalSubmission(state.student.studentId, weekId)
          : null;
        if (rec) renderResultScreen(rec, week);
      }
    });

    // Quiz answer listeners
    el.questionsContainer.addEventListener('change', (e) => {
      const radio = e.target.closest('input[type="radio"]');
      if (radio) {
        const label = radio.closest('.choice-label');
        const qid = label.dataset.qid;
        const cidx = Number(label.dataset.cidx);
        state.answers[qid] = cidx;

        const siblings = label.parentElement.querySelectorAll('.choice-label');
        siblings.forEach((s) => s.classList.toggle('selected', s === label));
        updateProgressUI();
      }
    });

    el.questionsContainer.addEventListener('input', (e) => {
      const numInput = e.target.closest('input[data-numeric-qid]');
      if (numInput) {
        const qid = numInput.dataset.numericQid;
        state.answers[qid] = numInput.value;
        updateProgressUI();
      }
    });

    el.questionNav.addEventListener('click', (e) => {
      const pill = e.target.closest('button[data-jump]');
      if (!pill) return;
      const target = document.getElementById(`card_${pill.dataset.jump}`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    el.btnExitQuiz.addEventListener('click', () => {
      if (confirm('ต้องการยกเลิกและกลับหน้าหลักหรือไม่? คำตอบที่ยังไม่ได้ส่งจะไม่ถูกบันทึก')) {
        stopTimer();
        renderWeeksGrid();
        showScreen('home');
      }
    });

    el.quizForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const total = state.activeQuestions.length;
      const answered = state.activeQuestions.filter((q) => {
        const v = state.answers[q.id];
        return v !== undefined && v !== null && String(v).trim() !== '';
      }).length;

      const unanswered = total - answered;
      el.confirmModalBody.textContent =
        unanswered > 0
          ? `นักศึกษายังไม่ได้ตอบอีก ${unanswered} ข้อ จากทั้งหมด ${total} ข้อ — เมื่อกดส่งแล้วจะไม่สามารถกลับมาแก้ไขหรือทำสัปดาห์นี้ซ้ำได้`
          : `นักศึกษาตอบครบทั้ง ${total} ข้อแล้ว เมื่อกดส่งแล้วจะไม่สามารถกลับมาแก้ไขหรือทำสัปดาห์นี้ซ้ำได้`;

      el.confirmModal.classList.remove('hidden');
    });

    el.btnCancelConfirm.addEventListener('click', () => {
      el.confirmModal.classList.add('hidden');
    });

    el.btnConfirmSubmit.addEventListener('click', () => {
      finalizeAndSubmit(false);
    });

    el.btnBackToWeeks.addEventListener('click', () => {
      renderWeeksGrid();
      showScreen('home');
    });

    // Instructor modal
    el.btnOpenInstructor.addEventListener('click', () => {
      el.pinError.classList.add('hidden');
      el.inputInstructorPin.value = '';
      el.instructorModal.classList.remove('hidden');
      if (state.instructorUnlocked) {
        el.instructorPinGate.classList.add('hidden');
        el.instructorPanelBody.classList.remove('hidden');
        renderInstructorPanel();
      } else {
        el.instructorPinGate.classList.remove('hidden');
        el.instructorPanelBody.classList.add('hidden');
        setTimeout(() => el.inputInstructorPin.focus(), 50);
      }
    });

    el.btnCloseInstructor.addEventListener('click', () => {
      el.instructorModal.classList.add('hidden');
    });

    el.instructorPinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const enteredPin = el.inputInstructorPin.value.trim();
      if (enteredPin === window.QUIZ_CONFIG.instructorPin) {
        state.instructorUnlocked = true;
        state.instructorPinEntered = enteredPin;
        el.pinError.classList.add('hidden');
        el.instructorPinGate.classList.add('hidden');
        el.instructorPanelBody.classList.remove('hidden');
        renderInstructorPanel();
        if (window.QuizAPI.isCloudEnabled()) {
          showToast('กำลังซิงก์รายชื่อและคะแนนล่าสุดจากฐานข้อมูล...');
          const summary = await window.QuizAPI.fetchCloudSummary(enteredPin);
          if (summary) {
            state.cloudSummary = summary;
            if (summary.settings) state.cloudSettings = summary.settings;
            renderInstructorPanel();
            renderWeeksGrid();
            showToast('ซิงก์ข้อมูลจากฐานข้อมูลเรียบร้อยแล้ว');
          }
        }
      } else {
        el.pinError.classList.remove('hidden');
      }
    });

    el.instructorModal.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        el.instructorModal.querySelectorAll('.tab-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        document.getElementById('tabWeeks').classList.toggle('hidden', tab !== 'weeks');
        document.getElementById('tabRoster').classList.toggle('hidden', tab !== 'roster');
        document.getElementById('tabRecords').classList.toggle('hidden', tab !== 'records');
        document.getElementById('tabSheets').classList.toggle('hidden', tab !== 'sheets');
        if (tab === 'roster') renderInstructorRosterTab();
      });
    });

    el.selectRosterWeek.addEventListener('change', renderInstructorRosterTab);
    el.selectRosterProgram.addEventListener('change', renderInstructorRosterTab);
    el.selectRosterStatus.addEventListener('change', renderInstructorRosterTab);

    el.btnExportGradebookCsv.addEventListener('click', () => {
      const weekId = el.selectRosterWeek.value || 'w01';
      const week = window.QUIZ_BANK.find((w) => w.id === weekId) || window.QUIZ_BANK[0];
      const rosterOverride =
        state.cloudSummary && state.cloudSummary.roster && state.cloudSummary.roster.length > 0
          ? state.cloudSummary.roster
          : null;
      const subsOverride =
        state.cloudSummary && state.cloudSummary.submissions
          ? state.cloudSummary.submissions
          : null;
      window.QuizAPI.exportClassGradebookCsv(week, rosterOverride, subsOverride);
      showToast(`กำลังดาวน์โหลดใบคะแนนทั้งคลาส สัปดาห์ที่ ${week.weekNumber}...`);
    });

    el.instructorWeeksList.addEventListener('change', async (e) => {
      const statusSel = e.target.closest('select[data-inst-status]');
      if (statusSel) {
        const weekId = statusSel.dataset.instStatus;
        const status = statusSel.value;
        const patch = { status, isOpen: status === 'open' };
        if (window.QuizAPI.isCloudEnabled()) {
          state.cloudSettings = state.cloudSettings || {};
          state.cloudSettings[weekId] = { ...(state.cloudSettings[weekId] || {}), ...patch };
          renderWeeksGrid();
          const res = await window.QuizAPI.updateCloudWeekSetting(
            state.instructorPinEntered || window.QUIZ_CONFIG.instructorPin,
            weekId,
            patch
          );
          showToast(res.ok ? 'อัปเดตสถานะลงฐานข้อมูลแล้ว (มีผลกับทั้งคลาส)' : 'อัปเดตลงฐานข้อมูลไม่สำเร็จ');
        } else {
          window.QuizAPI.saveWeekOverride(weekId, patch);
          renderWeeksGrid();
          showToast('อัปเดตสถานะสัปดาห์แล้ว (โหมดทดสอบ)');
        }
        return;
      }
      const solCb = e.target.closest('input[data-inst-sol]');
      if (solCb) {
        const weekId = solCb.dataset.instSol;
        const patch = { showSolutionsAfterSubmit: solCb.checked };
        if (window.QuizAPI.isCloudEnabled()) {
          state.cloudSettings = state.cloudSettings || {};
          state.cloudSettings[weekId] = { ...(state.cloudSettings[weekId] || {}), ...patch };
          const res = await window.QuizAPI.updateCloudWeekSetting(
            state.instructorPinEntered || window.QUIZ_CONFIG.instructorPin,
            weekId,
            patch
          );
          showToast(res.ok ? 'อัปเดตการแสดงเฉลยลงฐานข้อมูลแล้ว' : 'อัปเดตลงฐานข้อมูลไม่สำเร็จ');
        } else {
          window.QuizAPI.saveWeekOverride(weekId, patch);
          showToast('อัปเดตการแสดงเฉลยแล้ว (โหมดทดสอบ)');
        }
      }
    });

    el.btnExportCsv.addEventListener('click', () => {
      window.QuizAPI.exportCsv();
      showToast('กำลังดาวน์โหลดไฟล์ CSV...');
    });

    el.btnClearLocalAttempts.addEventListener('click', () => {
      if (confirm('ต้องการล้างประวัติการส่งทดสอบทั้งหมดในเบราว์เซอร์นี้หรือไม่? (ไม่กระทบข้อมูลในฐานข้อมูล)')) {
        window.QuizAPI.clearLocalSubmissions();
        renderInstructorPanel();
        renderWeeksGrid();
        showToast('ล้างประวัติการทดสอบในเครื่องแล้ว');
      }
    });

    el.btnSaveScriptUrl.addEventListener('click', () => {
      window.QuizAPI.setScriptUrlOverride(el.inputOverrideScriptUrl.value);
      updateConnectionBadge();
      renderInstructorPanel();
      showToast('บันทึก Apps Script URL สำหรับทดสอบเรียบร้อย');
    });
  }

  function applyRandomHeroQuote() {
    const quotes = window.INSPIRING_QUOTES;
    if (!el.heroQuote || !Array.isArray(quotes) || quotes.length === 0) return;

    // ใช้ระบบ Shuffle Deck ใน localStorage เพื่อให้เห็นครบทุก 60 คำคมก่อนจะวนซ้ำ
    const DECK_KEY = 'scpy159_quote_deck_v1';
    const LAST_KEY = 'scpy159_quote_last_v1';
    let deck = [];
    let lastIdx = -1;
    try {
      const savedDeck = JSON.parse(localStorage.getItem(DECK_KEY) || '[]');
      if (Array.isArray(savedDeck)) {
        deck = savedDeck.filter((i) => Number.isInteger(i) && i >= 0 && i < quotes.length);
      }
      lastIdx = Number(localStorage.getItem(LAST_KEY));
    } catch {}

    if (deck.length === 0) {
      deck = Array.from({ length: quotes.length }, (_, i) => i);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      // ป้องกันไม่ให้คำคมแรกของรอบใหม่ซ้ำกับคำคมสุดท้ายของรอบเก่า
      if (deck.length > 1 && deck[deck.length - 1] === lastIdx) {
        [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1], deck[0]];
      }
    }

    const idx = deck.pop();
    try {
      localStorage.setItem(DECK_KEY, JSON.stringify(deck));
      localStorage.setItem(LAST_KEY, String(idx));
    } catch {}

    const item = quotes[idx];
    el.heroQuote.textContent = typeof item === 'string' ? item : item.text;
    if (el.heroQuoteAuthor) {
      el.heroQuoteAuthor.textContent = item && item.author ? `— ${item.author}` : '';
    }
  }

  // ===================== INIT =====================
  async function init() {
    applyRandomHeroQuote();
    el.headerCourseCode.textContent = window.QUIZ_CONFIG.courseCode;
    el.headerCourseName.textContent = window.QUIZ_CONFIG.courseName;
    state.student = window.QuizAPI.loadStudent();

    if (
      state.student &&
      !window.QuizAPI.isCloudEnabled() &&
      isRosterModeActive() &&
      window.STUDENT_ROSTER &&
      !window.STUDENT_ROSTER.findById(state.student.studentId)
    ) {
      state.student = null;
    }

    updateConnectionBadge();
    updateStudentUI();
    renderWeeksGrid();
    bindEvents();

    if (window.QuizAPI.isCloudEnabled()) {
      const cloudSettings = await window.QuizAPI.fetchCloudSettings();
      if (cloudSettings) {
        state.cloudSettings = cloudSettings;
        renderWeeksGrid();
      }
      if (state.student) {
        const lookup = await window.QuizAPI.lookupStudentCloud(state.student.studentId);
        if (lookup && lookup.submitted) {
          state.cloudSubmittedByWeek = lookup.submitted;
          renderWeeksGrid();
        }
      }
    }
  }

  init();
})();
