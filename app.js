(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var STORE_KEY = 'maaltafels.tafels';
  var DEFAULT_TABLES = [1, 2, 5, 10];

  var state = {
    tables: loadTables(),
    deck: [],
    current: null,
    mode: 'practice',   // 'practice' | 'retry'
    stars: 0,
    total: 0,
    correct: 0,
    wrong: [],          // foute sommen tijdens het oefenen
    retryQueue: [],
    retryIndex: 0,
    retryCorrect: 0,
    stillWrong: [],
    token: 0,           // verandert bij elke nieuwe som; oude callbacks negeren
    kbValue: '',
    busy: false         // true terwijl feedback getoond wordt
  };

  /* ---------- Opslag ---------- */
  function loadTables() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var arr = raw ? JSON.parse(raw) : null;
      if (Array.isArray(arr)) {
        return arr.filter(function (n) { return n >= 1 && n <= 10; });
      }
    } catch (e) { /* geen opslag beschikbaar */ }
    return DEFAULT_TABLES.slice();
  }
  function saveTables() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state.tables)); } catch (e) { /* negeren */ }
  }

  /* ---------- Schermen ---------- */
  function show(id) {
    ['start', 'play', 'end'].forEach(function (s) { $(s).classList.toggle('hidden', s !== id); });
    window.scrollTo(0, 0);
  }

  /* ---------- Startscherm ---------- */
  function renderTables() {
    var wrap = $('tables');
    wrap.innerHTML = '';
    for (var t = 1; t <= 10; t++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'table-btn';
      b.textContent = t;
      b.dataset.t = t;
      b.setAttribute('aria-pressed', state.tables.indexOf(t) >= 0 ? 'true' : 'false');
      b.setAttribute('aria-label', 'Tafel van ' + t);
      wrap.appendChild(b);
    }
    $('startBtn').disabled = state.tables.length === 0;
  }

  $('tables').addEventListener('click', function (e) {
    var b = e.target.closest('.table-btn');
    if (!b) return;
    var t = Number(b.dataset.t);
    var i = state.tables.indexOf(t);
    if (i >= 0) state.tables.splice(i, 1); else state.tables.push(t);
    state.tables.sort(function (a, c) { return a - c; });
    saveTables();
    renderTables();
  });
  $('allBtn').addEventListener('click', function () {
    state.tables = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    saveTables(); renderTables();
  });
  $('noneBtn').addEventListener('click', function () {
    state.tables = [];
    saveTables(); renderTables();
  });

  /* ---------- Sommen ---------- */
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function buildDeck() {
    var seen = {};
    var deck = [];
    state.tables.forEach(function (t) {
      for (var m = 1; m <= 10; m++) {
        var mul = { text: m + ' × ' + t, speak: m + ' keer ' + t, answer: m * t };
        var div = { text: (m * t) + ' : ' + t, speak: (m * t) + ' gedeeld door ' + t, answer: m };
        [mul, div].forEach(function (q) {
          if (!seen[q.text]) { seen[q.text] = true; deck.push(q); }
        });
      }
    });
    return shuffle(deck);
  }

  function drawQuestion() {
    if (state.deck.length === 0) {
      state.deck = buildDeck();
      // nooit twee keer na elkaar dezelfde som
      if (state.current && state.deck.length > 1 &&
          state.deck[state.deck.length - 1].text === state.current.text) {
        var last = state.deck.pop();
        state.deck.unshift(last);
      }
    }
    return state.deck.pop();
  }

  /* ---------- Geluid ---------- */
  var audioCtx = null;
  function unlockAudio() {
    try {
      if (!audioCtx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { audioCtx = null; }
  }
  function tone(freq, start, dur, type) {
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    var t0 = audioCtx.currentTime + start;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function playSound(ok) {
    if (!audioCtx) return;
    try {
      if (ok) { tone(784, 0, 0.15); tone(1047, 0.12, 0.25); }
      else { tone(311, 0, 0.18, 'triangle'); tone(233, 0.16, 0.3, 'triangle'); }
    } catch (e) { /* negeren */ }
  }

  /* ---------- Voorlezen ---------- */
  var VOICE_KEY = 'maaltafels.stem';
  var voice = null;
  var dutchVoices = [];

  function langOf(v) { return (v.lang || '').replace('_', '-').toLowerCase(); }
  // Hogere score = natuurlijker. Op de iPad heten betere stemmen bv. "Ellen (verbeterd)".
  function voiceScore(v) {
    var id = (v.name + ' ' + v.voiceURI).toLowerCase();
    var s = 0;
    if (/premium/.test(id)) s += 30;
    if (/enhanced|verbeterd|erweitert|améliorée|neural|natural/.test(id)) s += 20;
    if (/compact|eloquence|espeak/.test(id)) s -= 10;
    if (langOf(v) === 'nl-be') s += 5;
    return s;
  }

  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    dutchVoices = speechSynthesis.getVoices()
      .filter(function (v) { return langOf(v).indexOf('nl') === 0; })
      // Eloquence-stemmen (Grandma, Rocko, ...) klinken heel robotachtig
      .filter(function (v) { return !/eloquence/i.test(v.voiceURI); })
      .sort(function (a, b) { return voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name); });

    var saved = null;
    try { saved = localStorage.getItem(VOICE_KEY); } catch (e) { /* negeren */ }
    voice = dutchVoices.filter(function (v) { return v.voiceURI === saved; })[0] || dutchVoices[0] || null;
    renderVoices();
  }

  function renderVoices() {
    var sel = $('voiceSelect');
    if (!sel) return;
    sel.innerHTML = '';
    if (dutchVoices.length === 0) {
      var o = document.createElement('option');
      o.textContent = 'Standaardstem';
      sel.appendChild(o);
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    dutchVoices.forEach(function (v) {
      var opt = document.createElement('option');
      opt.value = v.voiceURI;
      opt.textContent = v.name + (langOf(v) === 'nl-be' ? ' (Vlaams)' : ' (Nederlands)');
      if (voice && v.voiceURI === voice.voiceURI) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }

  function speak(text) {
    return new Promise(function (resolve) {
      if (!('speechSynthesis' in window)) { resolve(); return; }
      var done = false;
      var timer;
      var finish = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      try {
        speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(text);
        u.lang = voice ? voice.lang : 'nl-BE';
        if (voice) u.voice = voice;
        u.rate = 0.95;
        u.onend = finish;
        u.onerror = finish;
        // vangnet: sommige iPads sturen geen 'onend'
        timer = setTimeout(finish, 1500 + text.length * 110);
        speechSynthesis.speak(u);
      } catch (e) { finish(); }
    });
  }

  /* ---------- Spraakherkenning ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null;

  function stopListening() {
    if (rec) {
      var r = rec;
      rec = null;
      try { r.abort(); } catch (e) { /* negeren */ }
    }
    setListening(false);
  }

  function setListening(on) {
    $('micBtn').classList.toggle('listening', on);
    if (on) {
      $('micBtn').classList.remove('attention');
      setStatus('Ik luister… zeg je antwoord');
    }
  }

  function setStatus(text) { $('status').textContent = text; }

  function needTap(message) {
    setListening(false);
    $('micBtn').classList.add('attention');
    setStatus(message || 'Tik op de microfoon en zeg je antwoord');
  }

  function listen() {
    if (state.busy || !state.current) return;
    if (!SR) {
      setStatus('Spraak werkt hier niet. Typ het antwoord.');
      openKeypad(true);
      return;
    }
    stopListening();

    var myToken = state.token;
    var answer = state.current.answer;
    var r = new SR();
    rec = r;
    r.lang = 'nl-BE';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 5;

    var decided = false;
    var interimTimer = null;
    var lastError = null;

    function decide(ok, heard) {
      if (decided) return;
      decided = true;
      clearTimeout(interimTimer);
      if (rec === r) rec = null;
      try { r.abort(); } catch (e) { /* negeren */ }
      setListening(false);
      handleAnswer(ok, heard);
    }

    r.onresult = function (e) {
      if (myToken !== state.token || decided) return;
      var primary = '';
      for (var i = 0; i < e.results.length; i++) primary += ' ' + e.results[i][0].transcript;
      var lastRes = e.results[e.results.length - 1];
      var candidates = [window.Numbers.lastNumber(primary)];
      for (var a = 0; a < lastRes.length; a++) candidates.push(window.Numbers.lastNumber(lastRes[a].transcript));

      var heardText = primary.trim();
      if (heardText) $('heard').textContent = '“' + heardText + '”';

      clearTimeout(interimTimer);
      if (lastRes.isFinal) {
        if (candidates.indexOf(answer) >= 0) { decide(true, answer); return; }
        var heardNum = candidates.filter(function (n) { return n !== null; })[0];
        if (heardNum !== undefined) decide(false, heardNum);
        // geen getal gehoord: onend start opnieuw
      } else if (candidates[0] === answer) {
        // juist antwoord al gehoord: even wachten of er niets meer bijkomt
        interimTimer = setTimeout(function () { decide(true, answer); }, 700);
      }
    };

    r.onerror = function (e) { lastError = e.error; };

    r.onend = function () {
      if (myToken !== state.token || decided) return;
      if (rec === r) rec = null;
      setListening(false);
      if (lastError === 'not-allowed' || lastError === 'service-not-allowed') {
        needTap('Tik op de microfoon om te antwoorden');
        return;
      }
      if (lastError === 'network') {
        needTap('Geen internet voor spraak. Tik op de microfoon of typ.');
        return;
      }
      needTap('Ik verstond je niet. Tik nog eens op de microfoon.');
    };

    try {
      r.start();
      setListening(true);
    } catch (err) {
      rec = null;
      needTap();
    }
  }

  // Alleen luisteren als hij op de microfoon tikt. Nog eens tikken = stoppen.
  $('micBtn').addEventListener('click', function () {
    if (state.busy || !state.current) return;
    unlockAudio();
    if (rec) {
      stopListening();
      needTap();
      return;
    }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    listen();
  });

  /* ---------- Cijfertoetsen (reserve) ---------- */
  function openKeypad(open) {
    $('keypad').classList.toggle('hidden', !open);
    $('kbToggle').textContent = open ? '🎤 Liever spreken' : '⌨️ Cijfers typen';
  }
  function renderKb() { $('kbDisplay').textContent = state.kbValue; }

  $('kbToggle').addEventListener('click', function () {
    openKeypad($('keypad').classList.contains('hidden'));
  });
  $('keypad').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-k]');
    if (!b || state.busy || !state.current) return;
    var k = b.dataset.k;
    if (k === 'del') {
      state.kbValue = state.kbValue.slice(0, -1);
    } else if (k === 'ok') {
      if (state.kbValue === '') return;
      var val = parseInt(state.kbValue, 10);
      stopListening();
      handleAnswer(val === state.current.answer, val);
      return;
    } else if (state.kbValue.length < 3) {
      stopListening();
      setStatus('');
      state.kbValue += k;
    }
    renderKb();
  });

  /* ---------- Spelverloop ---------- */
  function askCurrent() {
    state.token++;
    state.busy = false;
    state.kbValue = '';
    renderKb();
    var q = state.current;
    var card = $('card');
    card.classList.remove('ok', 'bad');
    $('mark').textContent = '';
    $('mark').classList.remove('show');
    $('heard').textContent = '';
    $('question').textContent = q.text + ' = ?';
    setStatus('');
    $('micBtn').classList.remove('attention');

    var myToken = state.token;
    speak('Hoeveel is ' + q.speak + '?').then(function () {
      if (myToken === state.token && !state.busy && !rec) needTap();
    });
  }

  function addStar() {
    state.stars++;
    $('starCount').textContent = state.stars;
    var s = $('play').querySelector('.stars');
    s.classList.remove('pop');
    void s.offsetWidth; // animatie herstarten
    s.classList.add('pop');
  }

  function handleAnswer(ok, heard) {
    if (state.busy) return;
    state.busy = true;
    stopListening();
    var q = state.current;
    var myToken = ++state.token;

    if (state.mode === 'practice') {
      state.total++;
      if (ok) {
        state.correct++;
        addStar();
      } else if (!state.wrong.some(function (w) { return w.text === q.text; })) {
        state.wrong.push(q);
      }
    } else if (ok) {
      state.retryCorrect++;
      addStar();
    } else {
      state.stillWrong.push(q);
    }

    var card = $('card');
    card.classList.add(ok ? 'ok' : 'bad');
    $('mark').textContent = ok ? '✓' : '✗';
    $('mark').classList.add('show');
    $('question').textContent = q.text + ' = ' + (ok ? q.answer : (heard !== null && heard !== undefined ? heard : '?'));
    $('heard').textContent = '';
    setStatus(ok ? 'Goed zo!' : 'Oei, dat is niet juist.');
    playSound(ok);

    var goNext = function () { if (myToken === state.token) nextQuestion(); };

    if (state.mode === 'retry' && !ok) {
      // na de herkansing het juiste antwoord tonen en zeggen
      setTimeout(function () {
        if (myToken !== state.token) return;
        $('question').textContent = q.text + ' = ' + q.answer;
        $('heard').textContent = 'Het juiste antwoord is ' + q.answer;
        speak(q.speak + ' is ' + q.answer).then(function () { setTimeout(goNext, 900); });
      }, 900);
    } else {
      setTimeout(goNext, ok ? 900 : 1500);
    }
  }

  function nextQuestion() {
    if (state.mode === 'practice') {
      state.current = drawQuestion();
      askCurrent();
      return;
    }
    state.retryIndex++;
    if (state.retryIndex >= state.retryQueue.length) {
      showEnd();
      return;
    }
    updateRetryLabel();
    state.current = state.retryQueue[state.retryIndex];
    askCurrent();
  }

  function updateRetryLabel() {
    $('phaseLabel').textContent = 'Herkansing ' + (state.retryIndex + 1) + ' van ' + state.retryQueue.length;
  }

  function startPractice() {
    if (state.tables.length === 0) return;
    unlockAudio();
    state.deck = [];
    state.current = null;
    state.mode = 'practice';
    state.stars = 0;
    state.total = 0;
    state.correct = 0;
    state.wrong = [];
    state.retryQueue = [];
    state.retryIndex = 0;
    state.retryCorrect = 0;
    state.stillWrong = [];
    $('starCount').textContent = '0';
    $('phaseLabel').textContent = '';
    openKeypad(false);
    show('play');
    state.current = drawQuestion();
    askCurrent(); // spreekt meteen, binnen de tik (nodig op iPad)
  }

  function startRetry() {
    state.mode = 'retry';
    state.retryQueue = shuffle(state.wrong.slice());
    state.retryIndex = 0;
    state.current = state.retryQueue[0];
    state.token++;
    state.busy = true;
    updateRetryLabel();
    var card = $('card');
    card.classList.remove('ok', 'bad');
    $('mark').textContent = '';
    $('question').textContent = '🔁';
    $('heard').textContent = 'Nu nog eens de sommen die fout waren';
    setStatus('');
    var myToken = state.token;
    speak('Nu nog eens de sommen die fout waren.').then(function () {
      if (myToken === state.token) askCurrent();
    });
  }

  $('startBtn').addEventListener('click', startPractice);
  $('againBtn').addEventListener('click', startPractice);
  $('homeBtn').addEventListener('click', function () { show('start'); });

  $('stopBtn').addEventListener('click', function () {
    stopListening();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (state.mode === 'practice' && state.wrong.length > 0) startRetry();
    else showEnd();
  });

  $('card').addEventListener('click', function () {
    if (state.busy || !state.current) return;
    stopListening();
    var myToken = state.token;
    speak('Hoeveel is ' + state.current.speak + '?').then(function () {
      if (myToken === state.token && !state.busy && !rec) needTap();
    });
  });

  /* ---------- Einde ---------- */
  function showEnd() {
    state.token++;
    state.busy = false;
    state.current = null;
    stopListening();
    show('end');

    $('endStars').textContent = state.stars;
    $('endTitle').textContent = state.stars > 0 ? 'Goed gedaan!' : 'Tot de volgende keer!';
    $('endScore').textContent = state.total > 0
      ? state.correct + ' van de ' + state.total + ' sommen juist'
      : 'Je hebt nog geen sommen gemaakt.';
    $('endRetry').textContent = state.retryQueue.length > 0
      ? 'Herkansing: ' + state.retryCorrect + ' van de ' + state.retryQueue.length + ' juist'
      : '';

    var list = $('endWrong');
    list.innerHTML = '';
    state.stillWrong.forEach(function (q) {
      var li = document.createElement('li');
      li.textContent = q.text + ' = ' + q.answer;
      list.appendChild(li);
    });
    $('endWrongWrap').classList.toggle('hidden', state.stillWrong.length === 0);

    if (state.stars > 0) {
      confetti();
      speak('Goed gedaan! Je hebt ' + state.stars + (state.stars === 1 ? ' ster' : ' sterren') + ' verdiend.');
    }
  }

  function confetti() {
    var box = $('confetti');
    box.innerHTML = '';
    var colors = ['#ffd84d', '#3a86ff', '#ff6b35', '#2ecc71', '#ff4fa3', '#9b5de5'];
    for (var i = 0; i < 80; i++) {
      var p = document.createElement('i');
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = (2 + Math.random() * 2.5) + 's';
      p.style.animationDelay = (Math.random() * 0.8) + 's';
      box.appendChild(p);
    }
    setTimeout(function () { box.innerHTML = ''; }, 6000);
  }

  /* ---------- Stemkeuze ---------- */
  $('voiceSelect').addEventListener('change', function (e) {
    voice = dutchVoices.filter(function (v) { return v.voiceURI === e.target.value; })[0] || voice;
    try { localStorage.setItem(VOICE_KEY, e.target.value); } catch (err) { /* negeren */ }
    speak('Hoeveel is drie keer vier?');
  });
  $('voiceTest').addEventListener('click', function () {
    speak('Hoeveel is drie keer vier?');
  });
  $('voiceHelpBtn').addEventListener('click', function () {
    $('voiceHelp').classList.toggle('hidden');
  });

  /* ---------- Start ---------- */
  renderTables();
  if (!SR) {
    $('support').textContent = 'Let op: deze browser kan geen spraak herkennen. Gebruik Safari op de iPad, of typ de antwoorden.';
  }
})();
