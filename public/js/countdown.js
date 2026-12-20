(function () {
  "use strict";
  var cfg = window.QUIZ_CONFIG;
  var START = new Date(cfg.EVENT_START);
  var END = new Date(cfg.EVENT_END);
  function cd(id) { return document.getElementById(id); }
  var el = {
    d: cd("cd-d"),
    h: cd("cd-h"),
    m: cd("cd-m"),
    s: cd("cd-s"),
    label: cd("cd-label"),
    status: cd("cd-status")
  };
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function setStatus(cls, text) {
    if (!el.status) return;
    el.status.className = "status-pill " + cls;
    el.status.textContent = text;
  }
  function tick() {
    var now = new Date();
    var target = now < START ? START : END;
    var diff = target - now;
    if (now >= START && now < END) {
      el.d.textContent = "00"; el.h.textContent = "00"; el.m.textContent = "00"; el.s.textContent = "00";
      setStatus("live", "🟢 Event Window Open");
      el.label.innerHTML = "🟢 <b>The quiz window is OPEN right now</b> — closes at 8:00 PM IST today.";
      return;
    }
    if (diff <= 0) {
      el.d.textContent = "00"; el.h.textContent = "00"; el.m.textContent = "00"; el.s.textContent = "00";
      setStatus("closed", "🏁 Event Concluded");
      el.label.innerHTML = "✅ <b>The event window has closed.</b> Thanks for playing — see you at the next one!";
      clearInterval(timer);
      return;
    }
    setStatus("soon", "⏳ Upcoming Event");
    var s = Math.floor(diff / 1000);
    el.d.textContent = pad(Math.floor(s / 86400));
    el.h.textContent = pad(Math.floor(s % 86400 / 3600));
    el.m.textContent = pad(Math.floor(s % 3600 / 60));
    el.s.textContent = pad(s % 60);
    el.label.textContent = now < START
      ? "Until the quiz opens — Tue 22 Dec 2026, 10:00 AM IST"
      : "Until the window closes — Tue 22 Dec 2026, 8:00 PM IST";
  }
  var timer = setInterval(tick, 1000);
  tick();
})();
