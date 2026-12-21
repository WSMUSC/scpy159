/**
 * Seeded PRNG สำหรับสุ่มตัวเลขโจทย์คำนวณและสลับลำดับตัวเลือกตามรหัสนักศึกษา + สัปดาห์
 * ทำให้นักศึกษา 200 คนได้ชุดตัวเลขไม่ซ้ำกัน แต่ถ้าคนเดิมรีเฟรชหน้าจะยังได้ชุดเดิม
 */
window.QuizRNG = (function () {
  function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function create(seedText) {
    const rand = mulberry32(hashString(String(seedText)));
    return {
      next: rand,
      int(min, max) {
        return Math.floor(rand() * (max - min + 1)) + min;
      },
      step(min, max, step) {
        const count = Math.floor((max - min) / step + 1e-9);
        const idx = Math.floor(rand() * (count + 1));
        return Number((min + idx * step).toFixed(4));
      },
      pick(arr) {
        return arr[Math.floor(rand() * arr.length)];
      },
      shuffle(arr) {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      },
    };
  }

  function round(value, decimals = 2) {
    const factor = Math.pow(10, decimals);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function isNumericClose(userVal, expectedVal, tolerancePct = 2.0, absMinTolerance = 0.02) {
    if (!Number.isFinite(userVal)) return false;
    const diff = Math.abs(userVal - expectedVal);
    const pctTol = Math.abs(expectedVal) * (tolerancePct / 100);
    const tol = Math.max(pctTol, absMinTolerance);
    return diff <= tol;
  }

  function shortCode(seedText) {
    return hashString(seedText).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  }

  return { create, round, isNumericClose, shortCode };
})();
