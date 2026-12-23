/**
 * ตัวควบคุมหน้าอาจารย์ (teacher.html) — SCPY159 Weekly Quiz
 */
(function () {
  const state = {
    unlocked: false,
    pin: '',
    cloudSettings: null,
    cloudQuestionOverrides: {},
    cloudMakeups: [],
    cloudDeletedSubmissions: [],
    makeupTickerId: null,
    cloudSummary: null,
    previewSeed: '6808045',
    editingTarget: null, // { week, question }
  };

  const el = {
    connectionBadge: document.getElementById('connectionBadge'),
    teacherGate: document.getElementById('teacherGate'),
    teacherPinForm: document.getElementById('teacherPinForm'),
    inputTeacherPin: document.getElementById('inputTeacherPin'),
    teacherPinError: document.getElementById('teacherPinError'),
    teacherDashboard: document.getElementById('teacherDashboard'),

    lastSyncText: document.getElementById('lastSyncText'),
    btnShowQr: document.getElementById('btnShowQr'),
    btnRefreshCloud: document.getElementById('btnRefreshCloud'),

    kpiTotalStudents: document.getElementById('kpiTotalStudents'),
    kpiProgramsCount: document.getElementById('kpiProgramsCount'),
    kpiWeekSubmittedLabel: document.getElementById('kpiWeekSubmittedLabel'),
    kpiSubmittedCount: document.getElementById('kpiSubmittedCount'),
    kpiSubmittedPct: document.getElementById('kpiSubmittedPct'),
    kpiPendingCount: document.getElementById('kpiPendingCount'),
    kpiAvgScore: document.getElementById('kpiAvgScore'),
    kpiAvgPct: document.getElementById('kpiAvgPct'),

    teacherWeeksList: document.getElementById('teacherWeeksList'),
    questionTotalCount: document.getElementById('questionTotalCount'),
    selectQuestionWeek: document.getElementById('selectQuestionWeek'),
    btnReseedPreview: document.getElementById('btnReseedPreview'),
    questionSeedLabel: document.getElementById('questionSeedLabel'),
    teacherQuestionsList: document.getElementById('teacherQuestionsList'),
    rosterTotalCount: document.getElementById('rosterTotalCount'),
    recordTotalCount: document.getElementById('recordTotalCount'),

    questionEditorModal: document.getElementById('questionEditorModal'),
    qEditorTitle: document.getElementById('qEditorTitle'),
    btnCloseQEditor: document.getElementById('btnCloseQEditor'),
    questionEditorForm: document.getElementById('questionEditorForm'),
    qEditorMcqFields: document.getElementById('qEditorMcqFields'),
    editMcqPrompt: document.getElementById('editMcqPrompt'),
    editChoicesList: document.getElementById('editChoicesList'),
    editMcqExplanation: document.getElementById('editMcqExplanation'),
    qEditorNumericFields: document.getElementById('qEditorNumericFields'),
    editNumMode: document.getElementById('editNumMode'),
    editNumCustomFields: document.getElementById('editNumCustomFields'),
    editNumPrompt: document.getElementById('editNumPrompt'),
    editNumAnswer: document.getElementById('editNumAnswer'),
    editNumUnit: document.getElementById('editNumUnit'),
    editNumExplanation: document.getElementById('editNumExplanation'),
    editNumHint: document.getElementById('editNumHint'),
    editNumTolerance: document.getElementById('editNumTolerance'),
    btnResetQuestion: document.getElementById('btnResetQuestion'),
    btnCancelQEditor: document.getElementById('btnCancelQEditor'),
    btnSaveQEditor: document.getElementById('btnSaveQEditor'),

    selectRosterWeek: document.getElementById('selectRosterWeek'),
    selectRosterProgram: document.getElementById('selectRosterProgram'),
    selectRosterStatus: document.getElementById('selectRosterStatus'),
    inputRosterSearch: document.getElementById('inputRosterSearch'),
    btnExportGradebookCsv: document.getElementById('btnExportGradebookCsv'),
    btnExportFullSemesterCsv: document.getElementById('btnExportFullSemesterCsv'),
    rosterTableBody: document.getElementById('rosterTableBody'),

    selectAnalyticsWeek: document.getElementById('selectAnalyticsWeek'),
    analyticsSampleText: document.getElementById('analyticsSampleText'),
    analyticsHardestBanner: document.getElementById('analyticsHardestBanner'),
    analyticsQuestionBars: document.getElementById('analyticsQuestionBars'),
    analyticsProgramBody: document.getElementById('analyticsProgramBody'),

    qrModal: document.getElementById('qrModal'),
    btnCloseQr: document.getElementById('btnCloseQr'),
    btnCloseQrBottom: document.getElementById('btnCloseQrBottom'),
    qrImage: document.getElementById('qrImage'),
    qrUrlText: document.getElementById('qrUrlText'),
    btnCopyQuizUrl: document.getElementById('btnCopyQuizUrl'),

    btnExportSubmittedCsv: document.getElementById('btnExportSubmittedCsv'),
    recordsTableBody: document.getElementById('recordsTableBody'),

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
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function formatThaiDateTime(iso) {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleString('th-TH', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
    } catch {
      return iso;
    }
  }

  function normalizeWeekStatus(ov, fallbackIsOpen) {
    if (ov && (ov.status === 'open' || ov.status === 'closed' || ov.status === 'hidden')) {
      return ov.status;
    }
    if (ov && typeof ov.isOpen === 'boolean') {
      return ov.isOpen ? 'open' : 'hidden';
    }
    return fallbackIsOpen ? 'open' : 'hidden';
  }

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
        timeLimitMinutes: timeLimit,
        showSolutionsAfterSubmit:
          typeof ov.showSolutionsAfterSubmit === 'boolean'
            ? ov.showSolutionsAfterSubmit
            : w.showSolutionsAfterSubmit,
      };
    });
  }

  function getActiveRoster() {
    if (state.cloudSummary && Array.isArray(state.cloudSummary.roster) && state.cloudSummary.roster.length > 0) {
      return state.cloudSummary.roster;
    }
    return window.STUDENT_ROSTER ? window.STUDENT_ROSTER.list : [];
  }

  function getActiveSubmissions() {
    if (state.cloudSummary && Array.isArray(state.cloudSummary.submissions)) {
      return state.cloudSummary.submissions;
    }
    return window.QuizAPI.loadAllSubmissions();
  }

  function updateConnectionBadge() {
    const connected = window.QuizAPI.isCloudEnabled();
    el.connectionBadge.textContent = connected ? 'เชื่อมฐานข้อมูลแล้ว' : 'โหมดทดสอบ (Local)';
    el.connectionBadge.classList.toggle('connected', connected);
  }

  function renderWeeksTab() {
    const weeks = getEffectiveWeeks();
    el.teacherWeeksList.innerHTML = weeks
      .map(
        (w) => `
          <div class="inst-week-row">
            <div>
              <strong>สัปดาห์ที่ ${w.weekNumber}: ${escapeHtml(w.title)}</strong>
              <div class="mono-subtle">${escapeHtml(w.chapter)} • ${w.questions.length} ข้อ • ${w.timeLimitMinutes} นาที</div>
            </div>
            <div class="inst-week-toggles">
              <select class="inst-status-select" data-inst-status="${w.id}" aria-label="สถานะสัปดาห์ที่ ${w.weekNumber}">
                <option value="hidden" ${w.status === 'hidden' ? 'selected' : ''}>ยังไม่เปิด (ซ่อน)</option>
                <option value="open" ${w.status === 'open' ? 'selected' : ''}>เปิดให้ทำ</option>
                <option value="closed" ${w.status === 'closed' ? 'selected' : ''}>ปิด</option>
              </select>
              <label class="toggle-label" title="เวลาทำแบบทดสอบ (นาที)">
                <input
                  type="number"
                  class="inst-time-input"
                  data-inst-time="${w.id}"
                  min="1"
                  max="180"
                  value="${w.timeLimitMinutes}"
                  aria-label="เวลาสัปดาห์ที่ ${w.weekNumber} (นาที)"
                />
                <span>นาที</span>
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-inst-sol="${w.id}" ${w.showSolutionsAfterSubmit ? 'checked' : ''} />
                แสดงเฉลย
              </label>
            </div>
          </div>
        `
      )
      .join('');
  }

  function renderKpisAndRoster() {
    const roster = getActiveRoster();
    const allSubs = getActiveSubmissions();
    el.rosterTotalCount.textContent = String(roster.length);

    if (el.selectRosterWeek.options.length === 0) {
      window.QUIZ_BANK.forEach((w) => {
        const opt = document.createElement('option');
        opt.value = w.id;
        opt.textContent = `สัปดาห์ที่ ${w.weekNumber}: ${w.title}`;
        el.selectRosterWeek.appendChild(opt);
      });
    }

    // Program dropdown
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
    const selectedWeek = window.QUIZ_BANK.find((w) => w.id === selectedWeekId) || window.QUIZ_BANK[0];
    const selectedProg = el.selectRosterProgram.value || 'all';
    const selectedStatus = el.selectRosterStatus.value || 'all';
    const searchQuery = (el.inputRosterSearch.value || '').trim().toLowerCase();

    const weekSubs = allSubs.filter((s) => s.weekId === selectedWeekId);
    const subByStudent = new Map();
    weekSubs.forEach((s) => subByStudent.set(s.studentId, s));

    // KPI Calculations (for selected week & program scope)
    const scopedRoster = roster.filter(
      (st) => selectedProg === 'all' || (st.programShort || st.faculty || 'อื่นๆ') === selectedProg
    );
    const submittedStudents = scopedRoster.filter((st) => subByStudent.has(st.studentId));
    const totalScope = scopedRoster.length;
    const subCount = submittedStudents.length;
    const pendingCount = Math.max(0, totalScope - subCount);
    const subPct = totalScope > 0 ? Math.round((subCount / totalScope) * 100) : 0;

    el.kpiTotalStudents.textContent = String(totalScope);
    el.kpiProgramsCount.textContent =
      selectedProg === 'all' ? `${Object.keys(progCounts).length} สาขาวิชา` : selectedProg;
    el.kpiWeekSubmittedLabel.textContent = `ส่งแล้ว (สัปดาห์ที่ ${selectedWeek.weekNumber})`;
    el.kpiSubmittedCount.textContent = `${subCount}`;
    el.kpiSubmittedPct.textContent = `${subPct}% ของทั้งหมด`;
    el.kpiPendingCount.textContent = String(pendingCount);

    if (subCount > 0) {
      const sumScore = submittedStudents.reduce((acc, st) => acc + Number(subByStudent.get(st.studentId).score || 0), 0);
      const maxScore = selectedWeek.questions.length || 5;
      const avg = sumScore / subCount;
      const avgPct = Math.round((avg / maxScore) * 100);
      el.kpiAvgScore.textContent = `${avg.toFixed(1)}/${maxScore}`;
      el.kpiAvgPct.textContent = `เฉลี่ย ${avgPct}%`;
    } else {
      el.kpiAvgScore.textContent = '-';
      el.kpiAvgPct.textContent = 'ยังไม่มีผู้ส่ง';
    }

    // Filtered table rows
    const filtered = scopedRoster.filter((st) => {
      const hasSub = subByStudent.has(st.studentId);
      if (selectedStatus === 'submitted' && !hasSub) return false;
      if (selectedStatus === 'pending' && hasSub) return false;
      if (searchQuery) {
        const hay = `${st.studentId} ${st.studentName} ${st.programShort || ''} ${st.faculty || ''}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      el.rosterTableBody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#64748b;">ไม่พบรายชื่อตามเงื่อนไขที่เลือก</td></tr>`;
    } else {
      const nowMs = Date.now();
      const makeupByStudent = new Map();
      (state.cloudMakeups || [])
        .filter((m) => m.weekId === selectedWeekId)
        .forEach((m) => {
          if (m.expiresAt && new Date(m.expiresAt).getTime() <= nowMs) return;
          makeupByStudent.set(m.studentId, m);
        });

      const deletedByStudent = new Map();
      (state.cloudDeletedSubmissions || [])
        .filter((d) => d.weekId === selectedWeekId)
        .forEach((d) => {
          if (!deletedByStudent.has(d.studentId)) deletedByStudent.set(d.studentId, d);
        });

      const effectiveWeek =
        getEffectiveWeeks().find((w) => w.id === selectedWeekId) || selectedWeek;

      el.rosterTableBody.innerHTML = filtered
        .map((st) => {
          const sub = subByStudent.get(st.studentId);
          const makeupRec = makeupByStudent.get(st.studentId);
          const deletedRec = deletedByStudent.get(st.studentId);
          const statusHtml = sub
            ? `<span class="status-badge status-done">${sub.score}/${sub.maxScore} (${sub.percent}%)</span>`
            : `<span class="status-badge status-locked">ยังไม่ส่ง</span>`;

          let makeupHtml = '';
          if (sub) {
            makeupHtml = `
              <button
                type="button"
                class="btn btn-danger-ghost btn-sm"
                data-reset-sub="1"
                data-sid="${escapeHtml(st.studentId)}"
                data-sname="${escapeHtml(st.studentName)}"
                data-wid="${selectedWeekId}"
                title="ลบคะแนนเดิมและเปิดสิทธิ์ให้ทำใหม่ ${effectiveWeek.timeLimitMinutes} นาที"
              >
                ลบผล / ให้ทำใหม่ (${effectiveWeek.timeLimitMinutes} นาที)
              </button>
            `;
          } else {
            const undoBtnHtml = deletedRec
              ? `<button type="button" class="btn btn-primary btn-sm" data-restore-sub="1" data-sid="${escapeHtml(st.studentId)}" data-sname="${escapeHtml(st.studentName)}" data-wid="${selectedWeekId}" title="กู้คืนคะแนนเดิม ${deletedRec.score}/${deletedRec.maxScore}">กู้คืนผลเดิม (${deletedRec.score}/${deletedRec.maxScore})</button>`
              : '';
            if (makeupRec) {
              const remSec = makeupRec.expiresAt
                ? Math.max(0, Math.floor((new Date(makeupRec.expiresAt).getTime() - nowMs) / 1000))
                : null;
              const timerLabel =
                remSec !== null ? `อนุญาต (${formatMMSS(remSec)})` : 'อนุญาตแล้ว';
              makeupHtml = `
                <span class="week-status-group" style="flex-wrap:wrap;">
                  <span class="status-badge status-open" data-teacher-makeup-exp="${escapeHtml(makeupRec.expiresAt || '')}">${timerLabel}</span>
                  <button type="button" class="btn btn-danger-ghost btn-sm" data-makeup-toggle="0" data-sid="${escapeHtml(st.studentId)}" data-sname="${escapeHtml(st.studentName)}" data-wid="${selectedWeekId}">
                    ยกเลิก
                  </button>
                  ${undoBtnHtml}
                </span>
              `;
            } else {
              makeupHtml = `
                <span class="week-status-group" style="flex-wrap:wrap;">
                  <button type="button" class="btn btn-ghost btn-sm" data-makeup-toggle="1" data-sid="${escapeHtml(st.studentId)}" data-sname="${escapeHtml(st.studentName)}" data-wid="${selectedWeekId}" title="เปิดให้ทำย้อนหลัง ${effectiveWeek.timeLimitMinutes} นาที">
                    เปิดให้ทำย้อนหลัง (${effectiveWeek.timeLimitMinutes} นาที)
                  </button>
                  ${undoBtnHtml}
                </span>
              `;
            }
          }

          return `
            <tr>
              <td class="mono">${st.order}</td>
              <td class="mono">${escapeHtml(st.studentId)}</td>
              <td>${escapeHtml(st.studentName)}</td>
              <td>${escapeHtml(st.faculty)} • ${escapeHtml(st.programShort)}</td>
              <td>${statusHtml}</td>
              <td class="mono-subtle">${sub ? escapeHtml(formatThaiDateTime(sub.submittedAt)) : '-'}</td>
              <td>${makeupHtml}</td>
            </tr>
          `;
        })
        .join('');
    }
    syncTeacherMakeupTicker();
  }

  function syncTeacherMakeupTicker() {
    if (state.makeupTickerId) {
      clearInterval(state.makeupTickerId);
      state.makeupTickerId = null;
    }
    const nodes = el.rosterTableBody.querySelectorAll('[data-teacher-makeup-exp]');
    if (nodes.length === 0) return;

    state.makeupTickerId = setInterval(() => {
      let anyExpired = false;
      const now = Date.now();
      el.rosterTableBody.querySelectorAll('[data-teacher-makeup-exp]').forEach((node) => {
        const expIso = node.dataset.teacherMakeupExp;
        if (!expIso) return;
        const remSec = Math.floor((new Date(expIso).getTime() - now) / 1000);
        if (remSec <= 0) {
          anyExpired = true;
        } else {
          node.textContent = `อนุญาต (${formatMMSS(remSec)})`;
        }
      });
      if (anyExpired) {
        renderKpisAndRoster();
      }
    }, 1000);
  }

  function renderRecordsTab() {
    const records = getActiveSubmissions();
    el.recordTotalCount.textContent = String(records.length);

    if (records.length === 0) {
      el.recordsTableBody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#64748b;">ยังไม่มีข้อมูลการส่งคำตอบ</td></tr>`;
    } else {
      el.recordsTableBody.innerHTML = records
        .map(
          (r) => `
            <tr>
              <td class="mono-subtle">${escapeHtml(formatThaiDateTime(r.submittedAt))}</td>
              <td>สัปดาห์ ${r.weekNumber}</td>
              <td class="mono">${escapeHtml(r.studentId)}</td>
              <td>${escapeHtml(r.studentName)}</td>
              <td>${escapeHtml((r.program || r.section || '').replace(/^วิทยาศาสตรบัณฑิต\s*สาขาวิชา/, ''))}</td>
              <td class="mono"><strong>${r.score}/${r.maxScore}</strong> (${r.percent}%)</td>
              <td class="mono-subtle">${formatMMSS(r.durationSec)}</td>
            </tr>
          `
        )
        .join('');
    }
  }

  function getQuestionOverrides() {
    if (window.QuizAPI.isCloudEnabled()) {
      return state.cloudQuestionOverrides || {};
    }
    return window.QuizAPI.loadQuestionOverrides();
  }

  function renderQuestionsTab() {
    const totalQ = window.QUIZ_BANK.reduce((acc, w) => acc + w.questions.length, 0);
    el.questionTotalCount.textContent = String(totalQ);

    if (el.selectQuestionWeek.options.length === 0) {
      window.QUIZ_BANK.forEach((w) => {
        const opt = document.createElement('option');
        opt.value = w.id;
        opt.textContent = `สัปดาห์ที่ ${w.weekNumber}: ${w.title} (${w.questions.length} ข้อ)`;
        el.selectQuestionWeek.appendChild(opt);
      });
    }

    const weekId = el.selectQuestionWeek.value || 'w01';
    const week = window.QUIZ_BANK.find((w) => w.id === weekId) || window.QUIZ_BANK[0];
    const overrides = getQuestionOverrides();
    el.questionSeedLabel.textContent = `ตัวอย่างสุ่มจากรหัส ${state.previewSeed}`;

    el.teacherQuestionsList.innerHTML = week.questions
      .map((q, idx) => {
        const ov = overrides[q.id] || null;
        const isEdited = Boolean(ov);

        if (q.type === 'mcq') {
          const prompt = (ov && ov.prompt) || q.prompt;
          const choices = (ov && Array.isArray(ov.choices) && ov.choices.length >= 2) ? ov.choices : q.choices;
          const answerIndex = (ov && typeof ov.answerIndex === 'number') ? ov.answerIndex : q.answerIndex;
          const explanation = (ov && typeof ov.explanation === 'string') ? ov.explanation : q.explanation;

          const choicesHtml = choices
            .map(
              (c, cIdx) => `
                <li class="${cIdx === answerIndex ? 'is-correct' : ''}">
                  ${cIdx === answerIndex ? '✓ ' : ''}${escapeHtml(c)}
                </li>
              `
            )
            .join('');

          return `
            <article class="tq-card ${isEdited ? 'edited' : ''}">
              <div class="tq-top">
                <div class="tq-badges">
                  <span class="q-number">ข้อที่ ${idx + 1}</span>
                  <span class="q-type-tag">ปรนัยเชิงแนวคิด</span>
                  ${isEdited ? '<span class="tq-edited-badge">แก้ไขแล้ว</span>' : ''}
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-edit-week="${week.id}" data-edit-qid="${q.id}">
                  แก้ไขข้อนี้
                </button>
              </div>
              <p class="q-prompt" style="margin-bottom:8px;">${escapeHtml(prompt)}</p>
              <ul class="tq-choices">${choicesHtml}</ul>
              <div class="review-explanation"><strong>คำอธิบายเฉลย:</strong> ${escapeHtml(explanation || '-')}</div>
            </article>
          `;
        } else {
          const rng = window.QuizRNG.create(`${window.QUIZ_CONFIG.courseCode}:${week.id}:${state.previewSeed}:${q.id}`);
          const gen = q.generate(rng);
          const isCustom = Boolean(ov && ov.mode === 'custom');
          const prompt = isCustom ? ov.prompt : gen.prompt;
          const hint = (ov && typeof ov.formulaHint === 'string') ? ov.formulaHint : (gen.formulaHint || '');
          const unit = isCustom ? (ov.unit || '') : (gen.unit || '');
          const answer = isCustom ? ov.answer : gen.answer;
          const tol = (ov && typeof ov.tolerancePct === 'number')
            ? ov.tolerancePct
            : (gen.tolerancePct ?? window.QUIZ_CONFIG.defaultNumericTolerancePct);
          const explanation = isCustom ? (ov.explanation || '') : (gen.explanation || '');

          return `
            <article class="tq-card ${isEdited ? 'edited' : ''}">
              <div class="tq-top">
                <div class="tq-badges">
                  <span class="q-number">ข้อที่ ${idx + 1}</span>
                  <span class="q-type-tag numeric">${isCustom ? 'คำนวณ (กำหนดเอง)' : 'คำนวณสุ่มตัวเลข'}</span>
                  ${isEdited ? '<span class="tq-edited-badge">แก้ไขแล้ว</span>' : ''}
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-edit-week="${week.id}" data-edit-qid="${q.id}">
                  แก้ไขข้อนี้
                </button>
              </div>
              <p class="q-prompt" style="margin-bottom:8px;">${escapeHtml(prompt)}</p>
              ${hint ? `<div class="q-hint">คำใบ้สูตร/หน่วย: ${escapeHtml(hint)}</div>` : ''}
              <div class="tq-numeric-answer mono">
                <span>คำตอบที่ถูก: ${escapeHtml(answer)} ${escapeHtml(unit)}</span>
                <span style="font-weight:400;">(±${tol}%)</span>
              </div>
              <div class="review-explanation"><strong>วิธีทำ:</strong> ${escapeHtml(explanation || '-')}</div>
            </article>
          `;
        }
      })
      .join('');
  }

  function openQuestionEditor(weekId, qid) {
    const week = window.QUIZ_BANK.find((w) => w.id === weekId);
    if (!week) return;
    const qIdx = week.questions.findIndex((item) => item.id === qid);
    if (qIdx < 0) return;
    const q = week.questions[qIdx];
    const ov = getQuestionOverrides()[q.id] || null;

    state.editingTarget = { week, question: q };
    el.qEditorTitle.textContent = `แก้ไข สัปดาห์ที่ ${week.weekNumber} ข้อที่ ${qIdx + 1}`;
    el.btnResetQuestion.classList.toggle('hidden', !ov);

    if (q.type === 'mcq') {
      el.qEditorMcqFields.classList.remove('hidden');
      el.qEditorNumericFields.classList.add('hidden');
      el.editMcqPrompt.required = true;

      const prompt = (ov && ov.prompt) || q.prompt;
      const choices = (ov && Array.isArray(ov.choices) && ov.choices.length >= 2) ? ov.choices : q.choices;
      const answerIndex = (ov && typeof ov.answerIndex === 'number') ? ov.answerIndex : q.answerIndex;
      const explanation = (ov && typeof ov.explanation === 'string') ? ov.explanation : q.explanation;

      el.editMcqPrompt.value = prompt;
      el.editMcqExplanation.value = explanation || '';
      el.editChoicesList.innerHTML = choices
        .map(
          (c, i) => `
            <div class="edit-choice-row">
              <input type="radio" name="editMcqCorrect" value="${i}" ${i === answerIndex ? 'checked' : ''} aria-label="ตัวเลือกที่ ${i + 1} ถูกต้อง" />
              <input type="text" data-edit-choice="${i}" value="${escapeHtml(c)}" required />
            </div>
          `
        )
        .join('');
    } else {
      el.qEditorMcqFields.classList.add('hidden');
      el.qEditorNumericFields.classList.remove('hidden');
      el.editMcqPrompt.required = false;

      const rng = window.QuizRNG.create(`${window.QUIZ_CONFIG.courseCode}:${week.id}:${state.previewSeed}:${q.id}`);
      const gen = q.generate(rng);
      const isCustom = Boolean(ov && ov.mode === 'custom');

      el.editNumMode.value = isCustom ? 'custom' : 'randomized';
      el.editNumCustomFields.classList.toggle('hidden', !isCustom);
      el.editNumPrompt.value = isCustom ? (ov.prompt || '') : gen.prompt;
      el.editNumAnswer.value = isCustom ? String(ov.answer ?? '') : String(gen.answer ?? '');
      el.editNumUnit.value = isCustom ? (ov.unit || '') : (gen.unit || '');
      el.editNumExplanation.value = isCustom ? (ov.explanation || '') : (gen.explanation || '');
      el.editNumHint.value = (ov && typeof ov.formulaHint === 'string') ? ov.formulaHint : (gen.formulaHint || '');
      el.editNumTolerance.value = String(
        (ov && typeof ov.tolerancePct === 'number')
          ? ov.tolerancePct
          : (gen.tolerancePct ?? window.QUIZ_CONFIG.defaultNumericTolerancePct)
      );
    }

    el.questionEditorModal.classList.remove('hidden');
  }

  function closeQuestionEditor() {
    el.questionEditorModal.classList.add('hidden');
    state.editingTarget = null;
  }

  function renderAnalyticsTab() {
    if (el.selectAnalyticsWeek.options.length === 0) {
      window.QUIZ_BANK.forEach((w) => {
        const opt = document.createElement('option');
        opt.value = w.id;
        opt.textContent = `สัปดาห์ที่ ${w.weekNumber}: ${w.title}`;
        el.selectAnalyticsWeek.appendChild(opt);
      });
    }

    const weekId = el.selectAnalyticsWeek.value || 'w01';
    const week = window.QUIZ_BANK.find((w) => w.id === weekId) || window.QUIZ_BANK[0];
    const allSubs = getActiveSubmissions();
    const weekSubs = allSubs.filter((s) => s.weekId === weekId);
    const roster = getActiveRoster();

    el.analyticsSampleText.textContent = `วิเคราะห์จากผู้ส่ง ${weekSubs.length} คน (สัปดาห์ที่ ${week.weekNumber})`;

    // 1) Per-question % correct bars
    const qCount = week.questions.length;
    const subsWithItems = weekSubs.filter((s) => {
      if (Array.isArray(s.itemResults) && s.itemResults.length > 0) return true;
      if (Array.isArray(s.gradedItems) && s.gradedItems.length > 0) return true;
      return false;
    });

    if (subsWithItems.length === 0) {
      el.analyticsHardestBanner.classList.add('hidden');
      el.analyticsQuestionBars.innerHTML = `<div class="empty-weeks-card" style="padding:18px;">ยังไม่มีข้อมูลการตอบรายข้อในสัปดาห์นี้</div>`;
    } else {
      const overrides = getQuestionOverrides();
      let lowestPct = 101;
      let lowestIdx = -1;

      const barsHtml = week.questions
        .map((q, idx) => {
          let correctCount = 0;
          subsWithItems.forEach((s) => {
            const arr = Array.isArray(s.itemResults)
              ? s.itemResults
              : (s.gradedItems || []).map((it) => Boolean(it && it.isCorrect));
            if (arr[idx]) correctCount++;
          });
          const pct = Math.round((correctCount / subsWithItems.length) * 100);
          if (pct < lowestPct) {
            lowestPct = pct;
            lowestIdx = idx;
          }

          const colorClass = pct >= 75 ? 'bar-good' : pct >= 50 ? 'bar-mid' : 'bar-low';
          const ov = overrides[q.id];
          let shortPrompt =
            q.type === 'mcq'
              ? (ov && ov.prompt) || q.prompt
              : (ov && ov.mode === 'custom' && ov.prompt) || `โจทย์คำนวณสุ่มตัวเลข (${q.id})`;
          if (shortPrompt.length > 90) shortPrompt = shortPrompt.slice(0, 90) + '...';

          return `
            <div class="analytics-bar-row">
              <div class="analytics-bar-head">
                <span><strong>ข้อ ${idx + 1}</strong> (${q.type === 'mcq' ? 'ปรนัย' : 'คำนวณ'}) — ${escapeHtml(shortPrompt)}</span>
                <span class="mono"><strong>${pct}%</strong> (${correctCount}/${subsWithItems.length})</span>
              </div>
              <div class="analytics-track">
                <div class="analytics-fill ${colorClass}" style="width: ${pct}%"></div>
              </div>
            </div>
          `;
        })
        .join('');

      el.analyticsQuestionBars.innerHTML = barsHtml;

      if (lowestIdx >= 0 && lowestPct < 75) {
        el.analyticsHardestBanner.innerHTML = `<strong>ข้อที่นักศึกษาพลาดมากที่สุด:</strong> ข้อที่ ${lowestIdx + 1} (ตอบถูกเพียง ${lowestPct}%) — แนะนำให้นำไปทบทวนช่วงต้นคาบเรียนถัดไป`;
        el.analyticsHardestBanner.classList.remove('hidden');
      } else {
        el.analyticsHardestBanner.classList.add('hidden');
      }
    }

    // 2) Per-program summary
    const subByStudent = new Map();
    weekSubs.forEach((s) => subByStudent.set(s.studentId, s));

    const progMap = new Map();
    roster.forEach((st) => {
      const prog = st.programShort || st.faculty || 'อื่นๆ';
      if (!progMap.has(prog)) progMap.set(prog, { total: 0, submitted: 0, scoreSum: 0 });
      const entry = progMap.get(prog);
      entry.total++;
      const sub = subByStudent.get(st.studentId);
      if (sub) {
        entry.submitted++;
        entry.scoreSum += Number(sub.score || 0);
      }
    });

    if (progMap.size === 0) {
      el.analyticsProgramBody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;">ไม่พบข้อมูลรายชื่อ</td></tr>`;
    } else {
      el.analyticsProgramBody.innerHTML = Array.from(progMap.entries())
        .map(([prog, stat]) => {
          const pctSub = stat.total > 0 ? Math.round((stat.submitted / stat.total) * 100) : 0;
          const avgTxt =
            stat.submitted > 0
              ? `${(stat.scoreSum / stat.submitted).toFixed(2)} / ${qCount}`
              : '-';
          return `
            <tr>
              <td><strong>${escapeHtml(prog)}</strong></td>
              <td class="mono">${stat.total}</td>
              <td class="mono">${stat.submitted}</td>
              <td class="mono">${pctSub}%</td>
              <td class="mono">${avgTxt}</td>
            </tr>
          `;
        })
        .join('');
    }
  }

  function renderAll() {
    renderWeeksTab();
    renderQuestionsTab();
    renderKpisAndRoster();
    renderAnalyticsTab();
    renderRecordsTab();
  }

  async function syncFromCloud() {
    if (!window.QuizAPI.isCloudEnabled()) {
      el.lastSyncText.textContent = 'กำลังทำงานในโหมดทดสอบ (Local)';
      renderAll();
      return;
    }

    el.btnRefreshCloud.disabled = true;
    el.btnRefreshCloud.textContent = 'กำลังซิงก์...';
    const summary = await window.QuizAPI.fetchCloudSummary(state.pin);
    el.btnRefreshCloud.disabled = false;
    el.btnRefreshCloud.textContent = 'ซิงก์ข้อมูลล่าสุด';

    if (summary) {
      state.cloudSummary = summary;
      if (summary.settings) state.cloudSettings = summary.settings;
      if (summary.questionOverrides) state.cloudQuestionOverrides = summary.questionOverrides;
      if (Array.isArray(summary.makeups)) state.cloudMakeups = summary.makeups;
      if (Array.isArray(summary.deletedSubmissions)) {
        state.cloudDeletedSubmissions = summary.deletedSubmissions;
      }
      el.lastSyncText.textContent = `ซิงก์จากฐานข้อมูลล่าสุดเมื่อ ${formatThaiDateTime(new Date().toISOString())}`;
      renderAll();
      showToast('ซิงก์ข้อมูลจากฐานข้อมูลเรียบร้อยแล้ว');
    } else {
      el.lastSyncText.textContent = 'ไม่สามารถดึงข้อมูลจากฐานข้อมูลได้ กรุณาลองกดซิงก์อีกครั้ง';
      showToast('ซิงก์ข้อมูลไม่สำเร็จ');
    }
  }

  function bindEvents() {
    el.teacherPinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const entered = el.inputTeacherPin.value.trim();
      if (entered === window.QUIZ_CONFIG.instructorPin) {
        state.unlocked = true;
        state.pin = entered;
        el.teacherPinError.classList.add('hidden');
        el.teacherGate.classList.add('hidden');
        el.teacherDashboard.classList.remove('hidden');
        renderAll();
        await syncFromCloud();
      } else {
        el.teacherPinError.classList.remove('hidden');
        el.inputTeacherPin.select();
      }
    });

    el.btnRefreshCloud.addEventListener('click', syncFromCloud);

    // Projector QR Code modal
    const studentQuizUrl = new URL('./', window.location.href).href;
    el.btnShowQr.addEventListener('click', () => {
      el.qrUrlText.textContent = studentQuizUrl;
      el.qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=12&data=${encodeURIComponent(studentQuizUrl)}`;
      el.qrModal.classList.remove('hidden');
    });
    const closeQr = () => el.qrModal.classList.add('hidden');
    el.btnCloseQr.addEventListener('click', closeQr);
    el.btnCloseQrBottom.addEventListener('click', closeQr);
    el.btnCopyQuizUrl.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(studentQuizUrl);
        showToast('คัดลอกลิงก์แบบทดสอบแล้ว');
      } catch {
        showToast(studentQuizUrl);
      }
    });

    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('tabWeeks').classList.toggle('hidden', tab !== 'weeks');
        document.getElementById('tabQuestions').classList.toggle('hidden', tab !== 'questions');
        document.getElementById('tabRoster').classList.toggle('hidden', tab !== 'roster');
        document.getElementById('tabAnalytics').classList.toggle('hidden', tab !== 'analytics');
        document.getElementById('tabRecords').classList.toggle('hidden', tab !== 'records');
        if (tab === 'analytics') renderAnalyticsTab();
      });
    });

    el.selectAnalyticsWeek.addEventListener('change', renderAnalyticsTab);

    // Questions tab events
    el.selectQuestionWeek.addEventListener('change', renderQuestionsTab);
    el.btnReseedPreview.addEventListener('click', () => {
      state.previewSeed = String(6808000 + Math.floor(Math.random() * 300));
      renderQuestionsTab();
    });
    el.teacherQuestionsList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-edit-qid]');
      if (!btn) return;
      openQuestionEditor(btn.dataset.editWeek, btn.dataset.editQid);
    });
    el.btnCloseQEditor.addEventListener('click', closeQuestionEditor);
    el.btnCancelQEditor.addEventListener('click', closeQuestionEditor);
    el.editNumMode.addEventListener('change', () => {
      el.editNumCustomFields.classList.toggle('hidden', el.editNumMode.value !== 'custom');
    });

    el.questionEditorForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.editingTarget) return;
      const { week, question } = state.editingTarget;
      let payload = null;

      if (question.type === 'mcq') {
        const choiceInputs = Array.from(el.editChoicesList.querySelectorAll('input[data-edit-choice]'));
        const choices = choiceInputs.map((inp) => inp.value.trim());
        const checkedRadio = el.editChoicesList.querySelector('input[name="editMcqCorrect"]:checked');
        const answerIndex = checkedRadio ? Number(checkedRadio.value) : 0;
        payload = {
          type: 'mcq',
          prompt: el.editMcqPrompt.value.trim(),
          choices,
          answerIndex,
          explanation: el.editMcqExplanation.value.trim(),
        };
      } else {
        const mode = el.editNumMode.value;
        const tolerancePct = Number(el.editNumTolerance.value);
        if (mode === 'custom') {
          const parsedAns = Number(el.editNumAnswer.value.replace(/,/g, '').trim());
          if (!el.editNumPrompt.value.trim() || !Number.isFinite(parsedAns)) {
            showToast('กรุณากรอกโจทย์และคำตอบเป็นตัวเลขให้ครบถ้วน');
            return;
          }
          payload = {
            type: 'numeric',
            mode: 'custom',
            prompt: el.editNumPrompt.value.trim(),
            answer: parsedAns,
            unit: el.editNumUnit.value.trim(),
            formulaHint: el.editNumHint.value.trim(),
            tolerancePct: Number.isFinite(tolerancePct) ? tolerancePct : 2,
            explanation: el.editNumExplanation.value.trim(),
          };
        } else {
          payload = {
            type: 'numeric',
            mode: 'randomized',
            formulaHint: el.editNumHint.value.trim(),
            tolerancePct: Number.isFinite(tolerancePct) ? tolerancePct : 2,
          };
        }
      }

      el.btnSaveQEditor.disabled = true;
      el.btnSaveQEditor.textContent = 'กำลังบันทึก...';
      const res = await window.QuizAPI.saveCloudQuestionOverride(state.pin, week.id, question.id, payload);
      el.btnSaveQEditor.disabled = false;
      el.btnSaveQEditor.textContent = 'บันทึกลงฐานข้อมูล';

      if (res.ok) {
        state.cloudQuestionOverrides[question.id] = payload;
        closeQuestionEditor();
        renderQuestionsTab();
        showToast('บันทึกการแก้ไขข้อสอบลงฐานข้อมูลแล้ว (มีผลกับนักศึกษาทันที)');
      } else {
        showToast('บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
    });

    el.btnResetQuestion.addEventListener('click', async () => {
      if (!state.editingTarget) return;
      if (!confirm('ต้องการคืนค่าข้อสอบข้อนี้กลับเป็นค่าเริ่มต้นใช่หรือไม่?')) return;
      const { week, question } = state.editingTarget;
      const res = await window.QuizAPI.saveCloudQuestionOverride(state.pin, week.id, question.id, null);
      if (res.ok) {
        delete state.cloudQuestionOverrides[question.id];
        closeQuestionEditor();
        renderQuestionsTab();
        showToast('คืนค่าข้อสอบเป็นค่าเริ่มต้นแล้ว');
      } else {
        showToast('คืนค่าไม่สำเร็จ');
      }
    });

    // Weeks status & solution toggles
    el.teacherWeeksList.addEventListener('change', async (e) => {
      const statusSel = e.target.closest('select[data-inst-status]');
      if (statusSel) {
        const weekId = statusSel.dataset.instStatus;
        const status = statusSel.value;
        const patch = { status, isOpen: status === 'open' };
        if (window.QuizAPI.isCloudEnabled()) {
          state.cloudSettings = state.cloudSettings || {};
          state.cloudSettings[weekId] = { ...(state.cloudSettings[weekId] || {}), ...patch };
          const res = await window.QuizAPI.updateCloudWeekSetting(state.pin, weekId, patch);
          showToast(res.ok ? 'อัปเดตสถานะลงฐานข้อมูลแล้ว (มีผลกับทั้งคลาส)' : 'อัปเดตลงฐานข้อมูลไม่สำเร็จ');
        } else {
          window.QuizAPI.saveWeekOverride(weekId, patch);
          showToast('อัปเดตสถานะสัปดาห์แล้ว (โหมดทดสอบ)');
        }
        return;
      }

      const timeInp = e.target.closest('input[data-inst-time]');
      if (timeInp) {
        const weekId = timeInp.dataset.instTime;
        const mins = Math.max(1, Math.min(180, Math.round(Number(timeInp.value) || 15)));
        timeInp.value = String(mins);
        const patch = { timeLimitMinutes: mins };
        if (window.QuizAPI.isCloudEnabled()) {
          state.cloudSettings = state.cloudSettings || {};
          state.cloudSettings[weekId] = { ...(state.cloudSettings[weekId] || {}), ...patch };
          const res = await window.QuizAPI.updateCloudWeekSetting(state.pin, weekId, patch);
          renderWeeksTab();
          renderKpisAndRoster();
          showToast(
            res.ok
              ? `ตั้งเวลาสัปดาห์นี้เป็น ${mins} นาทีแล้ว (มีผลกับทั้งคลาสและสิทธิ์ย้อนหลัง)`
              : 'อัปเดตเวลาลงฐานข้อมูลไม่สำเร็จ'
          );
        } else {
          window.QuizAPI.saveWeekOverride(weekId, patch);
          renderWeeksTab();
          renderKpisAndRoster();
          showToast(`ตั้งเวลาเป็น ${mins} นาทีแล้ว (โหมดทดสอบ)`);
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
          const res = await window.QuizAPI.updateCloudWeekSetting(state.pin, weekId, patch);
          showToast(res.ok ? 'อัปเดตการแสดงเฉลยลงฐานข้อมูลแล้ว' : 'อัปเดตลงฐานข้อมูลไม่สำเร็จ');
        } else {
          window.QuizAPI.saveWeekOverride(weekId, patch);
          showToast('อัปเดตการแสดงเฉลยแล้ว (โหมดทดสอบ)');
        }
      }
    });

    // Roster filters & make-up permission toggle
    el.selectRosterWeek.addEventListener('change', renderKpisAndRoster);
    el.selectRosterProgram.addEventListener('change', renderKpisAndRoster);
    el.selectRosterStatus.addEventListener('change', renderKpisAndRoster);
    el.inputRosterSearch.addEventListener('input', renderKpisAndRoster);

    el.rosterTableBody.addEventListener('click', async (e) => {
      const resetBtn = e.target.closest('button[data-reset-sub]');
      if (resetBtn) {
        const sid = resetBtn.dataset.sid;
        const sname = resetBtn.dataset.sname;
        const wid = resetBtn.dataset.wid;
        const effectiveWeek =
          getEffectiveWeeks().find((w) => w.id === wid) || { weekNumber: '', timeLimitMinutes: 15 };
        const durationMins = effectiveWeek.timeLimitMinutes || 15;

        if (
          !confirm(
            `ต้องการลบผลคะแนนสัปดาห์ที่ ${effectiveWeek.weekNumber} ของ ${sname} (${sid}) และเปิดสิทธิ์ให้ทำใหม่ภายใน ${durationMins} นาที ใช่หรือไม่?`
          )
        ) {
          return;
        }

        resetBtn.disabled = true;
        resetBtn.textContent = 'กำลังลบ...';
        const res = await window.QuizAPI.resetCloudSubmission(
          state.pin,
          sid,
          wid,
          sname,
          durationMins
        );
        if (res.ok) {
          let removedSub = null;
          if (state.cloudSummary && Array.isArray(state.cloudSummary.submissions)) {
            removedSub = state.cloudSummary.submissions.find(
              (s) => s.studentId === sid && s.weekId === wid
            );
            state.cloudSummary.submissions = state.cloudSummary.submissions.filter(
              (s) => !(s.studentId === sid && s.weekId === wid)
            );
          }
          if (removedSub) {
            state.cloudDeletedSubmissions.unshift({
              ...removedSub,
              deletedAt: new Date().toISOString(),
            });
          }
          state.cloudMakeups = state.cloudMakeups.filter(
            (m) => !(m.studentId === sid && m.weekId === wid)
          );
          state.cloudMakeups.push({
            studentId: sid,
            weekId: wid,
            studentName: sname,
            expiresAt: res.expiresAt || new Date(Date.now() + durationMins * 60000).toISOString(),
          });
          renderKpisAndRoster();
          renderRecordsTab();
          showToast(`ลบผลส่งเดิมและเปิดสิทธิ์ทำใหม่ให้ ${sname} (${durationMins} นาที) แล้ว — กด "กู้คืนผลเดิม" ได้ตลอดหากเปลี่ยนใจ`);
        } else {
          resetBtn.disabled = false;
          resetBtn.textContent = `ลบผล / ให้ทำใหม่ (${durationMins} นาที)`;
          showToast('ลบผลส่งไม่สำเร็จ กรุณาลองใหม่');
        }
        return;
      }

      const restoreBtn = e.target.closest('button[data-restore-sub]');
      if (restoreBtn) {
        const sid = restoreBtn.dataset.sid;
        const sname = restoreBtn.dataset.sname;
        const wid = restoreBtn.dataset.wid;
        restoreBtn.disabled = true;
        restoreBtn.textContent = 'กำลังกู้คืน...';

        const res = await window.QuizAPI.restoreCloudSubmission(state.pin, sid, wid);
        if (res.ok && res.restored) {
          state.cloudSummary = state.cloudSummary || { roster: getActiveRoster(), submissions: [] };
          state.cloudSummary.submissions.unshift(res.restored);
          state.cloudDeletedSubmissions = state.cloudDeletedSubmissions.filter(
            (d) => !(d.studentId === sid && d.weekId === wid)
          );
          state.cloudMakeups = state.cloudMakeups.filter(
            (m) => !(m.studentId === sid && m.weekId === wid)
          );
          renderKpisAndRoster();
          renderRecordsTab();
          showToast(`กู้คืนผลคะแนนเดิมของ ${sname} (${res.restored.score}/${res.restored.maxScore}) เรียบร้อยแล้ว`);
        } else {
          restoreBtn.disabled = false;
          showToast('กู้คืนผลคะแนนไม่สำเร็จ');
        }
        return;
      }

      const btn = e.target.closest('button[data-makeup-toggle]');
      if (!btn) return;
      const allow = btn.dataset.makeupToggle === '1';
      const sid = btn.dataset.sid;
      const sname = btn.dataset.sname;
      const wid = btn.dataset.wid;

      const effectiveWeek =
        getEffectiveWeeks().find((w) => w.id === wid) || { timeLimitMinutes: 15 };
      const durationMins = effectiveWeek.timeLimitMinutes || 15;

      btn.disabled = true;
      const res = await window.QuizAPI.toggleCloudMakeup(
        state.pin,
        sid,
        wid,
        sname,
        allow,
        durationMins
      );
      if (res.ok) {
        state.cloudMakeups = state.cloudMakeups.filter(
          (m) => !(m.studentId === sid && m.weekId === wid)
        );
        if (allow) {
          state.cloudMakeups.push({
            studentId: sid,
            weekId: wid,
            studentName: sname,
            expiresAt: res.expiresAt || new Date(Date.now() + durationMins * 60000).toISOString(),
          });
        }
        renderKpisAndRoster();
        showToast(
          allow
            ? `เปิดสิทธิ์ทำย้อนหลังให้ ${sname} (${durationMins} นาที) เรียบร้อยแล้ว`
            : `ยกเลิกสิทธิ์ทำย้อนหลังของ ${sname} แล้ว`
        );
      } else {
        btn.disabled = false;
        showToast('บันทึกสิทธิ์ย้อนหลังไม่สำเร็จ กรุณาลองใหม่');
      }
    });

    el.btnExportGradebookCsv.addEventListener('click', () => {
      const weekId = el.selectRosterWeek.value || 'w01';
      const week = window.QUIZ_BANK.find((w) => w.id === weekId) || window.QUIZ_BANK[0];
      window.QuizAPI.exportClassGradebookCsv(week, getActiveRoster(), getActiveSubmissions());
      showToast(`กำลังดาวน์โหลดใบคะแนนทั้งคลาส สัปดาห์ที่ ${week.weekNumber}...`);
    });

    el.btnExportFullSemesterCsv.addEventListener('click', () => {
      window.QuizAPI.exportFullSemesterCsv(getActiveRoster(), getActiveSubmissions());
      showToast('กำลังดาวน์โหลดใบคะแนนรวมทั้งเทอม (W1–W14)...');
    });

    el.btnExportSubmittedCsv.addEventListener('click', () => {
      const records = getActiveSubmissions();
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
      ];
      const escapeCell = (v) => {
        const s = String(v == null ? '' : v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [
        header.join(','),
        ...records.map((r) =>
          [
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
          ]
            .map(escapeCell)
            .join(',')
        ),
      ];
      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = `SCPY159_Submitted_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('กำลังดาวน์โหลดไฟล์ CSV...');
    });
  }

  function init() {
    updateConnectionBadge();
    bindEvents();
    setTimeout(() => el.inputTeacherPin.focus(), 60);
  }

  init();
})();
