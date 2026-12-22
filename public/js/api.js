(function () {
  "use strict";
  var BASE = window.QUIZ_CONFIG.API_BASE;

  async function requestJson(path, options) {
    var opts = options || {};
    var maxAttempts = opts.retryOnNetwork ? 2 : 1;
    var lastErr = null;

    for (var attempt = 0; attempt < maxAttempts; attempt++) {
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
      try {
        var res = await fetch(BASE + path, Object.assign({
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          signal: ctrl ? ctrl.signal : undefined
        }, opts));
        if (timer) clearTimeout(timer);

        var data = null;
        try { data = await res.json(); } catch (e) { data = null; }
        if (!res.ok) {
          var err = new Error((data && data.error) || ("http_" + res.status));
          err.status = res.status;
          err.code = data && data.error ? data.error : "request_failed";
          if (res.status >= 500 && attempt + 1 < maxAttempts) {
            lastErr = err;
            await new Promise(function (r) { setTimeout(r, 400); });
            continue;
          }
          throw err;
        }
        return data;
      } catch (e2) {
        if (timer) clearTimeout(timer);
        if (e2 && e2.status && e2.status < 500) {
          throw e2;
        }
        lastErr = e2;
        if (attempt + 1 < maxAttempts) {
          await new Promise(function (r) { setTimeout(r, 400); });
          continue;
        }
        var netErr = new Error((lastErr && lastErr.message) || "network_error");
        netErr.code = (typeof navigator !== "undefined" && navigator.onLine === false)
          ? "offline"
          : (lastErr && lastErr.code) || "network_error";
        throw netErr;
      }
    }
    throw lastErr;
  }

  window.QUIZ_API = Object.freeze({
    registerStudent: function (payload) {
      return requestJson("/register", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    startQuiz: function (rollNumber, code, reattemptFeedback) {
      var body = { rollNumber: rollNumber, code: code };
      if (reattemptFeedback) body.reattemptFeedback = reattemptFeedback;
      return requestJson("/start", {
        method: "POST",
        body: JSON.stringify(body)
      });
    },
    startRound2: function (rollNumber, code) {
      return requestJson("/round2-start", {
        method: "POST",
        body: JSON.stringify({ rollNumber: rollNumber, code: code })
      });
    },
    recoverCode: function (rollNumber, name) {
      return requestJson("/recover-code", {
        method: "POST",
        body: JSON.stringify({ rollNumber: rollNumber, name: name })
      });
    },
    checkAnswer: function (qid, answer) {
      return requestJson("/check", {
        method: "POST",
        retryOnNetwork: true,
        body: JSON.stringify({ qid: qid, answer: answer })
      });
    },
    submitQuiz: function (totalMs) {
      return requestJson("/submit", {
        method: "POST",
        retryOnNetwork: true,
        body: JSON.stringify({ totalMs: totalMs })
      });
    }
  });
})();
