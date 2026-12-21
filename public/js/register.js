(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var SAN = window.QUIZ_SANITIZE;
  var API = window.QUIZ_API;

  var ROLL_RE = /^[A-Z0-9][A-Z0-9-]{3,19}$/;

  function show(id) {
    document.querySelectorAll(".screen").forEach(function (s) { s.classList.remove("active"); });
    $(id).classList.add("active");
    window.scrollTo(0, 0);
  }

  $("#reg-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var errEl = $("#reg-err");
    errEl.textContent = "";

    var nameCheck = SAN.validateName($("#reg-name").value);
    if (!nameCheck.ok) {
      errEl.textContent = nameCheck.error;
      return;
    }

    var roll = SAN.cleanName($("#reg-roll").value).toUpperCase();
    if (!ROLL_RE.test(roll)) {
      errEl.textContent = "Enter a valid roll number (4–20 letters, digits, or hyphens).";
      return;
    }

    var year = $("#reg-year").value;
    if (!year) {
      errEl.textContent = "Please select your year.";
      return;
    }

    var dept = SAN.cleanName($("#reg-dept").value);
    if (dept.length < 2) {
      errEl.textContent = "Please enter your department.";
      return;
    }

    var section = $("#reg-sec").value;
    if (!section) {
      errEl.textContent = "Please select your class section (A, B, or C).";
      return;
    }

    var attending = $("#reg-attend").value;
    if (!attending) {
      errEl.textContent = "Please select Yes or No for quiz attendance.";
      return;
    }

    var btn = $("#reg-submit");
    btn.disabled = true;

    try {
      var res = await API.registerStudent({
        name: nameCheck.value,
        rollNumber: roll,
        year: year,
        department: dept,
        section: section,
        attending: attending
      });

      if (res.attending === "Yes" && res.accessCode) {
        $("#reg-code").textContent = res.accessCode;
        $("#sec2-roll").textContent = res.rollNumber;
        try {
          window.sessionStorage.setItem("quiz_prefill", JSON.stringify({
            roll: res.rollNumber,
            code: res.accessCode
          }));
        } catch (errStore) {}
        $("#go-quiz-link").href = "quiz.html";
        show("#screen-code");
      } else {
        show("#screen-no");
      }
    } catch (err) {
      if (err && err.code === "duplicate_roll_number") {
        errEl.textContent = "This roll number is already registered. Each student may register only once.";
      } else if (err && err.code === "rate_limited") {
        errEl.textContent = "Too many requests — please wait a moment and try again.";
      } else {
        errEl.textContent = "Registration failed. Please check your details and try again.";
      }
    } finally {
      btn.disabled = false;
    }
  });

  $("#copy-code-btn").addEventListener("click", function () {
    var code = $("#reg-code").textContent;
    if (!code || code === "--------") return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () {
        $("#copy-code-btn").textContent = "✅ Copied!";
        setTimeout(function () { $("#copy-code-btn").textContent = "📋 Copy Code"; }, 2000);
      }).catch(function () {});
    }
  });
})();
