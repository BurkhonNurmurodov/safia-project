// A guide's feedback form — its LAST section, the same in every guide
// (2026-12-21, the operator: «at the end of each guide website, we should let
// readers to leave feedback if they wanna suggest or saw some errors, and
// rating out of 5 star»; plain feedback — «Fikr», the first and default
// kind — added the same day: «shunchaki feedback ham bera olishi kk»).
//
// ONE block for all the guides, put into each document as it is opened
// (`withFeedback`, pages/EducationGuide.jsx) — never copied into a guide.html.
// It sits between the guide's <main> and its footer, outside what the guide
// redraws on a language change, and wears the guide's own tokens (--bg2,
// --card, --ink, --mut, --pink, --line, --hd, --bd), so it follows the theme
// by itself.
//
// The frame never calls the API: the form is handed to the page around it —
// `{source: 'safia-guide', feedback: {id, rating, kind, text, lang}}` — which
// sends it with the reader's session and answers on the messages it already
// posts (`{source: 'ims', lang, theme, fb: {rating}, fbDone: {id, ok}}`).
// Its language is the one those messages carry, like the guide's.
//
// The record: docs/education.md, «A guide's feedback».

const T = {
  uz: {
    k: "Fikr-mulohaza", h: "Qoʻllanma sizga foydali boʻldimi?",
    lead: "Baholang, fikringizni, taklifingizni yoki koʻzingizga tushgan xatoni yozing — mualliflar har birini oʻqib chiqadi.",
    rate: "Bahoingiz", stars: ["Yomon", "Qoniqarsiz", "Oʻrtacha", "Yaxshi", "Aʼlo"], star: "{n} yulduz — {l}",
    had: "Avval {n} ★ qoʻygansiz — oʻzgartirishingiz mumkin.",
    kind: "Nima haqida?", comment: "Fikr", idea: "Taklif", error: "Xato",
    phComment: "Qoʻllanma haqida fikringizni yozing.",
    phIdea: "Qoʻllanmani qanday yaxshilash mumkin?",
    phError: "Xato qayerda? Masalan: boʻlim nomi va nima notoʻgʻri yozilgan.",
    who: "Fikringiz ismingiz bilan yuboriladi.", send: "Yuborish", sending: "Yuborilmoqda…",
    empty: "Yulduzni tanlang yoki fikr yozing.", ok: "Rahmat! Fikringiz yuborildi.",
    okRate: "Rahmat! Bahoingiz saqlandi.", fail: "Yuborilmadi. Internetni tekshirib, qayta urinib koʻring.",
  },
  uzc: {
    k: "Фикр-мулоҳаза", h: "Қўлланма сизга фойдали бўлдими?",
    lead: "Баҳоланг, фикрингизни, таклифингизни ёки кўзингизга тушган хатони ёзинг — муаллифлар ҳар бирини ўқиб чиқади.",
    rate: "Баҳоингиз", stars: ["Ёмон", "Қониқарсиз", "Ўртача", "Яхши", "Аъло"], star: "{n} юлдуз — {l}",
    had: "Аввал {n} ★ қўйгансиз — ўзгартиришингиз мумкин.",
    kind: "Нима ҳақида?", comment: "Фикр", idea: "Таклиф", error: "Хато",
    phComment: "Қўлланма ҳақида фикрингизни ёзинг.",
    phIdea: "Қўлланмани қандай яхшилаш мумкин?",
    phError: "Хато қаерда? Масалан: бўлим номи ва нима нотўғри ёзилган.",
    who: "Фикрингиз исмингиз билан юборилади.", send: "Юбориш", sending: "Юборилмоқда…",
    empty: "Юлдузни танланг ёки фикр ёзинг.", ok: "Раҳмат! Фикрингиз юборилди.",
    okRate: "Раҳмат! Баҳоингиз сақланди.", fail: "Юборилмади. Интернетни текшириб, қайта уриниб кўринг.",
  },
  ru: {
    k: "Обратная связь", h: "Пособие было вам полезно?",
    lead: "Поставьте оценку, напишите отзыв, предложение или ошибку, которую заметили, — авторы прочитают каждое.",
    rate: "Ваша оценка", stars: ["Плохо", "Слабо", "Средне", "Хорошо", "Отлично"], star: "{n} из 5 — {l}",
    had: "Вы уже поставили {n} ★ — оценку можно изменить.",
    kind: "О чём?", comment: "Отзыв", idea: "Предложение", error: "Ошибка",
    phComment: "Напишите, что вы думаете о пособии.",
    phIdea: "Как можно улучшить пособие?",
    phError: "Где ошибка? Например: раздел и что написано неверно.",
    who: "Отзыв отправляется с вашим именем.", send: "Отправить", sending: "Отправляем…",
    empty: "Выберите звёзды или напишите отзыв.", ok: "Спасибо! Отзыв отправлен.",
    okRate: "Спасибо! Оценка сохранена.", fail: "Не отправилось. Проверьте интернет и попробуйте ещё раз.",
  },
  en: {
    k: "Feedback", h: "Was this guide useful?",
    lead: "Rate it, and share your thoughts, a suggestion or an error you noticed — the authors read every one.",
    rate: "Your rating", stars: ["Poor", "Fair", "Average", "Good", "Excellent"], star: "{n} of 5 — {l}",
    had: "You rated it {n} ★ — you can change it.",
    kind: "What about?", comment: "Feedback", idea: "Suggestion", error: "Error",
    phComment: "Tell us what you think of this guide.",
    phIdea: "How could this guide be better?",
    phError: "Where is the error? E.g. the section and what is wrong.",
    who: "Your name is sent with your feedback.", send: "Send", sending: "Sending…",
    empty: "Pick the stars or write something.", ok: "Thank you! Your feedback was sent.",
    okRate: "Thank you! Your rating was saved.", fail: "Not sent. Check your connection and try again.",
  },
};

