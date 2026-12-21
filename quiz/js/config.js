/**
 * การตั้งค่าระบบ SCPY159 Weekly Quiz
 * อาจารย์สามารถแก้ไขค่าด้านล่างได้โดยตรง
 */
window.QUIZ_CONFIG = {
  courseCode: 'SCPY159',
  courseName: 'ฟิสิกส์สำหรับวิทยาศาสตร์สุขภาพ',

  /**
   * วาง URL ของ Google Apps Script Web App ที่นี่เมื่อพร้อมเก็บคะแนนจริงลง Google Sheets
   * หากเว้นว่าง ('') ระบบจะทำงานใน "โหมดทดสอบ (Local Demo)" โดยเก็บคะแนนในเบราว์เซอร์และ Export CSV ได้
   * ตัวอย่าง: 'https://script.google.com/macros/s/AKfycb.../exec'
   */
  appsScriptUrl: 'https://script.google.com/macros/s/AKfycbwYpHO188hG1ADv8vilCIfc029uX2fE2BrnUESTsLk0zXROHUk2eJZCEaxv1-lyLoVzYg/exec',

  /**
   * รหัสผ่านสำหรับเปิด "โหมดอาจารย์" ที่มุมขวาล่างของหน้าเว็บ
   */
  instructorPin: '1590',

  /**
   * บังคับตรวจสอบรหัสนักศึกษากับรายชื่อลงทะเบียนใน js/roster.js
   * เมื่อเป็น true และมีรายชื่อใน roster.js นักศึกษาพิมพ์แค่รหัส 7 หลัก ระบบจะดึงชื่อ-คณะ-สาขาให้อัตโนมัติ
   */
  requireRoster: true,

  /**
   * รูปแบบรหัสนักศึกษาที่ยอมรับ (รหัสมหิดล 7 หลัก)
   */
  studentIdRegex: /^\d{7}$/,
  studentIdErrorText: 'กรุณากรอกรหัสนักศึกษา 7 หลัก (เช่น 6808045)',

  /**
   * ค่าความคลาดเคลื่อนที่ยอมรับได้สำหรับโจทย์คำนวณ (%)
   */
  defaultNumericTolerancePct: 2.0,
};
