(function () {
  "use strict";
  var BASE = window.QUIZ_CONFIG.API_BASE;

  async function requestJson(path, options) {
    var res = await fetch(BASE + path, Object.assign({
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" }
    }, options || {}));

    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      var err = new Error((data && data.error) || ("http_" + res.status));
      err.status = res.status;
      err.code = data && data.error ? data.error : "request_failed";
      throw err;
    }
    return data;
  }

  window.QUIZ_API = Object.freeze({
    registerStudent: function (payload) {
      return requestJson("/register", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    startQuiz: function (rollNumber, code) {
      return requestJson("/start", {
        method: "POST",
        body: JSON.stringify({ rollNumber: rollNumber, code: code })
      });
    },
    checkAnswer: function (qid, answer) {
      return requestJson("/check", {
        method: "POST",
        body: JSON.stringify({ qid: qid, answer: answer })
      });
    },
    submitQuiz: function (totalMs) {
      return requestJson("/submit", {
        method: "POST",
        body: JSON.stringify({ totalMs: totalMs })
      });
    }
  });
})();
