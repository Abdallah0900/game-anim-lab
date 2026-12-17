/*!
 * AnimLab 1.0 — أدوات أنيميشن للشخصيات في الألعاب
 * ---------------------------------------------------------------------------
 * ملف واحد، بدون أي مكتبات. بيشتغل في المتصفح (window.AnimLab) وفي نود.
 *
 * فيه ثلاث أدوات أساسية:
 *   1) easing  — دوال التسهيل (linear / ease / overshoot ...).
 *   2) squashStretch — يحوّل "مقدار الانضغاط أو التمدد" إلى مقياسين sx و sy
 *      مع الحفاظ على الحجم (لما الجسم ينضغط يقصر ويبقى أعرض).
 *   3) Timeline — خط زمني بمفاتيح (keyframes)، كل مفتاح ليه توقيت ودالة تسهيل،
 *      وبتسأله عن قيمة أي لحظة بـ at(t).
 * وكمان helpers صغيرة: impact (ارتطام) و followThrough (تأخير الحركة الثانوية)
 * و clamp/lerp/mapRange.
 *
 * طريقة الاستخدام في أي لعبة:
 *
 *   const tl = new AnimLab.Timeline({ duration: 0.9 })  // 0.9 ثانية
 *     .key(0, 0)                          // على الأرض
 *     .key(0.25, 1, 'easeOutCubic')       // في الهوا
 *     .key(1, 0, 'easeInCubic');          // رجع للأرض
 *
 *   function update(dt) {
 *     time += dt;
 *     const t = (time % tl.duration) / tl.duration;  // 0..1
 *     const up = tl.at(t * tl.duration);             // ارتفاع القفزة
 *     const sq = AnimLab.impact(time - landTime, { depth: 0.28, decay: 5, bounce: 6 });
 *     const { sx, sy } = AnimLab.squashStretch({ squash: sq });
 *     drawCharacter({ y: -up * 120, sx, sy });
 *   }
 * ---------------------------------------------------------------------------
 */
