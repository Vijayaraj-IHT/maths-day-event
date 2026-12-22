(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };

  // Interactive teaser puzzle: Fibonacci sequence 1, 1, 2, 3, 5, 8, ? -> 13
  var teaserInput = $("#teaser-input");
  var teaserBtn = $("#teaser-check");
  var teaserMsg = $("#teaser-msg");

  function checkTeaser() {
    if (!teaserInput || !teaserMsg) return;
    var val = Number((teaserInput.value || "").trim());
    if (!teaserInput.value.trim() || Number.isNaN(val)) {
      teaserMsg.className = "teaser-msg bad";
      teaserMsg.textContent = "Enter a number to check your intuition.";
      return;
    }
    if (val === 13) {
      teaserMsg.className = "teaser-msg ok";
      teaserMsg.textContent = "Spot on! 5 + 8 = 13 (Fibonacci sequence). Ready for all 40!";
    } else {
      teaserMsg.className = "teaser-msg bad";
      teaserMsg.textContent = "Not quite — add the previous two terms together and try again.";
    }
  }

  if (teaserBtn) teaserBtn.addEventListener("click", checkTeaser);
  if (teaserInput) {
    teaserInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") checkTeaser();
    });
  }

  // FAQ Accordion
  document.querySelectorAll(".faq-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var expanded = btn.getAttribute("aria-expanded") === "true";
      var panelId = btn.getAttribute("aria-controls");
      var panel = panelId ? document.getElementById(panelId) : null;
      btn.setAttribute("aria-expanded", expanded ? "false" : "true");
      if (panel) panel.hidden = expanded;
    });
  });

  // Scroll fade-in
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("is-visible"); });
  }
})();
