/* editorial-ui.js — liga o acordeão numerado ao diagrama SVG.
   Sem dependências e sem guardar nada no navegador. */
(function () {
  'use strict';
  var narrow = window.matchMedia('(max-width: 859px)');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function all(root, selector) {
    return Array.prototype.slice.call(root.querySelectorAll(selector));
  }

  function init(root) {
    var triggers = all(root, '[data-ed-trigger]');
    var targets = all(root, '[data-ed-target]');

    function ids(el) { return el.getAttribute('data-ed-target').split(' '); }

    function show(id) {
      triggers.forEach(function (btn) {
        var on = btn.getAttribute('data-ed-trigger') === id;
        btn.setAttribute('aria-expanded', String(on));
        btn.closest('li').classList.toggle('on', on);
      });
      targets.forEach(function (el) {
        var on = ids(el).indexOf(id) > -1;
        el.classList.toggle('on', on);
        if (el.getAttribute('role') === 'button') el.setAttribute('aria-pressed', String(on));
      });
    }

    function pick(id) {
      show(id);
      var btn = root.querySelector('[data-ed-trigger="' + id + '"]');
      if (!btn || !narrow.matches) return;
      setTimeout(function () {
        btn.closest('li').scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'nearest' });
      }, 380);
    }

    triggers.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') === 'true';
        show(open ? '' : btn.getAttribute('data-ed-trigger'));
      });
    });

    targets.forEach(function (el) {
      var id = ids(el)[0];
      el.addEventListener('click', function () { pick(id); });
      // Só os grupos <g> entram na ordem de tabulação; traços soltos são apenas clicáveis.
      if (el.tagName.toLowerCase() !== 'g') return;
      var title = root.querySelector('[data-ed-trigger="' + id + '"] .t');
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      if (title) el.setAttribute('aria-label', title.textContent);
      el.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        pick(id);
      });
    });

    var first = root.querySelector('li.on [data-ed-trigger]');
    show(first ? first.getAttribute('data-ed-trigger') : '');
  }

  all(document, '[data-ed-interactive]').forEach(init);

  /* Barra fixa mobile (Agendar + WhatsApp com contexto da página) */
  if (!document.querySelector('.ed-mobile-bar') && document.querySelector('.ed-header')) {
    var headerCta = document.querySelector('.ed-header [data-agendar]');
    var mainCta = document.querySelector('.ed-article [data-agendar]');
    var refCta = mainCta || headerCta;
    var loc = (refCta && refCta.getAttribute('data-agendar-local')) || 'meridional_vitoria';
    var pay = (refCta && refCta.getAttribute('data-agendar-payment')) || '';
    var pageHeading = document.querySelector('.ed-article h1');
    var pageLabel = pageHeading ? pageHeading.textContent.trim().slice(0, 70) : 'consulta';
    var waText = 'Olá, vim pela página "' + pageLabel + '" do site e gostaria de agendar com o Dr. Leonardo Peron.';
    var bar = document.createElement('div');
    bar.className = 'ed-mobile-bar';
    bar.setAttribute('aria-label', 'Ações rápidas de agendamento');
    var agBtn = document.createElement('button');
    agBtn.type = 'button';
    agBtn.className = 'ed-btn ed-btn-primary';
    agBtn.setAttribute('data-agendar', '');
    if (loc) agBtn.setAttribute('data-agendar-local', loc);
    if (pay) agBtn.setAttribute('data-agendar-payment', pay);
    agBtn.textContent = 'Agendar';
    var waBtn = document.createElement('a');
    waBtn.className = 'ed-btn ed-btn-ghost';
    waBtn.href = 'https://wa.me/5527992672492?text=' + encodeURIComponent(waText);
    waBtn.target = '_blank';
    waBtn.rel = 'noopener';
    waBtn.textContent = 'WhatsApp';
    bar.appendChild(agBtn);
    bar.appendChild(waBtn);
    document.body.appendChild(bar);
  }
})();
