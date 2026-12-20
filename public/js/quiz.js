/* Maths Day Event — quiz engine (API-backed, zero answer knowledge) */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var CFG = window.QUIZ_CONFIG;
  var SAN = window.QUIZ_SANITIZE;
  var API = window.QUIZ_API;

  var SECTION_META = {
    A: { name: "Visual Teasers", points: 6 },
    B: { name: "Graph Tricks", points: 6 },
    C: { name: "Number Teasers", points: 5 },
    D: { name: "Riddle Round", points: 5 },
    E: { name: "Bonus", points: 20 }
  };

  var SHAPES = ["tri", "dia", "cir", "sq"];
  var KEYS = ["1", "2", "3", "4"];
  var MEDALS = ["🥇", "🥈", "🥉"];

  var state = null;
  var boardReturnTo = "#screen-start";

  function show(id) {
    document.querySelectorAll(".screen").forEach(function (s) { s.classList.remove("active"); });
    $(id).classList.add("active");
    window.scrollTo(0, 0);
  }

  function shuffleCopy(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  async function renderBoard() {
    var body = $("#lb-body");
    body.innerHTML = '<tr><td class="empty" colspan="4">Loading leaderboard…</td></tr>';
    try {
      var data = await API.getLeaderboard();
      var rows = data.entries || [];
      body.innerHTML = "";
      if (!rows.length) {
        body.innerHTML = '<tr><td class="empty" colspan="4">No runs yet — be the first!</td></tr>';
        return;
      }
      rows.forEach(function (r, i) {
        var tr = document.createElement("tr");
        var cls = [];
        if (i < 3) cls.push("top" + (i + 1));
        if (state && r.name === state.name && r.submittedAt === state.submittedAt) cls.push("me");
        if (cls.length) tr.className = cls.join(" ");
        var rankLabel = i < 3 ? MEDALS[i] + " " + (i + 1) : String(i + 1);
        tr.innerHTML =
          "<td class='rank'>" + rankLabel + "</td>" +
          "<td>" + SAN.escapeHtml(r.name) + "</td>" +
          "<td><b>" + Number(r.score) + "</b> / 140</td>" +
          "<td>" + fmtTime(Number(r.totalMs)) + "</td>";
        body.appendChild(tr);
      });
    } catch (e) {
      body.innerHTML = '<tr><td class="empty" colspan="4">Unable to load leaderboard right now.</td></tr>';
    }
  }

  function fmtTime(ms) {
    var s = Math.round(ms / 1000);
    var m = Math.floor(s / 60);
    return m + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }

  function buildProgress(total) {
    var p = $("#progress");
    p.innerHTML = "";
    for (var i = 0; i < total; i++) p.appendChild(document.createElement("i"));
  }

  function paintProgress() {
    var dots = $("#progress").children;
    for (var i = 0; i < dots.length; i++) {
      dots[i].className = "";
      if (state.results[i] !== undefined) {
        dots[i].className = state.results[i] ? "done" : "wrong";
      } else if (i === state.idx) {
        dots[i].className = "current";
      }
    }
  }

  function updateStreak() {
    var el = $("#q-streak");
    if (!el) return;
    if (state && state.streak >= 2) {
      el.textContent = "🔥 " + state.streak + " streak";
      el.classList.remove("is-hidden");
    } else {
      el.classList.add("is-hidden");
    }
  }

  async function startQuiz() {
    var check = SAN.validateName($("#name-input").value);
    if (!check.ok) {
      $("#name-err").textContent = check.error;
      return;
    }
    $("#name-err").textContent = "";
    $("#start-btn").disabled = true;

    try {
      var data = await API.getQuestions();
      var questions = data.questions || [];
      if (!questions.length) throw new Error("no_questions");

      state = {
        name: check.value,
        questions: questions,
        idx: 0,
        score: 0,
        correct: 0,
        streak: 0,
        ms: 0,
        qStart: 0,
        locked: false,
        timerId: null,
        results: [],
        submittedAt: 0,
        rank: null
      };
      buildProgress(questions.length);
      show("#screen-question");
      renderQuestion();
    } catch (err) {
      if (err && err.code === "event_closed") {
        $("#name-err").textContent = "The quiz window is closed (Tue 22 Dec 2026, 10:00 AM – 8:00 PM IST).";
      } else if (err && err.code === "rate_limited") {
        $("#name-err").textContent = "Too many requests — please wait a moment and try again.";
      } else {
        $("#name-err").textContent = "Could not start the quiz. Please try again.";
      }
    } finally {
      $("#start-btn").disabled = false;
    }
  }

  function currentQ() { return state.questions[state.idx]; }

  function renderQuestion() {
    var q = currentQ();
    var sec = SECTION_META[q.sec];
    var totalQuestions = state.questions.length;
    state.locked = false;

    $("#q-points").textContent = "+" + sec.points + " pts";
    $("#q-sec").textContent = "Section " + q.sec + " · " + sec.name;
    $("#q-count").textContent = (state.idx + 1) + " / " + totalQuestions;
    $("#q-text").textContent = q.text;
    updateStreak();

    var wrap = $("#q-img-wrap");
    if (q.image) {
      $("#q-img").src = q.image;
      wrap.style.display = "block";
      $("#q-img").onerror = function () { wrap.style.display = "none"; };
    } else {
      wrap.style.display = "none";
      $("#q-img").removeAttribute("src");
    }

    var ans = $("#answers");
    ans.innerHTML = "";
    ans.className = "answers";
    $("#numeric-box").classList.add("is-hidden");
    ans.style.display = "grid";

    if (q.type === "mcq") {
      var opts = shuffleCopy(q.options || []);
      q._renderedOptions = opts;
      opts.forEach(function (opt, i) {
        var b = document.createElement("button");
        b.className = "ans c" + i;
        b.dataset.optionId = opt.id;
        b.innerHTML = '<span class="shape ' + SHAPES[i] + '"></span><span class="key">' +
          KEYS[i] + ".</span><span>" + SAN.escapeHtml(opt.label) + "</span>";
        b.onclick = function () { answer(opt.id, false); };
        ans.appendChild(b);
      });
    } else if (q.type === "tf") {
      ans.className = "answers tf";
      var tfOpts = q.options || [
        { id: "opt-true", label: "True" },
        { id: "opt-false", label: "False" }
      ];
      q._renderedOptions = tfOpts;
      tfOpts.forEach(function (opt, i) {
        var b = document.createElement("button");
        b.className = "ans c" + (i === 0 ? 3 : 0);
        b.dataset.optionId = opt.id;
        b.innerHTML = '<span class="shape ' + (i === 0 ? "cir" : "sq") + '"></span><span>' +
          SAN.escapeHtml(opt.label) + "</span>";
        b.onclick = function () { answer(opt.id, false); };
        ans.appendChild(b);
      });
    } else {
      ans.style.display = "none";
      $("#numeric-box").classList.remove("is-hidden");
      var input = $("#num-input");
      input.value = "";
      input.disabled = false;
      $("#num-submit").disabled = false;
      $("#num-submit").onclick = function () { answer(null, false); };
      input.onkeydown = function (e) { if (e.key === "Enter") answer(null, false); };
      setTimeout(function () { try { input.focus(); } catch (e) {} }, 150);
    }

    $("#feedback").classList.remove("show", "ok", "bad");

    var total = q.timeLimitSec * 1000;
    var bar = $("#timer-bar");
    var timerBox = $("#timer");
    var secLabel = $("#timer-sec");
    timerBox.className = "timer";
    if (secLabel) {
      secLabel.className = "timer-sec";
      secLabel.textContent = q.timeLimitSec + "s";
    }
    bar.style.width = "100%";
    state.qStart = Date.now();
    var t0 = Date.now();
    clearInterval(state.timerId);
    state.timerId = setInterval(function () {
      var left = total - (Date.now() - t0);
      if (left < 0) left = 0;
      bar.style.width = (left / total * 100) + "%";
      var tier = left < total * 0.15 ? " danger" : left < total * 0.35 ? " warn" : "";
      timerBox.className = "timer" + tier;
      if (secLabel) {
        secLabel.className = "timer-sec" + tier;
        secLabel.textContent = Math.ceil(left / 1000) + "s";
      }
      if (left <= 0) {
        clearInterval(state.timerId);
        if (!state.locked) answer(null, true);
      }
    }, 100);

    paintProgress();
  }

  function lockAnswers() {
    state.locked = true;
    clearInterval(state.timerId);
    document.querySelectorAll("#answers .ans").forEach(function (b) { b.disabled = true; });
    $("#num-input").disabled = true;
    $("#num-submit").disabled = true;
  }

  async function answer(pickedOptionId, timedOut) {
    if (state.locked) return;
    var q = currentQ();
    var sec = SECTION_META[q.sec];
    lockAnswers();

    var elapsed = Date.now() - state.qStart;
    state.ms += elapsed;

    var payload;
    var pickedLabel = timedOut ? "Time's up!" : "(no answer)";

    if (q.type === "numeric") {
      var v = parseInt($("#num-input").value, 10);
      if (isNaN(v)) {
        payload = { kind: "timeout" };
      } else {
        pickedLabel = String(v);
        payload = { kind: "value", value: v };
      }
    } else if (pickedOptionId) {
      payload = { kind: "option", optionId: pickedOptionId };
      var found = (q._renderedOptions || []).find(function (o) { return o.id === pickedOptionId; });
      if (found) pickedLabel = found.label;
    } else {
      payload = { kind: "timeout" };
    }

    try {
      var res = await API.checkAnswer(q.id, payload);
      var ok = Boolean(res.correct);
      state.results[state.idx] = ok;
      if (ok) {
        state.score += Number(res.points || sec.points);
        state.correct += 1;
        state.streak += 1;
      } else {
        state.streak = 0;
      }
      updateStreak();

      if (q.type === "mcq" || q.type === "tf") {
        document.querySelectorAll("#answers .ans").forEach(function (b) {
          var oid = b.dataset.optionId;
          if (res.correctOptionId && oid === res.correctOptionId) b.classList.add("is-right");
          else if (pickedOptionId && oid === pickedOptionId) b.classList.add("is-wrong");
        });
      }

      var fb = $("#feedback");
      fb.className = "feedback show " + (ok ? "ok" : "bad");
      if (ok) {
        $("#fb-verdict").textContent = "✅ Correct! +" + (res.points || sec.points) + " pts";
      } else if (q.type === "numeric") {
        var ansVal = res.correctValue !== undefined ? res.correctValue : "?";
        $("#fb-verdict").textContent = "❌ " + pickedLabel + " — the answer was " + ansVal;
      } else {
        var correctOpt = (q._renderedOptions || []).find(function (o) { return o.id === res.correctOptionId; });
        var correctLabel = correctOpt ? correctOpt.label : "";
        $("#fb-verdict").textContent = "❌ " + pickedLabel + (correctLabel ? " — the answer was “" + correctLabel + "”" : "");
      }
      $("#fb-text").textContent = res.feedback || "";
    } catch (err) {
      state.results[state.idx] = false;
      state.streak = 0;
      updateStreak();
      var fbErr = $("#feedback");
      fbErr.className = "feedback show bad";
      $("#fb-verdict").textContent = "⚠️ Could not verify answer";
      $("#fb-text").textContent = err && err.code === "rate_limited"
        ? "Rate limit reached — please wait a few seconds before continuing."
        : "Connection issue while verifying with server.";
    }

    $("#next-btn").textContent = state.idx === state.questions.length - 1 ? "See my results 🏁" : "Next question →";
    paintProgress();
    $("#next-btn").focus();
  }

  function next() {
    state.idx += 1;
    if (state.idx >= state.questions.length) finish();
    else renderQuestion();
  }

  async function finish() {
    clearInterval(state.timerId);
    boardReturnTo = "#screen-results";
    var totalQuestions = state.questions.length;

    renderResultScreen(state.score, state.correct, state.ms, totalQuestions, "Submitting official score to server…");
    show("#screen-results");

    try {
      var res = await API.submitQuiz(state.name, Math.round(state.ms));
      state.submittedAt = res.submittedAt;
      state.score = res.score;
      state.correct = res.correct;
      state.ms = res.totalMs;
      state.rank = res.rank;
      renderResultScreen(
        res.score,
        res.correct,
        res.totalMs,
        totalQuestions,
        "Official score verified by server · Leaderboard rank #" + res.rank
      );
    } catch (err) {
      var msg = "Provisional local score shown — server submission failed.";
      if (err && err.code === "event_closed") msg = "Event window is closed — score could not be recorded.";
      else if (err && err.code === "replay_detected") msg = "This attempt was already submitted.";
      $("#r-status").textContent = msg;
    }
  }

  function animateRing(targetPct) {
    var ring = $("#score-ring");
    var cur = 0;
    function step() {
      cur += Math.max(2, Math.ceil((targetPct - cur) / 5));
      if (cur >= targetPct) {
        ring.style.setProperty("--pct", targetPct);
        return;
      }
      ring.style.setProperty("--pct", cur);
      requestAnimationFrame(step);
    }
    ring.style.setProperty("--pct", 0);
    requestAnimationFrame(step);
  }

  function renderResultScreen(score, correct, totalMs, totalQuestions, statusText) {
    var pct = Math.round(score / CFG.MAX_SCORE * 100);
    animateRing(pct);
    $("#r-score").textContent = score;
    $("#r-correct").textContent = correct + "/" + totalQuestions;
    $("#r-time").textContent = fmtTime(totalMs);
    $("#r-acc").textContent = Math.round(correct / totalQuestions * 100) + "%";

    var title = score >= 120 ? "🏆 Quiz master!" :
                score >= 90 ? "Sharp brain!" :
                score >= 60 ? "Solid run!" : "Good effort — try again?";
    $("#r-title").textContent = title;
    $("#r-sub").textContent = state.name + ", you scored " + score + " / 140 in " + fmtTime(totalMs) + ".";
    $("#r-status").textContent = statusText;
  }

  /* ---------- diagram zoom modal ---------- */
  function openModal(src) {
    if (!src) return;
    $("#img-modal-pic").src = src;
    $("#img-modal").classList.remove("is-hidden");
  }
  function closeModal() {
    $("#img-modal").classList.add("is-hidden");
    $("#img-modal-pic").removeAttribute("src");
  }

  $("#q-img").onclick = function () { openModal($("#q-img").src); };
  $("#img-modal").onclick = closeModal;

  /* ---------- keyboard shortcuts ---------- */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("#img-modal").classList.contains("is-hidden")) {
      closeModal();
      return;
    }
    if (!$("#screen-question").classList.contains("active") || !state) return;
    var q = currentQ();
    if (!q) return;

    if (state.locked && e.key === "Enter" && $("#feedback").classList.contains("show")) {
      e.preventDefault();
      next();
      return;
    }
    if (state.locked) return;

    if (q.type === "mcq" && ["1", "2", "3", "4"].indexOf(e.key) !== -1) {
      var idx = Number(e.key) - 1;
      var opt = (q._renderedOptions || [])[idx];
      if (opt) answer(opt.id, false);
    } else if (q.type === "tf" && (e.key === "t" || e.key === "T" || e.key === "f" || e.key === "F")) {
      var wantId = (e.key === "t" || e.key === "T") ? "opt-true" : "opt-false";
      answer(wantId, false);
    }
  });

  /* ---------- wiring ---------- */
  $("#start-btn").onclick = startQuiz;
  $("#name-input").addEventListener("keydown", function (e) { if (e.key === "Enter") startQuiz(); });
  $("#next-btn").onclick = next;
  $("#again-btn").onclick = function () {
    $("#name-input").value = state ? state.name : "";
    boardReturnTo = "#screen-start";
    show("#screen-start");
  };
  $("#to-board-btn").onclick = function (e) {
    e.preventDefault();
    boardReturnTo = "#screen-results";
    renderBoard();
    show("#screen-board");
  };
  $("#start-board-link").onclick = function (e) {
    e.preventDefault();
    boardReturnTo = "#screen-start";
    renderBoard();
    show("#screen-board");
  };
  $("#board-back-btn").onclick = function () { show(boardReturnTo); };
  $("#copy-res-btn").onclick = function () {
    if (!state) return;
    var rankPart = state.rank ? " · Rank #" + state.rank : "";
    var text = "Maths Day Event: " + state.score + "/140 (" + state.correct + "/" +
      state.questions.length + ") in " + fmtTime(state.ms) + rankPart;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        $("#copy-res-btn").textContent = "✅ Copied!";
        setTimeout(function () { $("#copy-res-btn").textContent = "📋 Copy Result"; }, 2000);
      }).catch(function () {});
    }
  };

  buildProgress(CFG.TOTAL_QUESTIONS);
  if (window.location.hash === "#board") {
    boardReturnTo = "#screen-start";
    renderBoard();
    show("#screen-board");
  }
})();
