/**
 * ตัวควบคุมหน้าอาจารย์ (teacher.html) — SCPY159 Weekly Quiz
 */
(function () {
  const state = {
    unlocked: false,
    pin: '',
    cloudSettings: null,
    cloudSummary: null,
  };

  const el = {
    connectionBadge: document.getElementById('connectionBadge'),
    teacherGate: document.getElementById('teacherGate'),
    teacherPinForm: document.getElementById('teacherPinForm'),
    inputTeacherPin: document.getElementById('inputTeacherPin'),
    teacherPinError: document.getElementById('teacherPinError'),
    teacherDashboard: document.getElementById('teacherDashboard'),

    lastSyncText: document.getElementById('lastSyncText'),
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
    rosterTotalCount: document.getElementById('rosterTotalCount'),
    recordTotalCount: document.getElementById('recordTotalCount'),

    selectRosterWeek: document.getElementById('selectRosterWeek'),
    selectRosterProgram: document.getElementById('selectRosterProgram'),
    selectRosterStatus: document.getElementById('selectRosterStatus'),
    inputRosterSearch: document.getElementById('inputRosterSearch'),
    btnExportGradebookCsv: document.getElementById('btnExportGradebookCsv'),
    rosterTableBody: document.getElementById('rosterTableBody'),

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
      return {
        ...w,
        status,
        isOpen: status === 'open',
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
      el.rosterTableBody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#64748b;">ไม่พบรายชื่อตามเงื่อนไขที่เลือก</td></tr>`;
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
              <td class="mono-subtle">${sub ? escapeHtml(formatThaiDateTime(sub.submittedAt)) : '-'}</td>
            </tr>
          `;
        })
        .join('');
    }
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

  function renderAll() {
    renderWeeksTab();
    renderKpisAndRoster();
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

    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('tabWeeks').classList.toggle('hidden', tab !== 'weeks');
        document.getElementById('tabRoster').classList.toggle('hidden', tab !== 'roster');
        document.getElementById('tabRecords').classList.toggle('hidden', tab !== 'records');
      });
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

    // Roster filters
    el.selectRosterWeek.addEventListener('change', renderKpisAndRoster);
    el.selectRosterProgram.addEventListener('change', renderKpisAndRoster);
    el.selectRosterStatus.addEventListener('change', renderKpisAndRoster);
    el.inputRosterSearch.addEventListener('input', renderKpisAndRoster);

    el.btnExportGradebookCsv.addEventListener('click', () => {
      const weekId = el.selectRosterWeek.value || 'w01';
      const week = window.QUIZ_BANK.find((w) => w.id === weekId) || window.QUIZ_BANK[0];
      window.QuizAPI.exportClassGradebookCsv(week, getActiveRoster(), getActiveSubmissions());
      showToast(`กำลังดาวน์โหลดใบคะแนนทั้งคลาส สัปดาห์ที่ ${week.weekNumber}...`);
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
