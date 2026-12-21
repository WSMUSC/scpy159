/**
 * รายชื่อนักศึกษาสำรองสำหรับโหมดทดสอบในเครื่อง (Local Demo)
 *
 * หมายเหตุเรื่องความเป็นส่วนตัว (PDPA):
 * - เมื่อเชื่อมต่อ Google Sheets แล้ว ระบบจะตรวจสอบรายชื่อจากแท็บ `Roster` ใน Google Sheets โดยอัตโนมัติ
 * - ไฟล์นี้จึงเว้นว่างไว้เพื่อความปลอดภัย ไม่ให้มีรายชื่อนักศึกษาอยู่ใน GitHub สาธารณะ
 * - ไฟล์รายชื่อสำหรับนำเข้า Google Sheets อยู่ที่ google-apps-script/roster_2568_sample.tsv (ไม่ถูกอัปโหลดขึ้น Git)
 */
window.STUDENT_ROSTER = (function () {
  const semesterLabel = '2568';
  const RAW_ROSTER_TSV = ``;

  function shortenProgram(fullProgram) {
    return String(fullProgram || '')
      .replace(/^วิทยาศาสตรบัณฑิต\s*สาขาวิชา/, '')
      .trim();
  }

  const list = [];
  const byId = new Map();

  RAW_ROSTER_TSV.trim()
    .split(/\r?\n/)
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const cols = trimmed.split('\t').map((c) => c.trim());
      if (cols.length < 3 || cols[0] === 'ลำดับ') return;

      const order = Number(cols[0]) || list.length + 1;
      const studentId = cols[1];
      const studentName = cols[2];
      const year = cols[3] || '';
      const faculty = cols[4] || '';
      const program = cols[5] || '';
      const programShort = shortenProgram(program);

      const student = {
        order,
        studentId,
        studentName,
        year,
        faculty,
        program,
        programShort,
      };
      list.push(student);
      byId.set(studentId, student);
    });

  const programCounts = {};
  list.forEach((s) => {
    const key = s.programShort || s.faculty || 'อื่นๆ';
    programCounts[key] = (programCounts[key] || 0) + 1;
  });

  return {
    semesterLabel,
    total: list.length,
    list,
    programCounts,
    hasRoster() {
      return list.length > 0;
    },
    findById(studentId) {
      return byId.get(String(studentId || '').trim()) || null;
    },
  };
})();
