/**
 * ตัวควบคุมหลักของแอป SCPY159 Weekly Quiz
 */
(function () {
  const state = {
    student: null,
    googleAuth: null, // { email, name, idToken } เมื่อเข้าสู่ระบบด้วย Google แล้วแต่ยังไม่ได้ผูกรหัส 7 หลัก
    googleGsiInitialized: false,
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
    cloudSettingsLoaded: false,
    cloudQuestionOverrides: {},
    cloudSubmittedByWeek: {},
    cloudMakeups: {}, // { [weekId]: expiresAtIso | null }
    makeupTickerId: null,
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
    googleSignInCard: document.getElementById('googleSignInCard'),
    inAppBrowserBanner: document.getElementById('inAppBrowserBanner'),
    btnOpenExternalBrowser: document.getElementById('btnOpenExternalBrowser'),
    googleSignInBtnWrap: document.getElementById('googleSignInBtnWrap'),
    googleAuthStatus: document.getElementById('googleAuthStatus'),
    googleAuthError: document.getElementById('googleAuthError'),
    googleLinkedEmailBanner: document.getElementById('googleLinkedEmailBanner'),
    googlePendingEmail: document.getElementById('googlePendingEmail'),
    btnCancelGoogleLink: document.getElementById('btnCancelGoogleLink'),
    verifiedStudentCard: document.getElementById('verifiedStudentCard'),
    verifiedStudentId: document.getElementById('verifiedStudentId'),
    verifiedStudentName: document.getElementById('verifiedStudentName'),
    verifiedStudentMeta: document.getElementById('verifiedStudentMeta'),
    verifiedStudentEmail: document.getElementById('verifiedStudentEmail'),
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
    btnReloadHome: document.getElementById('btnReloadHome'),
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
   * หากอาจารย์ลบผลส่งของนักศึกษาในฐานข้อมูลแล้ว ให้ล้างสำเนาในเครื่องออกด้วยเพื่อให้นักศึกษาทำใหม่ได้ทันที
   */
  function reconcileLocalSubmissionsWithCloud(studentId, cloudSubmittedMap) {
    if (!window.QuizAPI.isCloudEnabled() || !studentId || !cloudSubmittedMap) return;
    const allLocal = window.QuizAPI.loadAllSubmissions();
    allLocal
      .filter((item) => item.studentId === studentId && item.syncStatus === 'synced')
      .forEach((item) => {
        if (!cloudSubmittedMap[item.weekId]) {
          window.QuizAPI.removeLocalSubmission(studentId, item.weekId);
        }
      });
  }

  function normalizeMakeupsMap(rawMakeups) {
    const map = {};
    if (Array.isArray(rawMakeups)) {
      rawMakeups.forEach((m) => {
        if (typeof m === 'string') {
          map[m] = null;
        } else if (m && m.weekId) {
          map[m.weekId] = m.expiresAt || null;
        }
      });
    }
    return map;
  }

  function getActiveMakeupInfo(weekId) {
    if (!state.student || !state.cloudMakeups || !(weekId in state.cloudMakeups)) {
      return { active: false, remainingSec: 0 };
    }
    const expIso = state.cloudMakeups[weekId];
    if (!expIso) return { active: true, remainingSec: null };
    const remSec = Math.floor((new Date(expIso).getTime() - Date.now()) / 1000);
    if (remSec <= 0) return { active: false, remainingSec: 0 };
    return { active: true, remainingSec: remSec };
  }

  function syncMakeupTicker() {
    if (state.makeupTickerId) {
      clearInterval(state.makeupTickerId);
      state.makeupTickerId = null;
    }
    const hasTimed = Object.values(state.cloudMakeups || {}).some(Boolean);
    if (!hasTimed) return;

    state.makeupTickerId = setInterval(() => {
      let anyExpired = false;
      document.querySelectorAll('[data-makeup-countdown]').forEach((elNode) => {
        const wid = elNode.dataset.makeupCountdown;
        const info = getActiveMakeupInfo(wid);
        if (!info.active) {
          anyExpired = true;
        } else if (info.remainingSec !== null) {
          elNode.textContent = `สิทธิ์ทำย้อนหลัง (${formatMMSS(info.remainingSec)})`;
        }
      });
      if (anyExpired) {
        renderWeeksGrid();
      }
    }, 1000);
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
      const timeLimit =
        typeof ov.timeLimitMinutes === 'number' && ov.timeLimitMinutes > 0
          ? ov.timeLimitMinutes
          : w.timeLimitMinutes;
      return {
        ...w,
        status,
        isOpen: status === 'open',
        isClosed: status === 'closed',
        timeLimitMinutes: timeLimit,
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

  function checkInAppBrowserWarning() {
    if (!el.inAppBrowserBanner) return;
    const ua = navigator.userAgent || '';
    const isInApp = /Line\/|FBAN|FBAV|Instagram|Messenger/i.test(ua);
    if (!isInApp) {
      el.inAppBrowserBanner.classList.add('hidden');
      return;
    }
    el.inAppBrowserBanner.classList.remove('hidden');
    if (el.btnOpenExternalBrowser) {
      try {
        const u = new URL(window.location.href);
        u.searchParams.set('openExternalBrowser', '1');
        el.btnOpenExternalBrowser.href = u.toString();
      } catch {
        el.btnOpenExternalBrowser.href = 'https://wsmusc.github.io/scpy159/quiz/?openExternalBrowser=1';
      }
    }
  }

  function isGoogleAuthRequired() {
    return Boolean(
      window.QuizAPI.isCloudEnabled() &&
        window.QUIZ_CONFIG.requireGoogleSignIn &&
        window.QUIZ_CONFIG.googleClientId
    );
  }

  function initGoogleSignInButton() {
    if (!isGoogleAuthRequired() || !el.googleSignInBtnWrap) return;
    if (window.google && window.google.accounts && window.google.accounts.id) {
      if (!state.googleGsiInitialized) {
        window.google.accounts.id.initialize({
          client_id: window.QUIZ_CONFIG.googleClientId,
          callback: handleGoogleCredentialResponse,
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        state.googleGsiInitialized = true;
      }
      el.googleSignInBtnWrap.innerHTML = '';
      window.google.accounts.id.renderButton(el.googleSignInBtnWrap, {
        theme: 'outline',
        size: 'large',
        shape: 'rectangular',
        text: 'signin_with',
        locale: 'th',
        width: 280,
      });
    } else {
      setTimeout(initGoogleSignInButton, 250);
    }
  }

  async function handleGoogleCredentialResponse(response) {
    if (!response || !response.credential) return;
    if (el.googleAuthError) el.googleAuthError.classList.add('hidden');
    if (el.googleAuthStatus) {
      el.googleAuthStatus.textContent = 'กำลังตรวจสอบบัญชี Google กับฐานข้อมูล...';
      el.googleAuthStatus.classList.remove('hidden');
    }

    const res = await window.QuizAPI.googleSignInCloud(response.credential);
    if (el.googleAuthStatus) el.googleAuthStatus.classList.add('hidden');

    if (!res || res.status !== 'ok') {
      if (el.googleAuthError) {
        el.googleAuthError.textContent = (res && res.message) || 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ';
        el.googleAuthError.classList.remove('hidden');
      }
      return;
    }

    if (res.linked && res.student) {
      state.googleAuth = null;
      state.cloudSubmittedByWeek = res.submitted || {};
      reconcileLocalSubmissionsWithCloud(res.student.studentId, state.cloudSubmittedByWeek);
      state.cloudMakeups = normalizeMakeupsMap(res.makeups);
      state.student = {
        ...res.student,
        googleEmail: res.email,
        section: res.student.programShort || res.student.section || '',
      };
      window.QuizAPI.saveStudent(state.student);
      updateStudentUI();
      renderWeeksGrid();
      showToast(`เข้าสู่ระบบในนาม ${state.student.studentName} เรียบร้อยแล้ว`);
      return;
    }

    // เข้าสู่ระบบ Google สำเร็จครั้งแรก แต่ยังไม่ได้ผูกรหัสนักศึกษา 7 หลัก
    state.googleAuth = {
      email: res.email,
      name: res.googleName || '',
      idToken: response.credential,
    };
    updateStudentUI();
    setTimeout(() => el.inputStudentId.focus(), 50);
  }

  function updateStudentUI() {
    if (state.student) {
      el.inputStudentId.value = state.student.studentId;
      if (el.inputStudentName) el.inputStudentName.value = state.student.studentName;
      if (el.inputSection) el.inputSection.value = state.student.section || '';

      // ซ่อนฟอร์มยืนยันตัวตน และแสดงการ์ดข้อมูลผู้ใช้พร้อมปุ่มเปลี่ยนผู้ใช้งาน
      if (el.googleSignInCard) el.googleSignInCard.classList.add('hidden');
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
      if (el.verifiedStudentEmail) {
        if (state.student.googleEmail) {
          el.verifiedStudentEmail.textContent = `✓ ${state.student.googleEmail}`;
          el.verifiedStudentEmail.classList.remove('hidden');
        } else {
          el.verifiedStudentEmail.classList.add('hidden');
        }
      }

      const tagPart = state.student.faculty
        ? ` (${state.student.faculty})`
        : state.student.section
          ? ` (${state.student.section})`
          : '';
      el.studentChipText.textContent = `${state.student.studentId} • ${state.student.studentName}${tagPart}`;
      el.studentChip.classList.remove('hidden');
      const progPart = state.student.programShort ? ` — ${state.student.programShort}` : '';
      el.weekSummaryText.textContent = `พร้อมทำแบบทดสอบในนาม ${state.student.studentName} (${state.student.studentId}${progPart})`;
    } else if (isGoogleAuthRequired() && !state.googleAuth) {
      if (el.googleSignInCard) el.googleSignInCard.classList.remove('hidden');
      el.studentForm.classList.add('hidden');
      el.verifiedStudentCard.classList.add('hidden');
      el.studentChip.classList.add('hidden');
      el.weekSummaryText.textContent =
        'กรุณาเข้าสู่ระบบด้วยบัญชี Google ของมหาวิทยาลัย (@student.mahidol.ac.th) ก่อนเริ่มทำแบบทดสอบ';
      initGoogleSignInButton();
    } else {
      if (el.googleSignInCard) el.googleSignInCard.classList.add('hidden');
      el.studentForm.classList.remove('hidden');
      el.verifiedStudentCard.classList.add('hidden');
      el.studentChip.classList.add('hidden');
      if (el.googleLinkedEmailBanner) {
        if (state.googleAuth && state.googleAuth.email) {
          if (el.googlePendingEmail) el.googlePendingEmail.textContent = `✓ ${state.googleAuth.email}`;
          el.googleLinkedEmailBanner.classList.remove('hidden');
        } else {
          el.googleLinkedEmailBanner.classList.add('hidden');
        }
      }
      updateRosterLookupPreview(el.inputStudentId.value);
      if (state.googleAuth && state.googleAuth.email) {
        el.weekSummaryText.textContent =
          'กรอกรหัสนักศึกษา 7 หลักเพื่อผูกกับบัญชี Google ของนักศึกษา (ทำเพียงครั้งเดียวตลอดเทอม)';
      } else if (window.QuizAPI.isCloudEnabled()) {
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
   * พร้อมนำการแก้ไขข้อสอบจากอาจารย์ (ถ้ามี) มาใช้งานอัตโนมัติ
   */
  function materializeQuestions(week, studentId) {
    const seedBase = `${window.QUIZ_CONFIG.courseCode}:${week.id}:${studentId}`;
    const overrides = window.QuizAPI.isCloudEnabled()
      ? state.cloudQuestionOverrides || {}
      : window.QuizAPI.loadQuestionOverrides();

    const questions = week.questions.map((q, index) => {
      const ov = overrides[q.id] || null;
      const rng = window.QuizRNG.create(`${seedBase}:${q.id}`);

      if (q.type === 'mcq') {
        const prompt = (ov && ov.prompt) || q.prompt;
        const choices = (ov && Array.isArray(ov.choices) && ov.choices.length >= 2) ? ov.choices : q.choices;
        const answerIndex = (ov && typeof ov.answerIndex === 'number') ? ov.answerIndex : q.answerIndex;
        const explanation = (ov && typeof ov.explanation === 'string') ? ov.explanation : q.explanation;

        const indexed = choices.map((text, origIdx) => ({ text, origIdx }));
        const shuffled = rng.shuffle(indexed);
        const correctShuffledIndex = shuffled.findIndex((c) => c.origIdx === answerIndex);
        return {
          id: q.id,
          index,
          type: 'mcq',
          prompt,
          choices: shuffled.map((c) => c.text),
          correctIndex: correctShuffledIndex,
          explanation,
        };
      } else {
        if (ov && ov.mode === 'custom') {
          return {
            id: q.id,
            index,
            type: 'numeric',
            prompt: ov.prompt || '',
            formulaHint: ov.formulaHint || '',
            unit: ov.unit || '',
            answer: Number(ov.answer),
            tolerancePct: Number(ov.tolerancePct ?? window.QUIZ_CONFIG.defaultNumericTolerancePct),
            explanation: ov.explanation || '',
          };
        }
        const gen = q.generate(rng);
        return {
          id: q.id,
          index,
          type: 'numeric',
          prompt: gen.prompt,
          formulaHint: (ov && typeof ov.formulaHint === 'string') ? ov.formulaHint : (gen.formulaHint || ''),
          unit: gen.unit || '',
          answer: gen.answer,
          tolerancePct: (ov && typeof ov.tolerancePct === 'number')
            ? ov.tolerancePct
            : (gen.tolerancePct ?? window.QUIZ_CONFIG.defaultNumericTolerancePct),
          explanation: gen.explanation || '',
        };
      }
    });

    // สลับลำดับข้อสอบเฉพาะรหัสนักศึกษาแต่ละคน (deterministic) เพื่อลดการลอกกัน
    const orderRng = window.QuizRNG.create(`${seedBase}:order`);
    return orderRng.shuffle(questions);
  }

  /**
   * แสดงรายการแบบทดสอบเฉพาะสัปดาห์ที่:
   * - เปิดให้ทำ ('open') -> วงกลมสีเขียว (หรือแดงถ้าทำเสร็จแล้ว)
   * - ปิดแล้ว ('closed') -> วงกลมสีแดง (ดูย้อนหลังได้แต่ทำซ้ำไม่ได้)
   * - นักศึกษาส่งไปแล้ว -> วงกลมสีแดง
   * สัปดาห์ในอนาคต ('hidden') จะถูกซ่อนไม่ให้นักศึกษาเห็นล่วงหน้า
   */
  function renderWeeksGrid() {
    if (window.QuizAPI.isCloudEnabled() && !state.cloudSettingsLoaded) {
      el.weeksGrid.innerHTML = `
        <div class="empty-weeks-card">
          <strong>กำลังโหลดรายการแบบทดสอบ...</strong>
          <p>กำลังตรวจสอบสถานะแบบทดสอบล่าสุดจากฐานข้อมูล</p>
        </div>
      `;
      return;
    }

    const weeks = getEffectiveWeeks();
    const visibleWeeks = weeks.filter((week) => {
      const localExisting = state.student
        ? window.QuizAPI.findLocalSubmission(state.student.studentId, week.id)
        : null;
      const cloudExisting = state.student ? state.cloudSubmittedByWeek[week.id] : null;
      const makeupInfo = getActiveMakeupInfo(week.id);
      return (
        week.status === 'open' ||
        week.status === 'closed' ||
        makeupInfo.active ||
        Boolean(localExisting || cloudExisting)
      );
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
        const makeupInfo = getActiveMakeupInfo(week.id);
        const hasMakeup = makeupInfo.active;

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
        } else if (week.status === 'closed' && hasMakeup) {
          const badgeLabel =
            makeupInfo.remainingSec !== null
              ? `สิทธิ์ทำย้อนหลัง (${formatMMSS(makeupInfo.remainingSec)})`
              : 'สิทธิ์ทำย้อนหลัง';
          statusHtml = `
            <span class="week-status-group">
              <span class="status-badge status-open" data-makeup-countdown="${week.id}">${badgeLabel}</span>
              <span class="status-dot-open" title="เปิดให้ทำย้อนหลัง" aria-label="เปิดให้ทำย้อนหลัง"></span>
            </span>
          `;
          btnHtml = `<button type="button" class="btn btn-primary btn-full" data-action="start-quiz" data-week="${week.id}">เริ่มทำแบบทดสอบ (ย้อนหลัง)</button>`;
        } else if (week.status === 'closed') {
          statusHtml = `<span class="status-dot-closed" title="ปิดรับคำตอบแล้ว" aria-label="ปิดรับคำตอบแล้ว"></span>`;
          btnHtml = `<button type="button" class="btn btn-ghost btn-full" disabled>ปิดรับคำตอบแล้ว</button>`;
        }

        const numCalc = week.questions.filter((q) => q.type === 'numeric').length;
        const numMcq = week.questions.length - numCalc;

        return `
          <article class="week-card ${week.status === 'closed' && !existing && !hasMakeup ? 'locked' : ''}">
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
    syncMakeupTicker();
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
    const makeupInfo = getActiveMakeupInfo(weekId);
    if (!week || (week.status !== 'open' && !makeupInfo.active)) {
      showToast(
        week && week.status === 'closed'
          ? 'แบบทดสอบสัปดาห์นี้ปิดรับคำตอบแล้ว (หรือหมดเวลาสิทธิ์ย้อนหลัง)'
          : 'แบบทดสอบสัปดาห์นี้ยังไม่เปิดให้ทำ'
      );
      renderWeeksGrid();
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

    // เรียงกลับตามลำดับข้อมาตรฐาน (Q1–Q5) ก่อนบันทึก เพื่อให้ระบบวิเคราะห์ผลรายข้อของอาจารย์ตรงข้อเสมอ
    const canonicalQuestions = state.activeQuestions.slice().sort((a, b) => a.index - b.index);
    const gradedItems = canonicalQuestions.map((q) => {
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
      googleEmail: state.student.googleEmail || '',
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
    delete state.cloudMakeups[week.id];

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

      if (isGoogleAuthRequired()) {
        if (!state.googleAuth || !state.googleAuth.idToken) {
          updateStudentUI();
          return;
        }
        const btn = document.getElementById('btnSaveStudent');
        btn.disabled = true;
        btn.textContent = 'กำลังผูกบัญชีกับรหัสนักศึกษา...';
        const linkRes = await window.QuizAPI.linkGoogleStudentCloud(state.googleAuth.idToken, studentId);
        btn.disabled = false;
        btn.textContent = 'ยืนยันตัวตน';

        if (!linkRes || linkRes.status !== 'ok') {
          el.studentFormError.textContent =
            (linkRes && linkRes.message) || 'ไม่สามารถผูกบัญชีได้ กรุณาลองใหม่อีกครั้ง';
          el.studentFormError.classList.remove('hidden');
          return;
        }

        el.studentFormError.classList.add('hidden');
        state.googleAuth = null;
        state.cloudSubmittedByWeek = linkRes.submitted || {};
        reconcileLocalSubmissionsWithCloud(studentId, state.cloudSubmittedByWeek);
        state.cloudMakeups = normalizeMakeupsMap(linkRes.makeups);
        state.student = {
          ...linkRes.student,
          googleEmail: linkRes.email,
          section: linkRes.student.programShort || linkRes.student.section || '',
        };
      } else if (window.QuizAPI.isCloudEnabled()) {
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
        reconcileLocalSubmissionsWithCloud(studentId, state.cloudSubmittedByWeek);
        state.cloudMakeups = normalizeMakeupsMap(res.makeups);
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
      state.googleAuth = null;
      state.cloudSubmittedByWeek = {};
      state.cloudMakeups = {};
      localStorage.removeItem('scpy159_student_v1');
      if (window.google && window.google.accounts && window.google.accounts.id) {
        try {
          window.google.accounts.id.disableAutoSelect();
        } catch {}
      }
      el.inputStudentId.value = '';
      if (el.inputStudentName) el.inputStudentName.value = '';
      if (el.inputSection) el.inputSection.value = '';
      el.rosterPreview.classList.add('hidden');
      el.studentFormError.classList.add('hidden');
      if (el.googleAuthError) el.googleAuthError.classList.add('hidden');
      updateStudentUI();
      renderWeeksGrid();
      showScreen('home');
      if (!isGoogleAuthRequired()) {
        setTimeout(() => el.inputStudentId.focus(), 50);
      }
    }

    el.btnSwitchStudent.addEventListener('click', handleSwitchUser);
    el.btnChangeUser.addEventListener('click', handleSwitchUser);
    if (el.btnCancelGoogleLink) {
      el.btnCancelGoogleLink.addEventListener('click', handleSwitchUser);
    }

    async function handleReloadData() {
      if (el.btnReloadHome) {
        el.btnReloadHome.disabled = true;
        el.btnReloadHome.textContent = 'กำลังโหลด...';
      }
      try {
        if (window.QuizAPI.isCloudEnabled()) {
          const cloudData = await window.QuizAPI.fetchCloudSettings();
          if (cloudData) {
            state.cloudSettings = cloudData.settings || cloudData;
            state.cloudQuestionOverrides = cloudData.questionOverrides || {};
          }
          if (state.student) {
            const lookup = await window.QuizAPI.lookupStudentCloud(state.student.studentId);
            if (lookup) {
              if (lookup.submitted) {
                state.cloudSubmittedByWeek = lookup.submitted;
                reconcileLocalSubmissionsWithCloud(state.student.studentId, lookup.submitted);
              }
              if (Array.isArray(lookup.makeups)) state.cloudMakeups = normalizeMakeupsMap(lookup.makeups);
            }
          }
        }
        renderWeeksGrid();
        showToast('อัปเดตข้อมูลล่าสุดเรียบร้อยแล้ว');
      } finally {
        if (el.btnReloadHome) {
          el.btnReloadHome.disabled = false;
          el.btnReloadHome.textContent = '↻ รีเฟรช';
        }
      }
    }

    if (el.btnReloadHome) el.btnReloadHome.addEventListener('click', handleReloadData);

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
    checkInAppBrowserWarning();
    el.headerCourseCode.textContent = window.QUIZ_CONFIG.courseCode;
    el.headerCourseName.textContent = window.QUIZ_CONFIG.courseName;
    state.student = window.QuizAPI.loadStudent();

    // หากเปิดใช้ Google Sign-In แต่ข้อมูลที่จำไว้เดิมยังไม่เคยยืนยันด้วย Google ให้เข้าสู่ระบบด้วย Google ใหม่
    if (state.student && isGoogleAuthRequired() && !state.student.googleEmail) {
      state.student = null;
      localStorage.removeItem('scpy159_student_v1');
    }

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
      const settingsPromise = window.QuizAPI.fetchCloudSettings();
      const lookupPromise = state.student
        ? window.QuizAPI.lookupStudentCloud(state.student.studentId)
        : Promise.resolve(null);

      const [cloudData, lookup] = await Promise.all([settingsPromise, lookupPromise]);
      state.cloudSettingsLoaded = true;
      if (cloudData) {
        state.cloudSettings = cloudData.settings || cloudData;
        state.cloudQuestionOverrides = cloudData.questionOverrides || {};
      }
      if (state.student && lookup) {
        if (lookup.submitted) {
          state.cloudSubmittedByWeek = lookup.submitted;
          reconcileLocalSubmissionsWithCloud(state.student.studentId, lookup.submitted);
        }
        if (Array.isArray(lookup.makeups)) state.cloudMakeups = normalizeMakeupsMap(lookup.makeups);
      }
      renderWeeksGrid();
    }
  }

  init();
})();
