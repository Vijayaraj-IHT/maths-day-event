(function () {
  "use strict";
  var NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,23}$/u;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function cleanName(raw) {
    var s = String(raw || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F]/g, "").trim();
    return s;
  }

  function validateName(raw) {
    var s = cleanName(raw);
    if (s.length < 2) return { ok: false, error: "Please enter at least 2 characters.", value: s };
    if (!NAME_RE.test(s)) {
      return { ok: false, error: "Use letters, numbers, spaces, dots, hyphens, or underscores only (max 24).", value: s };
    }
    return { ok: true, error: "", value: s };
  }

  window.QUIZ_SANITIZE = Object.freeze({
    escapeHtml: escapeHtml,
    cleanName: cleanName,
    validateName: validateName
  });
})();