export const FEEDBACK_MAX = 2000;
// The kinds the form offers, in its order — the first is the default. The page
// passes a sent kind through only if it is one of these (the server's KINDS,
// routers/education_guides.py; tests/test_guide_feedback.py holds all three
// in step). Until 2026-12-22 the page turned every kind but «error» into
// «idea», so a «Fikr» was stored as a suggestion.
export const FEEDBACK_KINDS = ["comment", "idea", "error"];

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z"/></svg>';

const CSS = `<style id="gfb-css">
.gfb{--gfb-star:#F5B14C;--gfb-starE:#F5B14C;--gfb-off:var(--line);background:var(--bg2);color:var(--ink);border-top:1px solid var(--line)}
[data-theme=light] .gfb{--gfb-star:#F2A93B;--gfb-starE:#A35F00;--gfb-off:#B9A9B2}
.gfb-w{max-width:680px;margin:0 auto;text-align:center}
.gfb-k{margin:0 0 12px;font:800 13px/1.4 var(--hd);text-transform:uppercase;letter-spacing:.16em;color:var(--pink)}
.gfb-h{margin:0 0 14px;font:800 clamp(26px,3vw,38px)/1.15 var(--hd);letter-spacing:-.01em;color:var(--ink);text-wrap:balance}
.gfb-l{margin:0 auto clamp(24px,3vw,36px);max-width:560px;font:400 17px/1.55 var(--bd);color:var(--mut)}
.gfb-c{margin:0;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:28px;padding:clamp(20px,3.5vw,32px);display:grid;gap:14px}
.gfb-lb{display:block;font:700 12px/1.4 var(--hd);text-transform:uppercase;letter-spacing:.12em;color:var(--mut)}
.gfb-r{display:grid;justify-items:center;gap:8px;text-align:center}
.gfb-st{display:flex;gap:4px}
.gfb-s{display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;padding:0;border:0;border-radius:14px;background:none;cursor:pointer;transition:transform .15s}
.gfb-s svg{width:40px;height:40px;fill:transparent;stroke:var(--gfb-off);stroke-width:1.6;stroke-linejoin:round;transition:fill .15s,stroke .15s}
.gfb-s.on svg{fill:var(--gfb-star);stroke:var(--gfb-starE)}
.gfb-s:active{transform:scale(.92)}
@media (hover:hover){.gfb-s:hover{transform:scale(1.08)}}
.gfb-sv{min-height:24px;font:700 15px/1.6 var(--hd);color:var(--ink)}
.gfb-had{margin:0;min-height:20px;font:400 14px/1.45 var(--bd);color:var(--mut)}
.gfb-sep{height:1px;background:var(--line);margin:6px 0}
.gfb-kd{display:inline-flex;justify-self:start;gap:4px;padding:4px;border-radius:999px;background:var(--bg);border:1px solid var(--line)}
.gfb-kb{min-height:40px;padding:0 18px;border:0;border-radius:999px;background:transparent;color:var(--mut);font:700 14px/1 var(--hd);cursor:pointer;transition:background .2s,color .2s}
.gfb-kb.on{background:var(--pink);color:#fff}
.gfb-t{display:block;width:100%;box-sizing:border-box;min-height:120px;resize:vertical;padding:14px 16px;border-radius:18px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:400 16px/1.5 var(--bd)}
.gfb-t::placeholder{color:var(--mut);opacity:.85}
.gfb-t:focus{outline:none;border-color:var(--pink);box-shadow:0 0 0 3px color-mix(in srgb,var(--pink) 30%,transparent)}
.gfb-row{display:flex;justify-content:space-between;gap:12px;font:400 13px/1.45 var(--bd);color:var(--mut)}
.gfb-n{font-variant-numeric:tabular-nums;white-space:nowrap}
.gfb-act{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px}
.gfb-go[disabled]{opacity:.65;cursor:progress;transform:none}
.gfb-msg{margin:0;flex:1 1 220px;min-height:22px;font:700 14px/1.5 var(--hd);color:var(--mut)}
.gfb-msg[data-tone=ok]{color:var(--ok,#35C48A)}
.gfb-msg[data-tone=no]{color:var(--no)}
[data-theme=light] .gfb-msg[data-tone=ok]{color:#0F6B41}
.gfb-s:focus-visible,.gfb-kb:focus-visible{outline:3px solid var(--pink);outline-offset:2px}
.gfb + .foot{border-top:0}
@media (max-width:560px){.gfb-s{width:48px;height:48px}.gfb-s svg{width:36px;height:36px}.gfb-kd{justify-self:stretch}.gfb-kb{flex:1 1 auto;padding:0 12px}.gfb-go{width:100%;justify-content:center}}
@media (prefers-reduced-motion:reduce){.gfb *{transition:none!important}}
</style>`;

