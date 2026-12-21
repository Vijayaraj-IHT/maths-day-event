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

  var fieldIds = ["#reg-name", "#reg-roll", "#reg-year", "#reg-dept", "#reg-sec", "#reg-attend"];

  function clearErrors() {
    $("#reg-err").textContent = "";
    fieldIds.forEach(function (sel) {
      var el = $(sel);
      if (el) {
        el.classList.remove("field-err");
        el.removeAttribute("aria-invalid");
      }
    });
  }

  function showFieldError(selector, message) {
    $("#reg-err").textContent = message;
    var el = $(selector);
    if (el) {
      el.classList.add("field-err");
      el.setAttribute("aria-invalid", "true");
      el.focus();
    }
  }

  fieldIds.forEach(function (sel) {
    var el = $(sel);
    if (!el) return;
    el.addEventListener("input", function () {
      el.classList.remove("field-err");
      el.removeAttribute("aria-invalid");
    });
    el.addEventListener("change", function () {
      el.classList.remove("field-err");
      el.removeAttribute("aria-invalid");
    });
  });

  $("#reg-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var errEl = $("#reg-err");
    clearErrors();

    var nameCheck = SAN.validateName($("#reg-name").value);
    if (!nameCheck.ok) {
      showFieldError("#reg-name", "Student Name: " + nameCheck.error);
      return;
    }

    var roll = SAN.cleanName($("#reg-roll").value).toUpperCase();
    if (!ROLL_RE.test(roll)) {
      showFieldError("#reg-roll", "Roll Number: Enter 4–20 letters, digits, or hyphens (e.g. 24CSE042).");
      return;
    }

    var year = $("#reg-year").value;
    if (!year) {
      showFieldError("#reg-year", "Year: Please select your year.");
      return;
    }

    var dept = SAN.cleanName($("#reg-dept").value);
    if (dept.length < 2) {
      showFieldError("#reg-dept", "Department: Please enter your department.");
      return;
    }

    var section = $("#reg-sec").value;
    if (!section) {
      showFieldError("#reg-sec", "Class Section: Please select A, B, or C.");
      return;
    }

    var attending = $("#reg-attend").value;
    if (!attending) {
      showFieldError("#reg-attend", "Quiz Attendance: Please select Yes or No.");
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
        showFieldError("#reg-roll", "This roll number is already registered. Each student may register only once.");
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
