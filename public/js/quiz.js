/* Maths Day Event — quiz engine (one-time access code + blind grading) */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var CFG = window.QUIZ_CONFIG;
  var SAN = window.QUIZ_SANITIZE;
  var API = window.QUIZ_API;

  var SECTION_META = {
    A: { name: "Visual Teasers" },
    B: { name: "Graph Tricks" },
    C: { name: "Number Teasers" },
    D: { name: "Riddle Round" },
    E: { name: "Bonus" }
  };

  var SHAPES = ["tri", "dia", "cir", "sq"];
  var KEYS = ["1", "2", "3", "4"];
  var ROLL_RE = /^[A-Z0-9][A-Z0-9-]{3,19}$/;
  var CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

  var state = null;
  var pendingRetry = null;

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
      if (state.recorded[i]) {
        dots[i].className = "done";
      } else if (i === state.idx) {
        dots[i].className = "current";
      }
    }
  }

  async function startQuiz() {
    var roll = SAN.cleanName($("#roll-input").value).toUpperCase();
    var code = SAN.cleanName($("#code-input").value).toUpperCase();

    if (!ROLL_RE.test(roll)) {
      $("#name-err").textContent = "Roll Number: Please enter a valid roll number.";
      $("#roll-input").classList.add("field-err");
      $("#roll-input").setAttribute("aria-invalid", "true");
      $("#roll-input").focus();
      return;
    }
    if (!CODE_RE.test(code)) {
      $("#name-err").textContent = "Access Code: Please enter your 8-character one-time access code.";
      $("#code-input").classList.add("field-err");
      $("#code-input").setAttribute("aria-invalid", "true");
      $("#code-input").focus();
      return;
    }

    $("#name-err").textContent = "";
    $("#roll-input").classList.remove("field-err");
    $("#roll-input").removeAttribute("aria-invalid");
    $("#code-input").classList.remove("field-err");
    $("#code-input").removeAttribute("aria-invalid");
    $("#start-btn").disabled = true;

    try {
      var data = await API.startQuiz(roll, code);
      var questions = data.questions || [];
      if (!questions.length) throw new Error("no_questions");

      state = {
        name: data.name || roll,
        rollNumber: data.rollNumber || roll,
        questions: questions,
        idx: 0,
        ms: 0,
        qStart: 0,
        locked: false,
        finished: false,
        timerId: null,
        recorded: []
      };
      buildProgress(questions.length);
      $("#progress").classList.remove("is-hidden");
      show("#screen-question");
      renderQuestion();
    } catch (err) {
      if (err && err.code === "event_closed") {
        $("#name-err").textContent = "The quiz window is closed (Tue 22 Dec 2026, 10:00 AM – 8:00 PM IST).";
      } else if (err && err.code === "already_used") {
        $("#name-err").textContent = "This one-time access code has already been used.";
      } else if (err && err.code === "invalid_code") {
        $("#name-err").textContent = "Invalid roll number or access code.";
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

    $("#q-sec").textContent = "Section " + q.sec + " · " + sec.name;
    $("#q-count").textContent = (state.idx + 1) + " / " + totalQuestions;
    $("#q-text").textContent = q.text;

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

  async function sendCheckAndShow(q, payload, timedOut) {
    var btn = $("#next-btn");
    btn.disabled = true;
    pendingRetry = null;
    try {
      await API.checkAnswer(q.id, payload);
      state.recorded[state.idx] = true;

      var fb = $("#feedback");
      fb.className = "feedback show ok";
      $("#fb-verdict").textContent = timedOut ? "⏱️ Time's up — response recorded" : "✅ Answer recorded";
      $("#fb-text").textContent = "Answers and marks are kept private until official evaluation.";
      btn.textContent = state.idx === state.questions.length - 1 ? "Finish Quiz 🏁" : "Next question →";
      btn.onclick = next;
    } catch (err) {
      state.recorded[state.idx] = false;
      var fbErr = $("#feedback");
      fbErr.className = "feedback show bad";
      $("#fb-verdict").textContent = "⚠️ Could not record answer";
      if (err && err.code === "offline") {
        $("#fb-text").textContent = "You appear to be offline — reconnect to the internet and it will retry automatically (or click Retry).";
      } else if (err && err.code === "rate_limited") {
        $("#fb-text").textContent = "Server is busy — click Retry in a moment to save your answer.";
      } else {
        $("#fb-text").textContent = "Connection issue while saving your response. Click Retry to save before continuing.";
      }
      pendingRetry = function () { sendCheckAndShow(q, payload, timedOut); };
      btn.textContent = "Retry saving answer ↻";
      btn.onclick = pendingRetry;
    } finally {
      btn.disabled = false;
    }

    paintProgress();
    btn.focus();
  }

  async function answer(pickedOptionId, timedOut) {
    if (state.locked) return;
    var q = currentQ();
    lockAnswers();

    var elapsed = Date.now() - state.qStart;
    state.ms += elapsed;

    var payload;
    if (q.type === "numeric") {
      var v = parseInt($("#num-input").value, 10);
      payload = isNaN(v) ? { kind: "timeout" } : { kind: "value", value: v };
    } else if (pickedOptionId) {
      payload = { kind: "option", optionId: pickedOptionId };
    } else {
      payload = { kind: "timeout" };
    }

    await sendCheckAndShow(q, payload, timedOut);
  }

  function next() {
    state.idx += 1;
    if (state.idx >= state.questions.length) finish();
    else renderQuestion();
  }

  async function submitFinalAttempt() {
    var retryBtn = $("#retry-submit-btn");
    pendingRetry = null;
    if (retryBtn) {
      retryBtn.classList.add("is-hidden");
      retryBtn.disabled = true;
    }
    $("#r-status").textContent = "Recording final submission…";

    try {
      await API.submitQuiz(Math.round(state.ms));
      state.finished = true;
      $("#r-status").textContent = "Submission recorded in the official sheet. Individual marks are kept private.";
    } catch (err) {
      var msg = "Could not confirm submission with server.";
      var canRetry = true;
      if (err && err.code === "offline") {
        msg = "You appear to be offline — reconnect to the internet and click Retry Submission.";
      } else if (err && err.code === "event_closed") {
        msg = "Event window is closed — submission could not be recorded.";
        canRetry = false;
      } else if (err && err.code === "replay_detected") {
        state.finished = true;
        msg = "Submission already recorded in the official sheet. Individual marks are kept private.";
        canRetry = false;
      }
      $("#r-status").textContent = msg;
      if (canRetry && retryBtn) {
        pendingRetry = submitFinalAttempt;
        retryBtn.classList.remove("is-hidden");
        retryBtn.disabled = false;
      }
    }
  }

  async function finish() {
    clearInterval(state.timerId);
    var totalQuestions = state.questions.length;
    $("#r-answered").textContent = totalQuestions + "/" + totalQuestions;
    $("#r-time").textContent = fmtTime(state.ms);
    $("#r-sub").textContent = state.name + " (" + state.rollNumber + "), thank you for completing the quiz.";
    show("#screen-results");
    await submitFinalAttempt();
  }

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
      $("#next-btn").click();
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

  $("#start-btn").onclick = startQuiz;
  $("#roll-input").addEventListener("input", function () {
    $("#roll-input").classList.remove("field-err");
    $("#roll-input").removeAttribute("aria-invalid");
  });
  $("#code-input").addEventListener("input", function () {
    $("#code-input").classList.remove("field-err");
    $("#code-input").removeAttribute("aria-invalid");
  });
  $("#roll-input").addEventListener("keydown", function (e) { if (e.key === "Enter") startQuiz(); });
  $("#code-input").addEventListener("keydown", function (e) { if (e.key === "Enter") startQuiz(); });
  $("#next-btn").onclick = next;
  if ($("#retry-submit-btn")) {
    $("#retry-submit-btn").onclick = submitFinalAttempt;
  }

  try {
    var savedPrefill = window.sessionStorage.getItem("quiz_prefill");
    if (savedPrefill) {
      window.sessionStorage.removeItem("quiz_prefill");
      var parsedPrefill = JSON.parse(savedPrefill);
      if (parsedPrefill && parsedPrefill.roll) $("#roll-input").value = parsedPrefill.roll;
      if (parsedPrefill && parsedPrefill.code) $("#code-input").value = parsedPrefill.code;
    }
  } catch (errPrefill) {}

  var params = new URLSearchParams(window.location.search);
  if (params.get("roll")) $("#roll-input").value = params.get("roll");
  if (params.get("code")) $("#code-input").value = params.get("code");
  if ((params.get("roll") || params.get("code")) && window.history && window.history.replaceState) {
    window.history.replaceState(null, "", window.location.pathname);
  }

  window.addEventListener("online", function () {
    if (typeof pendingRetry === "function") {
      var fn = pendingRetry;
      pendingRetry = null;
      fn();
    }
  });

  window.addEventListener("beforeunload", function (e) {
    if (state && !state.finished) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  buildProgress(CFG.TOTAL_QUESTIONS);
})();
