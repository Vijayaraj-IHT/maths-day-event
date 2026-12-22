/* Maths Day Event — quiz engine (one-time access code + blind grading) */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var SAN = window.QUIZ_SANITIZE;
  var API = window.QUIZ_API;
  var ROUND = document.body && document.body.dataset.round === "2" ? 2 : 1;

  var SECTION_META = {
    A: { name: "Visual Teasers" },
    B: { name: "Graph Tricks" },
    C: { name: "Number Teasers" },
    D: { name: "Riddle Round" },
    E: { name: "Grand Bonus" },
    R: { name: "Round 2 · Grand Finale" }
  };

  var KEYS = ["1", "2", "3", "4"];
  var ROLL_RE = /^[A-Z0-9][A-Z0-9-]{3,19}$/;
  var CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
  var RING_CIRCUMFERENCE = 201.06;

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

  function showToast(text, kind, retryFn) {
    var toast = $("#q-toast");
    var retryBtn = $("#q-retry-btn");
    if (!toast) return;
    toast.className = "q-toast" + (kind ? " " + kind : "");
    $("#q-toast-text").textContent = text;
    if (typeof retryFn === "function") {
      retryBtn.classList.remove("is-hidden");
      retryBtn.disabled = false;
      retryBtn.onclick = retryFn;
    } else {
      retryBtn.classList.add("is-hidden");
      retryBtn.onclick = null;
    }
  }

  function hideToast() {
    var toast = $("#q-toast");
    if (!toast) return;
    toast.className = "q-toast is-hidden";
    $("#q-toast-text").textContent = "";
    $("#q-retry-btn").classList.add("is-hidden");
  }

  async function startQuiz() {
    var roll = SAN.cleanName($("#roll-input").value).toUpperCase();
    var code = SAN.cleanName($("#code-input").value).toUpperCase();
    var fbWrap = $("#feedback-wrap");
    var fbInput = $("#feedback-input");
    var fbVisible = fbWrap && !fbWrap.classList.contains("is-hidden");
    var feedback = fbInput ? fbInput.value.trim() : "";

    if (!ROLL_RE.test(roll)) {
      $("#name-err").textContent = "Roll Number: Please enter a valid roll number.";
      $("#roll-input").classList.add("field-err");
      $("#roll-input").setAttribute("aria-invalid", "true");
      $("#roll-input").focus();
      return;
    }
    if (!CODE_RE.test(code)) {
      $("#name-err").textContent = "Access Code: Please enter your exact 8-character alphanumeric access code.";
      $("#code-input").classList.add("field-err");
      $("#code-input").setAttribute("aria-invalid", "true");
      $("#code-input").focus();
      return;
    }
    if (fbVisible && feedback.length < 10) {
      $("#name-err").textContent = "Please explain why you are attempting again (at least 10 characters).";
      fbInput.classList.add("field-err");
      fbInput.setAttribute("aria-invalid", "true");
      fbInput.focus();
      return;
    }

    $("#name-err").textContent = "";
    $("#roll-input").classList.remove("field-err");
    $("#roll-input").removeAttribute("aria-invalid");
    $("#code-input").classList.remove("field-err");
    $("#code-input").removeAttribute("aria-invalid");
    if (fbInput) {
      fbInput.classList.remove("field-err");
      fbInput.removeAttribute("aria-invalid");
    }
    $("#start-btn").disabled = true;
    $("#start-btn").textContent = "Verifying access code…";

    try {
      var data = ROUND === 2
        ? await API.startRound2(roll, code)
        : await API.startQuiz(roll, code, fbVisible ? feedback : undefined);
      var questions = data.questions || [];
      if (!questions.length) throw new Error("no_questions");

      var playPill = $(".play-pill");
      if (playPill && ROUND === 2) {
        playPill.textContent = "Maths Club · Round 2";
      } else if (playPill && data.attemptNumber) {
        playPill.textContent = "Maths Club · Attempt " + data.attemptNumber + " of " + (data.maxAttempts || 2);
      }

      state = {
        name: data.name || roll,
        rollNumber: data.rollNumber || roll,
        attemptNumber: data.attemptNumber || 1,
        questions: questions,
        idx: 0,
        ms: 0,
        qStart: 0,
        locked: false,
        finished: false,
        timerId: null,
        advanceId: null,
        recorded: []
      };
      show("#screen-question");
      renderQuestion();
    } catch (err) {
      if (err && err.code === "round1_required") {
        $("#name-err").textContent = "Round 1 completion required: you must attempt the previous quiz (Round 1) before entering Round 2.";
      } else if (err && err.code === "round2_closed") {
        $("#name-err").textContent = "Round 2 is currently closed. It is open on Wed 23 Dec 2026, 10:00 AM – 8:00 PM IST.";
      } else if (err && err.code === "reattempt_feedback_required") {
        if (fbWrap) fbWrap.classList.remove("is-hidden");
        $("#name-err").textContent = "Attempt 1 is already recorded. Please enter your re-attempt feedback above to start your 2nd (final) attempt.";
        if (fbInput) fbInput.focus();
      } else if (err && err.code === "event_closed") {
        $("#name-err").textContent = "The quiz window is currently closed.";
      } else if (err && err.code === "already_used") {
        $("#name-err").textContent = ROUND === 2
          ? "Round 2 has already been completed for this access code."
          : "Maximum attempts (2 of 2) have already been used for this access code.";
      } else if (err && err.code === "invalid_code") {
        $("#name-err").textContent = "Invalid roll number or access code.";
      } else if (err && err.code === "rate_limited") {
        $("#name-err").textContent = "Too many requests — please wait a moment and try again.";
      } else {
        $("#name-err").textContent = "Could not start the quiz. Please check your connection and try again.";
      }
    } finally {
      $("#start-btn").disabled = false;
      $("#start-btn").textContent = (fbWrap && !fbWrap.classList.contains("is-hidden"))
        ? "Start Attempt 2 →"
        : (ROUND === 2 ? "Enter Round 2 →" : "Begin Quiz →");
    }
  }

  async function recoverAccessCode() {
    var roll = SAN.cleanName($("#rec-roll").value).toUpperCase();
    var name = SAN.cleanName($("#rec-name").value);
    var errEl = $("#rec-err");
    var okEl = $("#rec-ok");
    errEl.textContent = "";
    okEl.classList.add("is-hidden");
    okEl.textContent = "";

    if (!ROLL_RE.test(roll)) {
      errEl.textContent = "Please enter a valid Roll Number.";
      $("#rec-roll").focus();
      return;
    }
    if (!name) {
      errEl.textContent = "Please enter your registered Student Name.";
      $("#rec-name").focus();
      return;
    }

    $("#rec-btn").disabled = true;
    $("#rec-btn").textContent = "Searching…";
    try {
      var res = await API.recoverCode(roll, name);
      $("#roll-input").value = res.rollNumber;
      $("#code-input").value = res.code;
      okEl.textContent = "Code found: " + res.code + " (" + res.attemptsUsed + "/" + res.maxAttempts + " attempts used). Auto-filled above!";
      okEl.classList.remove("is-hidden");
    } catch (err) {
      if (err && err.code === "rate_limited") {
        errEl.textContent = "Too many recovery requests — please wait a minute.";
      } else {
        errEl.textContent = "No matching registration found for that Roll Number and Name.";
      }
    } finally {
      $("#rec-btn").disabled = false;
      $("#rec-btn").textContent = "Find My Access Code";
    }
  }

  function currentQ() { return state.questions[state.idx]; }

  function updateTimerVisual(leftMs, totalMs) {
    var ring = $("#timer-ring");
    var arc = $("#timer-arc");
    var secLabel = $("#timer-sec");
    var leftSec = Math.max(0, Math.ceil(leftMs / 1000));
    var ratio = totalMs > 0 ? Math.max(0, Math.min(1, leftMs / totalMs)) : 0;
    var offset = RING_CIRCUMFERENCE * (1 - ratio);

    if (arc) arc.setAttribute("stroke-dashoffset", offset.toFixed(2));
    if (secLabel) secLabel.textContent = leftSec + "s";

    if (ring) {
      var tier = leftSec <= 5 ? " danger" : leftSec <= 10 ? " warn" : "";
      ring.className = "timer-ring" + tier;
    }
  }

  function renderQuestion() {
    var q = currentQ();
    var sec = SECTION_META[q.sec] || { name: "Challenge" };
    var totalQuestions = state.questions.length;
    var isLast = state.idx === totalQuestions - 1;
    state.locked = false;
    clearTimeout(state.advanceId);
    hideToast();

    $("#q-sec").textContent = "Section " + q.sec + " · " + sec.name;
    $("#q-count").textContent = (state.idx + 1) + " / " + totalQuestions;
    $("#progress-fill").style.width = ((state.idx + 1) / totalQuestions * 100).toFixed(2) + "%";
    $("#q-text").textContent = q.text;

    var grid = $("#q-grid");
    var wrap = $("#q-img-wrap");
    var caption = $("#q-img-caption");
    if (q.image) {
      $("#q-img").src = q.image;
      wrap.classList.remove("is-hidden");
      grid.classList.add("has-diagram");
      if (caption) {
        caption.textContent = q.type === "numeric"
          ? "Visual Teaser · Enter the exact number"
          : "Visual Teaser · Click diagram to enlarge";
      }
      $("#q-img").onerror = function () {
        wrap.classList.add("is-hidden");
        grid.classList.remove("has-diagram");
      };
    } else {
      wrap.classList.add("is-hidden");
      grid.classList.remove("has-diagram");
      $("#q-img").removeAttribute("src");
    }

    var ans = $("#answers");
    ans.innerHTML = "";
    ans.className = "answers-grid";
    $("#numeric-box").classList.add("is-hidden");

    if (q.type === "mcq") {
      ans.classList.remove("is-hidden");
      var opts = shuffleCopy(q.options || []);
      q._renderedOptions = opts;
      opts.forEach(function (opt, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "ans-btn";
        b.dataset.optionId = opt.id;
        b.innerHTML = '<span class="ans-key">' + KEYS[i] + "</span><span>" + SAN.escapeHtml(opt.label) + "</span>";
        b.onclick = function () {
          b.classList.add("picked");
          answer(opt.id, false);
        };
        ans.appendChild(b);
      });
    } else if (q.type === "tf") {
      ans.classList.remove("is-hidden");
      ans.classList.add("tf");
      var tfOpts = q.options || [
        { id: "opt-true", label: "True" },
        { id: "opt-false", label: "False" }
      ];
      q._renderedOptions = tfOpts;
      tfOpts.forEach(function (opt, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "ans-btn";
        b.dataset.optionId = opt.id;
        b.innerHTML = '<span class="ans-key">' + (i === 0 ? "T" : "F") + "</span><span>" + SAN.escapeHtml(opt.label) + "</span>";
        b.onclick = function () {
          b.classList.add("picked");
          answer(opt.id, false);
        };
        ans.appendChild(b);
      });
    } else {
      ans.classList.add("is-hidden");
      $("#numeric-box").classList.remove("is-hidden");
      var input = $("#num-input");
      var submitBtn = $("#num-submit");
      input.value = "";
      input.disabled = false;
      submitBtn.disabled = false;
      submitBtn.textContent = isLast ? "Submit Attempt ✓" : "Next Question →";
      submitBtn.onclick = function () { submitNumeric(); };
      input.onkeydown = function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          submitNumeric();
        }
      };
      setTimeout(function () { try { input.focus(); } catch (e) {} }, 120);
    }

    var totalMs = q.timeLimitSec * 1000;
    updateTimerVisual(totalMs, totalMs);
    state.qStart = Date.now();
    var t0 = Date.now();
    clearInterval(state.timerId);
    state.timerId = setInterval(function () {
      var left = totalMs - (Date.now() - t0);
      if (left < 0) left = 0;
      updateTimerVisual(left, totalMs);
      if (left <= 0) {
        clearInterval(state.timerId);
        if (!state.locked) answer(null, true);
      }
    }, 100);
  }

  function submitNumeric() {
    if (state.locked) return;
    var raw = ($("#num-input").value || "").trim();
    if (!raw || isNaN(parseInt(raw, 10))) {
      showToast("Enter the exact number before submitting.", "warn");
      $("#num-input").focus();
      return;
    }
    answer(null, false);
  }

  function lockAnswers() {
    state.locked = true;
    clearInterval(state.timerId);
    document.querySelectorAll("#answers .ans-btn").forEach(function (b) { b.disabled = true; });
    $("#num-input").disabled = true;
    $("#num-submit").disabled = true;
  }

  async function sendCheckAndAdvance(q, payload, timedOut) {
    pendingRetry = null;
    var minDelayPromise = timedOut
      ? new Promise(function (r) { state.advanceId = setTimeout(r, 1400); })
      : Promise.resolve();

    if (timedOut) {
      showToast("Time up — this question scores 0. Moving on…", "warn");
    }

    try {
      await Promise.all([API.checkAnswer(q.id, payload), minDelayPromise]);
      state.recorded[state.idx] = true;
      next();
    } catch (err) {
      state.recorded[state.idx] = false;
      var msg = "Connection issue while saving your response. Click Retry to save before continuing.";
      if (err && err.code === "offline") {
        msg = "You appear to be offline — reconnect to retry automatically (or click Retry).";
      } else if (err && err.code === "rate_limited") {
        msg = "Server is busy — click Retry in a moment to save your answer.";
      }
      pendingRetry = function () { sendCheckAndAdvance(q, payload, false); };
      showToast(msg, "err", pendingRetry);
    }
  }

  async function answer(pickedOptionId, timedOut) {
    if (state.locked) return;
    var q = currentQ();
    lockAnswers();

    var elapsed = Date.now() - state.qStart;
    state.ms += elapsed;

    var payload;
    if (timedOut) {
      payload = { kind: "timeout" };
    } else if (q.type === "numeric") {
      var v = parseInt($("#num-input").value, 10);
      payload = isNaN(v) ? { kind: "timeout" } : { kind: "value", value: v };
    } else if (pickedOptionId) {
      payload = { kind: "option", optionId: pickedOptionId };
    } else {
      payload = { kind: "timeout" };
    }

    await sendCheckAndAdvance(q, payload, timedOut);
  }

  function next() {
    state.idx += 1;
    if (state.idx >= state.questions.length) finish();
    else renderQuestion();
  }

  async function submitFinalAttempt() {
    var retryBtn = $("#retry-submit-btn");
    var statusEl = $("#r-status");
    var statusText = $("#r-status-text");
    var spinner = $("#r-spinner");
    pendingRetry = null;

    if (retryBtn) {
      retryBtn.classList.add("is-hidden");
      retryBtn.disabled = true;
    }
    if (statusEl) statusEl.className = "submit-status";
    if (spinner) spinner.classList.remove("is-hidden");
    if (statusText) statusText.textContent = "Submitting attempt to server…";

    try {
      var clampedMs = Math.max(60000, Math.min(1000000, Math.round(state.ms)));
      await API.submitQuiz(clampedMs);
      state.finished = true;
      if (spinner) spinner.classList.add("is-hidden");
      if (statusEl) statusEl.className = "submit-status ok";
      if (statusText) statusText.textContent = "✓ Attempt submitted successfully";
    } catch (err) {
      if (spinner) spinner.classList.add("is-hidden");
      var msg = "Could not confirm submission with server.";
      var canRetry = true;
      var okState = false;
      if (err && err.code === "offline") {
        msg = "You appear to be offline — reconnect and click Retry Submission.";
      } else if (err && err.code === "event_closed") {
        msg = "Event window is closed — submission could not be recorded.";
        canRetry = false;
      } else if (err && err.code === "replay_detected") {
        state.finished = true;
        msg = "✓ Attempt submitted successfully";
        canRetry = false;
        okState = true;
      } else if (err && (err.code === "invalid_request" || err.code === "incomplete_attempt" || err.code === "attempt_not_found")) {
        msg = "Submission rejected by server (" + err.code + ").";
        canRetry = false;
      }
      if (statusEl) statusEl.className = "submit-status " + (okState ? "ok" : "err");
      if (statusText) statusText.textContent = msg;
      if (canRetry && retryBtn) {
        pendingRetry = submitFinalAttempt;
        retryBtn.classList.remove("is-hidden");
        retryBtn.disabled = false;
      }
    }
  }

  async function finish() {
    clearInterval(state.timerId);
    clearTimeout(state.advanceId);
    var totalQuestions = state.questions.length;
    $("#r-answered").textContent = totalQuestions + "/" + totalQuestions;
    $("#r-time").textContent = fmtTime(state.ms);
    $("#r-sub").textContent = state.name + " (" + state.rollNumber + "), your responses have been recorded. Correct answers and individual marks are kept private.";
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

  $("#q-img-wrap").onclick = function () { openModal($("#q-img").src); };
  $("#img-modal").onclick = closeModal;

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("#img-modal").classList.contains("is-hidden")) {
      closeModal();
      return;
    }
    if (!$("#screen-question").classList.contains("active") || !state || state.locked) return;
    var q = currentQ();
    if (!q) return;

    if (q.type === "mcq" && ["1", "2", "3", "4"].indexOf(e.key) !== -1) {
      var idx = Number(e.key) - 1;
      var opt = (q._renderedOptions || [])[idx];
      if (opt) {
        var btn = document.querySelectorAll("#answers .ans-btn")[idx];
        if (btn) btn.classList.add("picked");
        answer(opt.id, false);
      }
    } else if (q.type === "tf" && (e.key === "t" || e.key === "T" || e.key === "f" || e.key === "F")) {
      var wantId = (e.key === "t" || e.key === "T") ? "opt-true" : "opt-false";
      var tfBtn = document.querySelector('#answers .ans-btn[data-option-id="' + wantId + '"]');
      if (tfBtn) tfBtn.classList.add("picked");
      answer(wantId, false);
    }
  });

  $("#start-btn").onclick = startQuiz;
  if ($("#forgot-toggle")) {
    $("#forgot-toggle").onclick = function () {
      $("#recover-panel").classList.toggle("is-hidden");
      if (!$("#recover-panel").classList.contains("is-hidden")) {
        if ($("#roll-input").value && !$("#rec-roll").value) {
          $("#rec-roll").value = $("#roll-input").value;
        }
        $("#rec-roll").focus();
      }
    };
  }
  if ($("#rec-btn")) {
    $("#rec-btn").onclick = recoverAccessCode;
  }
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
})();