// SPDX-License-Identifier: MIT
// The docs site and the examples gallery: a copy button on every code block, tabs for the examples' code, and a menu that
// starts closed on a phone. Without this script every page still reads in full.
(function () {
  var COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  var DONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';

  var side = document.querySelector('details.side');
  if (side && window.matchMedia('(max-width: 899px)').matches) side.open = false;

  // tabs: the arrow keys move between them, as in the ARIA tabs pattern
  document.querySelectorAll('.tabs').forEach(function (tabs) {
    var buttons = Array.prototype.slice.call(tabs.querySelectorAll('[role="tab"]'));
    var panels = buttons.map(function (b) {
      return document.getElementById(b.getAttribute('aria-controls'));
    });
    function select(at) {
      buttons.forEach(function (b, i) {
        b.setAttribute('aria-selected', i === at ? 'true' : 'false');
        b.tabIndex = i === at ? 0 : -1;
        panels[i].hidden = i !== at;
      });
    }
    buttons.forEach(function (b, i) {
      b.addEventListener('click', function () {
        select(i);
      });
      b.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var next = (i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length;
        select(next);
        buttons[next].focus();
      });
    });
    var list = tabs.querySelector('[role="tablist"]');
    if (list) list.hidden = false;
    select(0);
  });

  // a code block or a wide table that scrolls sideways can be reached and scrolled with the keyboard
  document.querySelectorAll('pre, main > table').forEach(function (box) {
    if (box.scrollWidth > box.clientWidth) box.tabIndex = 0;
  });

  if (!navigator.clipboard) return;
  document.querySelectorAll('pre').forEach(function (pre) {
    if (pre.closest('.demo')) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy';
    button.title = 'Copy';
    button.setAttribute('aria-label', 'Copy this code');
    button.innerHTML = COPY;
    button.addEventListener('click', function () {
      var code = pre.querySelector('code') || pre;
      navigator.clipboard.writeText(code.textContent.replace(/\n$/, '')).then(function () {
        button.innerHTML = DONE;
        button.title = 'Copied';
        button.setAttribute('aria-label', 'Copied');
        setTimeout(function () {
          button.innerHTML = COPY;
          button.title = 'Copy';
          button.setAttribute('aria-label', 'Copy this code');
        }, 1500);
      });
    });
    pre.appendChild(button);
  });
})();