(function (global) {
  "use strict";

  /* ----------------------------- أدوات صغيرة ----------------------------- */

  // يخلي الرقم محصور بين حدين.
  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  // تدريج خطي بين قيمتين. t من 0 لـ 1.
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // يحوّل رقم من نطاق لنطاق تاني، مع قص القيمة على الحدود.
  function mapRange(v, inMin, inMax, outMin, outMax) {
    return lerp(outMin, outMax, clamp((v - inMin) / (inMax - inMin), 0, 1));
  }

  /* --------------------------- دوال التسهيل ----------------------------- */

  const easing = {
    // سرعة ثابتة: مفيش أي نعومة. ده اللي بيبان "خشبي".
    linear: (t) => t,

    easeInQuad: (t) => t * t,
    easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
    easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),

    easeInCubic: (t) => t * t * t,
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    easeInOutCubic: (t) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,

    // ناعم في البداية والنهاية: مناسب لقوس القفزة.
    easeInOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,

    // بيعدّي الهدف ويرجع: ده الـ overshoot.
    easeOutBack: (t) => {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },

    // نطة زنبركية بعد ما يوصل.
    easeOutElastic: (t) => {
      const c4 = (2 * Math.PI) / 3;
      return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    },

    // ارتداد زي كورة بتنط على الأرض.
    easeOutBounce: (t) => {
      const n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
  };

  /* ------------------------ الانضغاط والتمدد ---------------------------- */

  /**
   * squashStretch — بيحوّل مقدار الانضغاط/التمدد لمقياسين.
   *
   * stretch: مقدار التمدد (0 = مفيش). التمدد بيطوّل الجسم ويضيّقه.
   * squash : مقدار الانضغاط (0 = مفيش). الانضغاط بيقصّر الجسم ويعرّضه.
   * volume : قد إيه نحافظ على الحجم. 1 = حجم ثابت تمامًا، 0 = مفيش تعويض.
   *
   * بيرجّع { sx, sy } تحطهم في ctx.scale أو في transform الشخصية.
   */
  function squashStretch(opt) {
    opt = opt || {};
    const stretch = opt.stretch || 0;
    const squash = opt.squash || 0;
    const volume = opt.volume == null ? 0.85 : opt.volume;
    const sy = 1 + stretch - squash;
    const sx = 1 - stretch * volume + squash * volume;
    return { sx: sx, sy: sy };
  }

  /**
   * stretchFromSpeed — التمدد الطبيعي من سرعة الجسم.
   * كل ما يتحرك أسرع (في الهوا مثلًا) كل ما يتمدد أكتر، بحد أقصى amount.
   */
  function stretchFromSpeed(speed, opt) {
    opt = opt || {};
    const maxSpeed = opt.maxSpeed || 1;
    const amount = opt.amount == null ? 0.18 : opt.amount;
    return clamp(Math.abs(speed) / maxSpeed, 0, 1) * amount;
  }

  /**
   * impact — انضغاط الارتطام بعد ثانية u من لحظة اللمس.
   *
   * depth  : قد إيه ينضغط في أقصى لحظة.
   * decay  : سرعة رجوعه لطبيعته (أكبر = أسرع).
   * bounce : لو أكبر من صفر، بيعدّي الطبيعي ويتمدد شوية وبعدين يستقر (زنبرك).
   *
   * بيرجّع رقم موجب = انضغاط، سالب = تمدد بعد الارتداد.
   */
  function impact(u, opt) {
    opt = opt || {};
    const depth = opt.depth == null ? 0.28 : opt.depth;
    const decay = opt.decay == null ? 5 : opt.decay;
    const bounce = opt.bounce == null ? 0 : opt.bounce;
    if (u < 0) return 0;
    const v = Math.exp(-decay * u) * Math.cos(bounce * u);
    return clamp(v, -0.7, 1) * depth;
  }

  /**
   * followThrough — تأخير الحركة الثانوية (الشعر، الديل، الإيشارب).
   * بترجّع تأخير زمني بسيط: الشعر بيوصل بعد الجسم بشوية.
   */
  function followThrough(lag) {
    return lag == null ? 0.05 : lag;
  }

  /* ---------------------------- الخط الزمني ----------------------------- */

  /**
   * Timeline — خط زمني بمفاتيح.
   *
   *   const tl = new Timeline({ duration: 2.6 })
   *     .key(0,    0)
   *     .key(0.57, 1, 'easeOutCubic')   // أول مفتاح بعد الصفر هو اللي بيحدد التسهيل
   *     .key(1.82, 0, 'easeInCubic');
   *
   *   tl.at(1.0);        // القيمة في الثانية 1.0
   *   tl.at(3.0, true);  // نفس الحاجة بس بتلف (loop) على المدة
   *
   * كل مفتاح: (وقت بالثواني، قيمة، اسم دالة التسهيل للجزء اللي بعده).
   */
  class Timeline {
    constructor(opt) {
      opt = opt || {};
      this.duration = opt.duration || 1;
      this.keys = [];
      this.loop = opt.loop !== false;
    }

    // بيضيف مفتاح. بيرجّع نفس الخط عشان تقدر تسلسل.
    key(time, value, ease) {
      this.keys.push({ time: time, value: value, ease: ease || "linear" });
      this.keys.sort((a, b) => a.time - b.time);
      return this;
    }

    // قيمة الخط في لحظة زمنية معينة.
    at(time, loop) {
      const keys = this.keys;
      if (!keys.length) return 0;
      const useLoop = loop == null ? this.loop : loop;
      if (useLoop && this.duration > 0) {
        time = ((time % this.duration) + this.duration) % this.duration;
      }
      if (time <= keys[0].time) return keys[0].value;
      const last = keys[keys.length - 1];
      if (time >= last.time) return last.value;

      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i], b = keys[i + 1];
        if (time >= a.time && time <= b.time) {
          const span = b.time - a.time || 1;
          const p = clamp((time - a.time) / span, 0, 1);
          const fn = easing[a.ease] || easing.linear;
          return lerp(a.value, b.value, fn(p));
        }
      }
      return last.value;
    }
  }

  /* ------------------------------ التصدير ------------------------------- */

  const AnimLab = {
    clamp: clamp,
    lerp: lerp,
    mapRange: mapRange,
    easing: easing,
    squashStretch: squashStretch,
    stretchFromSpeed: stretchFromSpeed,
    impact: impact,
    followThrough: followThrough,
    Timeline: Timeline,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = AnimLab;
  global.AnimLab = AnimLab;
})(typeof window !== "undefined" ? window : globalThis);
