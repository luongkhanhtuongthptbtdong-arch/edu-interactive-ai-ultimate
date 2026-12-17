/* EDU INTERACTIVE — trình phát SCO (SCORM 1.2 / 2004 3rd Edition).
 * Dữ liệu bài học nằm trong window.EDU_SCORM (assets/content.js, sinh lúc đóng gói).
 * Không tải tài nguyên ngoài; mọi nội dung HTML đã được thoát/biên dịch sẵn (KaTeX) khi đóng gói.
 * Lưu ý: đáp án nằm trong gói để chấm ngay trên trình duyệt (như mọi gói SCORM tự chấm),
 * học sinh có kỹ năng kỹ thuật có thể đọc được — không dùng cho bài thi cần bảo mật đề.
 */
(function () {
  'use strict';
  var C = window.EDU_SCORM;
  var app = document.getElementById('app');
  if (!C || !app) return;
  var V2004 = C.version === '2004';
  var LETTERS = 'ABCDEF';

  // ---------------- Lớp giao tiếp LMS (SCORM RTE) ----------------
  function findApi(win) {
    var n = 0;
    while (win && n < 500) {
      try {
        var api = V2004 ? win.API_1484_11 : win.API;
        if (api) return api;
      } catch {
        /* khác origin */
      }
      var parent;
      try {
        parent = win.parent;
      } catch {
        parent = null;
      }
      if (!parent || parent === win) break;
      win = parent;
      n++;
    }
    return null;
  }
  var api = findApi(window);
  if (!api) {
    try {
      if (window.opener) api = findApi(window.opener);
    } catch {
      api = null;
    }
  }
  var K = V2004
    ? { loc: 'cmi.location', susp: 'cmi.suspend_data', entry: 'cmi.entry', mode: 'cmi.mode', time: 'cmi.session_time', exit: 'cmi.exit', name: 'cmi.learner_name' }
    : { loc: 'cmi.core.lesson_location', susp: 'cmi.suspend_data', entry: 'cmi.core.entry', mode: 'cmi.core.lesson_mode', time: 'cmi.core.session_time', exit: 'cmi.core.exit', name: 'cmi.core.student_name' };
  var lms = {
    active: false,
    finished: false,
    init: function () {
      if (!api) return false;
      var r = V2004 ? api.Initialize('') : api.LMSInitialize('');
      this.active = String(r) === 'true';
      return this.active;
    },
    get: function (k) {
      if (!this.active) return '';
      var v = V2004 ? api.GetValue(k) : api.LMSGetValue(k);
      return v === null || v === undefined ? '' : String(v);
    },
    set: function (k, v) {
      if (!this.active) return false;
      var r = V2004 ? api.SetValue(k, String(v)) : api.LMSSetValue(k, String(v));
      return String(r) === 'true';
    },
    commit: function () {
      if (!this.active) return false;
      return String(V2004 ? api.Commit('') : api.LMSCommit('')) === 'true';
    },
    finish: function () {
      if (!this.active || this.finished) return;
      this.finished = true;
      if (V2004) api.Terminate('');
      else api.LMSFinish('');
    },
  };

  // ---------------- Trạng thái ----------------
  var startedAt = Date.now();
  var state = { v: 1, slide: 0, seen: [], answers: {}, submitted: false, result: null };
  var review = false;
  var connected = lms.init();
  if (connected) {
    var mode = lms.get(K.mode);
    review = mode === 'review' || mode === 'browse';
    try {
      var saved = lms.get(K.susp);
      if (saved) {
        var parsed = JSON.parse(saved);
        if (parsed && parsed.v === 1) state = parsed;
      }
    } catch {
      /* dữ liệu cũ hỏng: bắt đầu lại */
    }
    var loc = parseInt(lms.get(K.loc), 10);
    if (!isNaN(loc) && loc >= 0 && loc < C.slides.length) state.slide = loc;
    if (!review) {
      if (V2004) {
        var cs = lms.get('cmi.completion_status');
        if (cs !== 'completed') lms.set('cmi.completion_status', 'incomplete');
      } else {
        var ls = lms.get('cmi.core.lesson_status');
        if (ls === 'not attempted' || ls === '') lms.set('cmi.core.lesson_status', 'incomplete');
      }
      lms.commit();
    }
  }

  function saveProgress() {
    if (!connected || review) return;
    lms.set(K.loc, String(state.slide));
    var data = JSON.stringify(state);
    // SCORM 1.2 giới hạn suspend_data 4096 ký tự; 2004: 64000.
    var limit = V2004 ? 64000 : 4096;
    if (data.length > limit) data = JSON.stringify({ v: 1, slide: state.slide, seen: state.seen, answers: {}, submitted: state.submitted, result: state.result });
    if (data.length <= limit) lms.set(K.susp, data);
    lms.commit();
  }

  function allSeen() {
    for (var i = 0; i < C.slides.length; i++) if (state.seen.indexOf(i) < 0) return false;
    return true;
  }

  function reportCompletionWithoutQuiz() {
    if (!connected || review || C.quiz || !allSeen()) return;
    if (V2004) lms.set('cmi.completion_status', 'completed');
    else lms.set('cmi.core.lesson_status', 'completed');
  }

  // ---------------- Tiện ích ----------------
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        if (k === 'html') e.innerHTML = attrs[k];
        else if (k === 'text') e.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
        else e.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) {
      if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }
  function fmt(n) {
    return String(Math.round(n * 100) / 100).replace('.', ',');
  }
  function normalize(s) {
    return String(s).normalize('NFC').replace(/\$/g, '').replace(/\s+/g, ' ').trim().replace(/[.;]+$/, '').trim().toLowerCase();
  }
  function parseNumber(s) {
    var t = normalize(s).replace(/\s/g, '').replace(/\u2212/g, '-');
    var frac = /^(-?\d+(?:[.,]\d+)?)\/(-?\d+(?:[.,]\d+)?)$/.exec(t);
    if (frac) {
      var b = Number(frac[2].replace(',', '.'));
      return b === 0 ? null : Number(frac[1].replace(',', '.')) / b;
    }
    if (!/^[-+]?\d+(?:[.,]\d+)?$/.test(t)) return null;
    return Number(t.replace(',', '.'));
  }
  function matches(given, expected) {
    var a = parseNumber(given);
    var b = parseNumber(expected);
    if (a !== null && b !== null) return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
    var g = normalize(given).replace(/\s/g, '');
    return g.length > 0 && g === normalize(expected).replace(/\s/g, '');
  }
  function ladder(correct, total) {
    if (total === 4) return [0, 0.1, 0.25, 0.5, 1][correct] || 0;
    return total > 0 ? correct / total : 0;
  }

  /** Chấm một câu: trả về tỉ lệ 0..1 (giống packages/ai-engine/src/grading.ts). */
  function grade(q, a) {
    var k = q.key;
    var i;
    var c = 0;
    if (!a) return 0;
    switch (q.type) {
      case 'mcq':
        return a.choice === k.answer ? 1 : 0;
      case 'true_false':
        for (i = 0; i < k.values.length; i++) if (a.values && a.values[i] === k.values[i]) c++;
        return ladder(c, k.values.length);
      case 'short_answer':
        return matches(a.text || '', k.answer) ? 1 : 0;
      case 'fill_blank':
        for (i = 0; i < k.answers.length; i++) if (matches((a.blanks && a.blanks[i]) || '', k.answers[i])) c++;
        return c / k.answers.length;
      case 'matching':
        for (i = 0; i < k.order.length; i++) if (a.map && a.map[i] !== null && a.map[i] !== undefined && k.order[a.map[i]] === i) c++;
        return c / k.order.length;
    }
    return 0;
  }
  function responseText(q, a) {
    if (!a) return '';
    switch (q.type) {
      case 'mcq':
        return a.choice >= 0 ? LETTERS[a.choice] : '';
      case 'true_false':
        return (a.values || []).map(function (v, i) { return 'abcdef'[i] + ':' + (v === true ? 'D' : v === false ? 'S' : '-'); }).join(',');
      case 'short_answer':
        return a.text || '';
      case 'fill_blank':
        return (a.blanks || []).join(' | ');
      case 'matching':
        return (a.map || []).map(function (v, i) { return i + 1 + '-' + (v === null || v === undefined ? '?' : LETTERS[v]); }).join(',');
    }
    return '';
  }

  // ---------------- Giao diện ----------------
  var hasSlides = C.slides.length > 0;
  var view = hasSlides ? 'slides' : 'quiz';
  if (C.quiz && state.submitted) view = 'quiz';

  function header() {
    var status = connected ? (review ? 'Chế độ xem lại (không ghi kết quả)' : 'Đang ghi kết quả vào hệ thống học tập (LMS)') : 'Xem thử: không tìm thấy LMS — kết quả KHÔNG được ghi';
    return el('header', { class: 'hd' }, [
      el('div', { class: 'brand', text: 'EDU' }),
      el('div', { class: 'ttl' }, [el('div', { class: 't', text: C.title }), el('div', { class: 'st' + (connected ? '' : ' warn'), 'data-testid': 'lms-status', text: status })]),
      hasSlides && C.quiz
        ? el('nav', { class: 'tabs' }, [
            el('button', { class: view === 'slides' ? 'on' : '', onclick: function () { view = 'slides'; render(); } }, ['Bài học']),
            el('button', { class: view === 'quiz' ? 'on' : '', onclick: function () { view = 'quiz'; render(); } }, [C.quiz.title]),
          ])
        : null,
    ]);
  }

  function fitSlide(stage) {
    var s = stage.firstChild;
    if (s) s.style.transform = 'scale(' + stage.clientWidth / 1920 + ')';
  }

  function slidesView() {
    var i = state.slide;
    if (state.seen.indexOf(i) < 0) state.seen.push(i);
    reportCompletionWithoutQuiz();
    saveProgress();
    var stage = el('div', { class: 'stage', html: C.slides[i].html, 'aria-label': 'Slide ' + (i + 1) });
    var prev = el('button', { class: 'btn', onclick: function () { state.slide--; render(); } }, ['‹ Trước']);
    var next = el('button', { class: 'btn primary', onclick: function () { state.slide++; render(); } }, ['Tiếp ›']);
    if (i === 0) prev.disabled = true;
    if (i === C.slides.length - 1) next.disabled = true;
    var nav = el('div', { class: 'nav' }, [prev, el('span', { class: 'cnt', 'data-testid': 'slide-count', text: i + 1 + ' / ' + C.slides.length }), next]);
    if (i === C.slides.length - 1 && C.quiz) nav.appendChild(el('button', { class: 'btn accent', onclick: function () { view = 'quiz'; render(); } }, ['Làm bài kiểm tra']));
    if (!C.quiz && allSeen()) nav.appendChild(el('span', { class: 'done', text: '✓ Đã xem hết bài học' }));
    setTimeout(function () { fitSlide(stage); }, 0);
    return el('main', { class: 'slides' }, [stage, nav]);
  }

  function setAnswer(qi, a) {
    state.answers[qi] = a;
    saveProgress();
  }

  function questionCard(q, qi, locked, showResult) {
    var a = state.answers[qi];
    var card = el('section', { class: 'q', 'aria-label': 'Câu ' + (qi + 1) });
    card.appendChild(el('div', { class: 'qh' }, [el('b', { text: 'Câu ' + (qi + 1) }), el('span', { class: 'pts', text: fmt(q.points) + ' điểm' })]));
    card.appendChild(el('div', { class: 'stem', html: q.html.stem }));
    var i;
    if (q.type === 'mcq') {
      var list = el('div', { class: 'opts', role: 'radiogroup' });
      q.html.options.forEach(function (o, oi) {
        var id = 'q' + qi + 'o' + oi;
        var input = el('input', { type: 'radio', name: 'q' + qi, id: id });
        input.checked = !!a && a.choice === oi;
        input.disabled = locked;
        input.addEventListener('change', function () { setAnswer(qi, { choice: oi }); });
        list.appendChild(el('label', { class: 'opt', for: id }, [input, el('b', { text: LETTERS[oi] + '.' }), el('span', { html: o })]));
      });
      card.appendChild(list);
    } else if (q.type === 'true_false') {
      var tbl = el('div', { class: 'tf' });
      q.html.statements.forEach(function (s, si) {
        var row = el('div', { class: 'tfr' }, [el('div', { class: 'tfs' }, [el('b', { text: 'abcdef'[si] + ') ' }), el('span', { html: s })])]);
        [true, false].forEach(function (v) {
          var id = 'q' + qi + 's' + si + (v ? 't' : 'f');
          var input = el('input', { type: 'radio', name: 'q' + qi + 's' + si, id: id });
          input.checked = !!a && a.values && a.values[si] === v;
          input.disabled = locked;
          input.addEventListener('change', function () {
            var cur = state.answers[qi] && state.answers[qi].values ? state.answers[qi].values.slice() : q.html.statements.map(function () { return null; });
            cur[si] = v;
            setAnswer(qi, { values: cur });
          });
          row.appendChild(el('label', { class: 'tfo', for: id }, [input, v ? 'Đúng' : 'Sai']));
        });
        tbl.appendChild(row);
      });
      card.appendChild(tbl);
    } else if (q.type === 'short_answer') {
      var inp = el('input', { type: 'text', class: 'txt', maxlength: '200', 'aria-label': 'Câu trả lời câu ' + (qi + 1) });
      inp.value = (a && a.text) || '';
      inp.disabled = locked;
      inp.addEventListener('input', function () { setAnswer(qi, { text: inp.value }); });
      card.appendChild(inp);
    } else if (q.type === 'fill_blank') {
      for (i = 0; i < q.html.blanks; i++) {
        (function (bi) {
          var b = el('input', { type: 'text', class: 'txt', maxlength: '200', 'aria-label': 'Câu ' + (qi + 1) + ' chỗ trống ' + (bi + 1) });
          b.value = (a && a.blanks && a.blanks[bi]) || '';
          b.disabled = locked;
          b.addEventListener('input', function () {
            var cur = state.answers[qi] && state.answers[qi].blanks ? state.answers[qi].blanks.slice() : [];
            for (var k = 0; k < q.html.blanks; k++) if (cur[k] === undefined) cur[k] = '';
            cur[bi] = b.value;
            setAnswer(qi, { blanks: cur });
          });
          card.appendChild(el('label', { class: 'blank' }, ['(' + (bi + 1) + ') ', b]));
        })(i);
      }
    } else if (q.type === 'matching') {
      var right = el('ol', { class: 'right' });
      q.html.right.forEach(function (r, ri) { right.appendChild(el('li', {}, [el('b', { text: LETTERS[ri] + '. ' }), el('span', { html: r })])); });
      card.appendChild(right);
      q.html.left.forEach(function (l, li) {
        var sel = el('select', { 'aria-label': 'Câu ' + (qi + 1) + ' ghép mục ' + (li + 1) });
        sel.appendChild(el('option', { value: '' }, ['—']));
        q.html.right.forEach(function (_, ri) { sel.appendChild(el('option', { value: String(ri) }, [LETTERS[ri]])); });
        sel.value = a && a.map && a.map[li] !== null && a.map[li] !== undefined ? String(a.map[li]) : '';
        sel.disabled = locked;
        sel.addEventListener('change', function () {
          var cur = state.answers[qi] && state.answers[qi].map ? state.answers[qi].map.slice() : q.html.left.map(function () { return null; });
          cur[li] = sel.value === '' ? null : Number(sel.value);
          setAnswer(qi, { map: cur });
        });
        card.appendChild(el('label', { class: 'match' }, [el('span', {}, [el('b', { text: li + 1 + '. ' }), el('span', { html: l })]), sel]));
      });
    }
    if (showResult) {
      var r = grade(q, a);
      var ok = r >= 1 - 1e-9;
      var fb = el('div', { class: 'fb ' + (ok ? 'ok' : r > 0 ? 'part' : 'bad'), 'data-testid': 'feedback' }, [
        el('b', { text: (ok ? 'Đúng' : r > 0 ? 'Đúng một phần' : 'Chưa đúng') + ' · ' + fmt(r * q.points) + '/' + fmt(q.points) + ' điểm' }),
      ]);
      if (C.quiz.showAnswers) {
        fb.appendChild(el('div', {}, [el('b', { text: 'Đáp án: ' }), el('span', { html: q.answerHtml })]));
        if (q.explanationHtml) fb.appendChild(el('div', {}, [el('b', { text: 'Giải thích: ' }), el('span', { html: q.explanationHtml })]));
      }
      card.appendChild(fb);
    }
    return card;
  }

  function submit() {
    var qs = C.quiz.questions;
    var unanswered = qs.filter(function (q, i) { return !responseText(q, state.answers[i]); }).length;
    if (unanswered && !window.confirm('Còn ' + unanswered + ' câu chưa trả lời. Vẫn nộp bài?')) return;
    var total = 0;
    var got = 0;
    qs.forEach(function (q, i) {
      total += q.points;
      got += grade(q, state.answers[i]) * q.points;
    });
    var percent = total > 0 ? Math.round((got / total) * 10000) / 100 : 0;
    var passed = percent >= C.quiz.passPercent;
    state.submitted = true;
    state.result = { score: Math.round(got * 1000) / 1000, total: total, percent: percent, passed: passed };
    if (connected && !review) {
      if (V2004) {
        lms.set('cmi.score.min', '0');
        lms.set('cmi.score.max', '100');
        lms.set('cmi.score.raw', String(percent));
        lms.set('cmi.score.scaled', String(Math.round(percent * 100) / 10000));
        lms.set('cmi.success_status', passed ? 'passed' : 'failed');
        lms.set('cmi.completion_status', 'completed');
      } else {
        lms.set('cmi.core.score.min', '0');
        lms.set('cmi.core.score.max', '100');
        lms.set('cmi.core.score.raw', String(percent));
        lms.set('cmi.core.lesson_status', passed ? 'passed' : 'failed');
      }
      // Ghi từng câu (interactions) để LMS báo cáo chi tiết.
      var base = V2004 ? 0 : parseInt(lms.get('cmi.interactions._count'), 10) || 0;
      qs.forEach(function (q, i) {
        var n = 'cmi.interactions.' + (base + i) + '.';
        var r = grade(q, state.answers[i]);
        lms.set(n + 'id', 'q' + (i + 1));
        lms.set(n + 'type', V2004 ? 'other' : 'fill-in');
        lms.set(n + (V2004 ? 'learner_response' : 'student_response'), responseText(q, state.answers[i]).slice(0, V2004 ? 4000 : 250));
        lms.set(n + 'result', r >= 1 - 1e-9 ? 'correct' : V2004 ? 'incorrect' : 'wrong');
        lms.set(n + 'weighting', String(q.points));
      });
    }
    saveProgress();
    render();
  }

  function quizView() {
    var Q = C.quiz;
    var locked = state.submitted || review;
    var main = el('main', { class: 'quiz' }, [el('h2', { text: Q.title }), el('p', { class: 'muted', text: 'Cần đạt ' + Q.passPercent + '% số điểm. ' + Q.questions.length + ' câu.' })]);
    if (state.result) {
      var r = state.result;
      main.appendChild(
        el('div', { class: 'res ' + (r.passed ? 'ok' : 'bad'), 'data-testid': 'result' }, [
          el('div', { class: 'big', text: fmt(r.percent) + '%' }),
          el('div', { text: (r.passed ? 'ĐẠT' : 'CHƯA ĐẠT') + ' · ' + fmt(r.score) + '/' + fmt(r.total) + ' điểm' }),
        ]),
      );
    }
    Q.questions.forEach(function (q, i) { main.appendChild(questionCard(q, i, locked, state.submitted)); });
    if (!review) {
      if (!state.submitted) main.appendChild(el('button', { class: 'btn accent big', onclick: submit }, ['Nộp bài']));
      else if (Q.allowRetry)
        main.appendChild(
          el('button', { class: 'btn', onclick: function () { state.submitted = false; state.answers = {}; saveProgress(); render(); } }, ['Làm lại']),
        );
    }
    return main;
  }

  function render() {
    app.innerHTML = '';
    app.appendChild(header());
    app.appendChild(view === 'slides' && hasSlides ? slidesView() : quizView());
    window.scrollTo(0, 0);
  }

  window.addEventListener('resize', function () {
    var st = document.querySelector('.stage');
    if (st) fitSlide(st);
  });
  document.addEventListener('keydown', function (e) {
    if (view !== 'slides' || e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if ((e.key === 'ArrowRight' || e.key === 'PageDown') && state.slide < C.slides.length - 1) { state.slide++; render(); }
    if ((e.key === 'ArrowLeft' || e.key === 'PageUp') && state.slide > 0) { state.slide--; render(); }
  });

  var exited = false;
  function exit() {
    if (exited || !connected) return;
    exited = true;
    var secs = (Date.now() - startedAt) / 1000;
    if (!review) {
      var done = C.quiz ? state.submitted : allSeen();
      if (V2004) {
        var h = Math.floor(secs / 3600);
        var m = Math.floor((secs % 3600) / 60);
        lms.set(K.time, 'PT' + h + 'H' + m + 'M' + (Math.round((secs % 60) * 100) / 100) + 'S');
        lms.set(K.exit, done ? 'normal' : 'suspend');
      } else {
        var pad = function (x, w) { x = String(x); while (x.length < w) x = '0' + x; return x; };
        var cs = Math.floor((secs % 60) * 100) / 100;
        var ss = Math.floor(cs);
        lms.set(K.time, pad(Math.min(9999, Math.floor(secs / 3600)), 4) + ':' + pad(Math.floor((secs % 3600) / 60), 2) + ':' + pad(ss, 2) + '.' + pad(Math.round((cs - ss) * 100), 2));
        lms.set(K.exit, done ? '' : 'suspend');
      }
      saveProgress();
    }
    lms.commit();
    lms.finish();
  }
  window.addEventListener('pagehide', exit);
  window.addEventListener('beforeunload', exit);
  window.EDU_SCORM_EXIT = exit;

  render();
})();