const SECTION = `<section class="band gfb" id="gfb" aria-labelledby="gfb-h">
<div class="gfb-w">
<p class="gfb-k" data-t="k"></p>
<h2 class="gfb-h" id="gfb-h" data-t="h"></h2>
<p class="gfb-l" data-t="lead"></p>
<form class="gfb-c" novalidate>
<div class="gfb-r">
<span class="gfb-lb" id="gfb-rl" data-t="rate"></span>
<div class="gfb-st" role="radiogroup" aria-labelledby="gfb-rl">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" class="gfb-s" data-v="${n}" aria-checked="false" tabindex="-1">${STAR}</button>`).join("")}</div>
<span class="gfb-sv" aria-hidden="true"></span>
<p class="gfb-had"></p>
</div>
<div class="gfb-sep"></div>
<span class="gfb-lb" id="gfb-kl" data-t="kind"></span>
<div class="gfb-kd" role="radiogroup" aria-labelledby="gfb-kl"><button type="button" role="radio" class="gfb-kb" data-k="comment" data-t="comment"></button><button type="button" role="radio" class="gfb-kb" data-k="idea" data-t="idea"></button><button type="button" role="radio" class="gfb-kb" data-k="error" data-t="error"></button></div>
<textarea class="gfb-t" rows="4" maxlength="${FEEDBACK_MAX}" aria-labelledby="gfb-kl"></textarea>
<div class="gfb-row"><span data-t="who"></span><span class="gfb-n" aria-hidden="true"></span></div>
<div class="gfb-act"><button type="submit" class="btn gfb-go"></button><p class="gfb-msg" role="status" aria-live="polite"></p></div>
</form>
</div>
</section>
`;

// The form's behaviour, run inside the frame after the guide's own script.
// Plain ES2017 — it runs in whatever WebView opened the guide.
const SCRIPT = `<script id="gfb-js">
(function () {
  var T = __GFB_T__, MAX = ${FEEDBACK_MAX};
  var FROM_IMS = { uz: 'uz', uz_cyrl: 'uzc', ru: 'ru', en: 'en' };
  var TO_IMS = { uz: 'uz', uzc: 'uz_cyrl', ru: 'ru', en: 'en' };
  var box = document.getElementById('gfb');
  if (!box) return;
  // Opened outside the IMS there is nobody to send it to.
  if (window.parent === window) { box.hidden = true; return; }
  var form = box.querySelector('form'), stars = [].slice.call(box.querySelectorAll('.gfb-s')),
      kinds = [].slice.call(box.querySelectorAll('.gfb-kb')), ta = box.querySelector('.gfb-t'),
      sv = box.querySelector('.gfb-sv'), hadEl = box.querySelector('.gfb-had'), cnt = box.querySelector('.gfb-n'),
      go = box.querySelector('.gfb-go'), msgEl = box.querySelector('.gfb-msg');
  var L = 'uz', rating = null, had = null, touched = false, hover = 0, kind = 'comment',
      busy = false, msg = null, seq = 0, timer = 0, wrote = false;
  try { L = FROM_IMS[localStorage.getItem('lang')] || 'uz'; } catch (e) {}
  function t() { return T[L] || T.uz; }
  function fill(s, o) { return s.replace(/\\{(\\w+)\\}/g, function (m, k) { return o[k] != null ? o[k] : m; }); }
  function paint() {
    var x = t();
    [].forEach.call(box.querySelectorAll('[data-t]'), function (el) { el.textContent = x[el.getAttribute('data-t')]; });
    var shown = hover || rating || 0;
    stars.forEach(function (b, i) {
      var n = i + 1;
      b.classList.toggle('on', n <= shown);
      b.setAttribute('aria-checked', String(n === rating));
      b.setAttribute('aria-label', fill(x.star, { n: n, l: x.stars[i] }));
      b.tabIndex = n === (rating || 1) ? 0 : -1;
    });
    sv.textContent = shown ? x.stars[shown - 1] : '';
    hadEl.textContent = had ? fill(x.had, { n: had }) : '';
    kinds.forEach(function (b) {
      var on = b.getAttribute('data-k') === kind;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    });
    ta.placeholder = x[kind === 'error' ? 'phError' : kind === 'idea' ? 'phIdea' : 'phComment'];
    cnt.textContent = ta.value.length + ' / ' + MAX;
    go.textContent = busy ? x.sending : x.send;
    go.disabled = busy;
    msgEl.textContent = msg ? x[msg] : '';
    msgEl.setAttribute('data-tone', msg === 'ok' || msg === 'okRate' ? 'ok' : msg === 'fail' ? 'no' : '');
  }
  function pick(n) { rating = n; touched = true; msg = null; paint(); }
  function walk(list, i, d) { var j = (i + d + list.length) % list.length; list[j].focus(); list[j].click(); }

  stars.forEach(function (b, i) {
    b.addEventListener('click', function () { pick(i + 1); });
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hover = i + 1; paint(); } });
    b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hover = 0; paint(); } });
    b.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (d) { e.preventDefault(); walk(stars, i, d); }
    });
  });
  kinds.forEach(function (b, i) {
    b.addEventListener('click', function () { kind = b.getAttribute('data-k'); msg = null; paint(); });
    b.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (d) { e.preventDefault(); walk(kinds, i, d); }
    });
  });
  ta.addEventListener('input', function () { if (msg) msg = null; paint(); });
  // Escape in the box drops the focus — it never closes the guide over a draft.
  ta.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); ta.blur(); } });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    var text = ta.value.trim();
    if (!rating && !text) { msg = 'empty'; paint(); return; }
    busy = true; msg = null; seq += 1; wrote = !!text; paint();
    clearTimeout(timer);
    timer = setTimeout(function () { if (busy) { busy = false; msg = 'fail'; paint(); } }, 30000);
    try {
      window.parent.postMessage({ source: 'safia-guide', feedback: {
        id: seq, rating: rating, kind: kind, text: text, lang: TO_IMS[L] } }, '*');
    } catch (err) { busy = false; msg = 'fail'; paint(); }
  });

  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== window.parent || !m || m.source !== 'ims') return;
    if (FROM_IMS[m.lang]) L = FROM_IMS[m.lang];
    if (m.fb && 'rating' in m.fb) {
      had = m.fb.rating || null;
      if (!touched) rating = had;
    }
    if (m.fbDone && m.fbDone.id === seq && busy) {
      busy = false; clearTimeout(timer);
      if (m.fbDone.ok) { msg = wrote ? 'ok' : 'okRate'; if (wrote) ta.value = ''; touched = false; }
      else msg = 'fail';
    }
    paint();
  });
  // A pick on the guide's own language switch — before the IMS echoes it.
  document.addEventListener('click', function (e) {
    var lb = e.target.closest && e.target.closest('.langs button');
    if (lb && T[lb.getAttribute('data-lang')]) { L = lb.getAttribute('data-lang'); paint(); }
  });
  paint();
})();
</script>`;

/** The guide's document with the feedback section after its last section:
 *  the style into <head>, the section before its footer, the script at the
 *  end of <body>. A document without that footer is returned as it was. */
export function withFeedback(html) {
  const at = html.indexOf('<footer class="band foot" id="foot">');
  if (at < 0) return html;
  const script = SCRIPT.replace("__GFB_T__", () => JSON.stringify(T).replace(/</g, "\\u003c"));
  const body = html.slice(0, at) + SECTION + html.slice(at);
  return body
    .replace("</head>", () => `${CSS}\n</head>`)
    .replace(/<\/body>(?![\s\S]*<\/body>)/, () => `${script}\n</body>`);
}
