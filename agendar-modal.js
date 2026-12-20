/* Modal de pré-agendamento — Dr. Leonardo Peron (site estático)
   Sem dependências. Sem localStorage/sessionStorage. Nada sensível é gravado no navegador. */
(function () {
  'use strict';

  var BOOKING_ENDPOINT = 'https://copiloto-otorrino--consultoriodrleonardo-d4244.us-east4.hosted.app/api/public/booking-request';
  var WHATSAPP_NUMBER = '5527992672492';
  var WA_BASE = 'https://wa.me/' + WHATSAPP_NUMBER;
  var WA_DEFAULT_TEXT = 'Olá, gostaria de agendar uma consulta com o Dr. Leonardo Peron.';
  var REQUEST_TIMEOUT_MS = 15000;

  var MERIDIONAL_INSURANCES = [
    'Bradesco Saúde',
    'SulAmérica Saúde',
    'Porto Seguro Saúde',
    'Caixa Saúde',
    'GEAP',
    'Postal Saúde',
    'Life Empresarial',
    'SEPACO',
    'PASA',
    'CESAN',
    'Vale do Rio Doce',
    'FUSMA (Marinha)',
    'Outro convênio (consultar reembolso / particular R$ 350)'
  ];
  var COOLMEIA_INSURANCES = ['Banescaixa', 'Meridional', 'Best Senior', 'Bradesco', 'Outro'];

  var LOCATIONS = {
    meridional_vitoria: {
      id: 'meridional_vitoria',
      label: 'Meridional Vitória',
      desc: 'Terças à tarde · particular R$ 350 ou convênios',
      allowConvenio: true,
      allowParticular: true,
      insurances: MERIDIONAL_INSURANCES,
      periods: ['Próxima terça (tarde)', 'Outra terça (tarde)', 'Qualquer horário disponível'],
      periodLabel: 'Melhor dia/turno (terças à tarde)'
    },
    coolmeia_serra: {
      id: 'coolmeia_serra',
      label: 'Coolmeia (Serra)',
      desc: 'Quintas, 12h–17h30 · convênios em confirmação',
      allowConvenio: true,
      allowParticular: true,
      insurances: COOLMEIA_INSURANCES,
      periods: ['Próxima quinta (12h–17h30)', 'Outra quinta (12h–17h30)', 'Qualquer horário disponível'],
      periodLabel: 'Melhor dia/turno (quintas, 12h–17h30)'
    },
    domiciliar: {
      id: 'domiciliar',
      label: 'Atendimento Domiciliar',
      desc: 'Grande Vitória · particular',
      allowConvenio: false,
      allowParticular: true,
      insurances: [],
      periods: ['Dia útil', 'Fim de semana', 'A combinar'],
      periodLabel: 'Melhor dia/turno para a visita'
    },
    otovix_lista_espera: {
      id: 'otovix_lista_espera',
      label: 'Otovix Vila Velha',
      desc: 'Em breve — avisar quando abrir',
      allowConvenio: false,
      allowParticular: true,
      insurances: [],
      periods: ['Lista de espera'],
      periodLabel: 'Lista de espera',
      waitlist: true
    }
  };

  var LOCATION_ORDER = ['meridional_vitoria', 'coolmeia_serra', 'domiciliar', 'otovix_lista_espera'];

  var PAYMENT_LABEL = { convenio: 'Convênio', particular: 'Particular' };

  var state = {
    loc: null,
    payment: null,
    insurance: '',
    period: '',
    step: 1,
    sending: false,
    lastSafe: null
  };

  var els = null;
  var lastFocused = null;
  var built = false;

  /* ---------- utilidades ---------- */
  function digitsOnly(v) { return String(v || '').replace(/\D/g, ''); }
  function waLink(text) { return WA_BASE + '?text=' + encodeURIComponent(text); }

  function maskPhone(v) {
    var d = digitsOnly(v).slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
    if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
  }

  function maskCpf(v) {
    var d = digitsOnly(v).slice(0, 11);
    var out = d.slice(0, 3);
    if (d.length > 3) out += '.' + d.slice(3, 6);
    if (d.length > 6) out += '.' + d.slice(6, 9);
    if (d.length > 9) out += '-' + d.slice(9, 11);
    return out;
  }

  function isValidCpf(v) {
    var c = digitsOnly(v);
    if (c.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(c)) return false;
    var i, sum, mod;
    for (i = 0; i < 2; i++) {
      sum = 0;
      for (var j = 0; j < 9 + i; j++) sum += parseInt(c.charAt(j), 10) * (10 + i - j);
      mod = (sum * 10) % 11;
      if (mod === 10) mod = 0;
      if (mod !== parseInt(c.charAt(9 + i), 10)) return false;
    }
    return true;
  }

  function parseIsoDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return null;
    var p = iso.split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    var dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function ageInYears(iso) {
    var birth = parseIsoDate(iso);
    if (!birth) return null;
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (birth > today) return -1;
    var age = today.getFullYear() - birth.getFullYear();
    var m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    if (age > 130) return null;
    return age;
  }

  function todayIso() {
    var n = new Date();
    var mm = String(n.getMonth() + 1).padStart(2, '0');
    var dd = String(n.getDate()).padStart(2, '0');
    return n.getFullYear() + '-' + mm + '-' + dd;
  }

  /* ---------- construção do DOM ---------- */
  function build() {
    if (built) return;
    built = true;

    var root = document.createElement('div');
    root.className = 'agm-backdrop';
    root.hidden = true;
    root.innerHTML =
      '<div class="agm-dialog" role="dialog" aria-modal="true" aria-labelledby="agm-title" tabindex="-1">' +
        '<div class="agm-head">' +
          '<div class="agm-head-txt">' +
            '<span class="agm-kicker">Pré-agendamento</span>' +
            '<h2 class="agm-title" id="agm-title">Agendar consulta</h2>' +
          '</div>' +
          '<button type="button" class="agm-close" data-agm-close aria-label="Fechar">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="agm-body">' +
          '<div class="agm-alert agm-alert-error" data-agm-error role="alert" hidden></div>' +

          /* PASSO 1 */
          '<div data-agm-step="1">' +
            '<fieldset class="agm-group">' +
              '<legend class="agm-legend">1. Onde prefere ser atendido?</legend>' +
              '<div class="agm-grid2" data-agm-locations></div>' +
            '</fieldset>' +
            '<fieldset class="agm-group" data-agm-payment-group>' +
              '<legend class="agm-legend">2. Forma de atendimento</legend>' +
              '<div class="agm-chips" data-agm-payments></div>' +
              '<p class="agm-note" data-agm-payment-note hidden></p>' +
            '</fieldset>' +
            '<div class="agm-field" data-agm-insurance-field hidden>' +
              '<label for="agm-insurance" data-agm-insurance-label>Convênio</label>' +
              '<select class="agm-select" id="agm-insurance" data-agm-insurance autocomplete="off"></select>' +
              '<p class="agm-note" data-agm-insurance-note hidden></p>' +
            '</div>' +
            '<fieldset class="agm-group" data-agm-period-group>' +
              '<legend class="agm-legend" data-agm-period-legend>3. Melhor dia/turno</legend>' +
              '<div class="agm-chips" data-agm-periods></div>' +
            '</fieldset>' +
            '<p class="agm-note" data-agm-otovix-note hidden>Unidade Otovix Vila Velha <b>em breve</b>. Deixe seus dados para entrarmos em contato quando abrirmos.</p>' +
            '<div class="agm-actions">' +
              '<button type="button" class="agm-btn agm-btn-primary agm-btn-block" data-agm-next>Continuar</button>' +
            '</div>' +
          '</div>' +

          /* PASSO 2 */
          '<div data-agm-step="2" hidden>' +
            '<button type="button" class="agm-back-link" data-agm-back>← Voltar e alterar local ou horário</button>' +
            '<div class="agm-summary" data-agm-summary></div>' +
            '<p class="agm-note agm-note-warn" data-agm-step2-otovix hidden>Pedido para a <b>lista de espera do Otovix Vila Velha (em breve)</b>. Avisaremos no WhatsApp quando abrirmos.</p>' +
            '<form data-agm-form novalidate autocomplete="on">' +
              '<div class="agm-field">' +
                '<label for="agm-name">Nome completo <span class="req" aria-hidden="true">*</span></label>' +
                '<input class="agm-input" id="agm-name" name="patientName" type="text" autocomplete="name" required minlength="3" maxlength="120" placeholder="Como está no documento">' +
              '</div>' +
              '<div class="agm-field">' +
                '<label for="agm-whatsapp">WhatsApp com DDD <span class="req" aria-hidden="true">*</span></label>' +
                '<input class="agm-input" id="agm-whatsapp" name="whatsapp" type="tel" inputmode="tel" autocomplete="tel-national" required placeholder="(27) 99999-9999" maxlength="16">' +
              '</div>' +
              '<div class="agm-grid2">' +
                '<div class="agm-field">' +
                  '<label for="agm-birth">Data de nascimento <span class="req" aria-hidden="true">*</span></label>' +
                  '<input class="agm-input" id="agm-birth" name="birthDate" type="date" max="' + todayIso() + '" required>' +
                '</div>' +
                '<div class="agm-field">' +
                  '<label for="agm-cpf">CPF <span class="req" aria-hidden="true">*</span></label>' +
                  '<input class="agm-input" id="agm-cpf" name="cpf" type="text" inputmode="numeric" autocomplete="off" required placeholder="000.000.000-00" maxlength="14">' +
                '</div>' +
              '</div>' +
              '<div class="agm-field" data-agm-guardian-field hidden>' +
                '<label for="agm-guardian">Nome do responsável <span class="req" aria-hidden="true">*</span></label>' +
                '<input class="agm-input" id="agm-guardian" name="guardianName" type="text" autocomplete="off" minlength="3" maxlength="120" placeholder="Mãe, pai ou responsável legal">' +
                '<span class="agm-hint" data-agm-guardian-hint></span>' +
              '</div>' +
              '<div class="agm-field">' +
                '<label for="agm-address">Endereço completo <span class="req" aria-hidden="true">*</span></label>' +
                '<textarea class="agm-input" id="agm-address" name="address" rows="2" autocomplete="street-address" required minlength="5" maxlength="240" placeholder="Rua, número, bairro, cidade"></textarea>' +
              '</div>' +
              '<div class="agm-field" data-agm-card-field hidden>' +
                '<label for="agm-card">Número da carteirinha do convênio <span class="opt">(opcional)</span></label>' +
                '<input class="agm-input" id="agm-card" name="insuranceCard" type="text" autocomplete="off" maxlength="60" placeholder="Se tiver em mãos">' +
              '</div>' +
              '<input class="agm-hp" type="text" name="website" data-agm-website tabindex="-1" autocomplete="off" aria-hidden="true" placeholder="">' +
              '<label class="agm-check">' +
                '<input type="checkbox" name="lgpdConsent" data-agm-lgpd required>' +
                '<span>Autorizo o uso destes dados exclusivamente para o agendamento da minha consulta com o Dr. Leonardo Peron.</span>' +
              '</label>' +
              '<div class="agm-actions">' +
                '<button type="submit" class="agm-btn agm-btn-primary agm-btn-block" data-agm-submit>Enviar pedido de agendamento</button>' +
              '</div>' +
              '<div class="agm-actions" data-agm-error-actions hidden>' +
                '<a class="agm-btn agm-btn-wa agm-btn-block" data-agm-wa-fallback href="' + waLink(WA_DEFAULT_TEXT) + '" target="_blank" rel="noopener">Enviar pedido pelo WhatsApp</a>' +
              '</div>' +
            '</form>' +
          '</div>' +

          /* SUCESSO */
          '<div class="agm-success" data-agm-step="success" hidden>' +
            '<div class="agm-success-ico" aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' +
            '</div>' +
            '<h3 tabindex="-1" data-agm-success-title>Pedido recebido!</h3>' +
            '<p>Você receberá a confirmação no seu WhatsApp em breve.</p>' +
            '<div class="agm-protocol" data-agm-protocol hidden></div>' +
            '<div class="agm-actions">' +
              '<a class="agm-btn agm-btn-wa" data-agm-wa-success href="' + waLink(WA_DEFAULT_TEXT) + '" target="_blank" rel="noopener">Acompanhar no WhatsApp</a>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="agm-foot">' +
          '<a class="agm-wa-link" data-agm-wa-link href="' + waLink(WA_DEFAULT_TEXT) + '" target="_blank" rel="noopener">Prefiro falar direto no WhatsApp</a>' +
          '<div class="agm-steps-dots" data-agm-dots aria-hidden="true">' +
            '<span class="agm-step-dot" data-agm-dot="1" aria-current="step">1</span>' +
            '<span>de 2</span>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(root);

    els = {
      root: root,
      dialog: root.querySelector('.agm-dialog'),
      error: root.querySelector('[data-agm-error]'),
      step1: root.querySelector('[data-agm-step="1"]'),
      step2: root.querySelector('[data-agm-step="2"]'),
      success: root.querySelector('[data-agm-step="success"]'),
      locations: root.querySelector('[data-agm-locations]'),
      paymentGroup: root.querySelector('[data-agm-payment-group]'),
      payments: root.querySelector('[data-agm-payments]'),
      paymentNote: root.querySelector('[data-agm-payment-note]'),
      insuranceField: root.querySelector('[data-agm-insurance-field]'),
      insuranceLabel: root.querySelector('[data-agm-insurance-label]'),
      insurance: root.querySelector('[data-agm-insurance]'),
      insuranceNote: root.querySelector('[data-agm-insurance-note]'),
      periodGroup: root.querySelector('[data-agm-period-group]'),
      periodLegend: root.querySelector('[data-agm-period-legend]'),
      periods: root.querySelector('[data-agm-periods]'),
      otovixNote: root.querySelector('[data-agm-otovix-note]'),
      nextBtn: root.querySelector('[data-agm-next]'),
      backBtn: root.querySelector('[data-agm-back]'),
      summary: root.querySelector('[data-agm-summary]'),
      step2Otovix: root.querySelector('[data-agm-step2-otovix]'),
      form: root.querySelector('[data-agm-form]'),
      name: root.querySelector('#agm-name'),
      whatsapp: root.querySelector('#agm-whatsapp'),
      birth: root.querySelector('#agm-birth'),
      cpf: root.querySelector('#agm-cpf'),
      guardianField: root.querySelector('[data-agm-guardian-field]'),
      guardian: root.querySelector('#agm-guardian'),
      guardianHint: root.querySelector('[data-agm-guardian-hint]'),
      address: root.querySelector('#agm-address'),
      cardField: root.querySelector('[data-agm-card-field]'),
      card: root.querySelector('#agm-card'),
      website: root.querySelector('[data-agm-website]'),
      lgpd: root.querySelector('[data-agm-lgpd]'),
      submit: root.querySelector('[data-agm-submit]'),
      errorActions: root.querySelector('[data-agm-error-actions]'),
      waFallback: root.querySelector('[data-agm-wa-fallback]'),
      successTitle: root.querySelector('[data-agm-success-title]'),
      protocol: root.querySelector('[data-agm-protocol]'),
      waSuccess: root.querySelector('[data-agm-wa-success]'),
      waLink: root.querySelector('[data-agm-wa-link]'),
      dots: root.querySelector('[data-agm-dots]'),
      dot1: root.querySelector('[data-agm-dot="1"]')
    };

    bindEvents();
    renderLocations();
    render();
  }

  function bindEvents() {
    els.root.addEventListener('click', function (e) {
      if (e.target === els.root) close();
      var btn = e.target.closest ? e.target.closest('[data-agm-close]') : null;
      if (btn) close();
    });

    document.addEventListener('keydown', function (e) {
      if (!els || els.root.hidden) return;
      if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') trapFocus(e);
    });

    els.nextBtn.addEventListener('click', function () {
      if (validateStep1()) {
        clearError();
        state.step = 2;
        render();
        focusFirstIn(els.step2);
      }
    });

    els.backBtn.addEventListener('click', function () {
      clearError();
      state.step = 1;
      render();
      focusFirstIn(els.step1);
    });

    els.insurance.addEventListener('change', function () {
      state.insurance = this.value;
      clearError();
    });

    els.whatsapp.addEventListener('input', function () {
      var pos = this.selectionStart === this.value.length;
      this.value = maskPhone(this.value);
      if (pos) { try { this.setSelectionRange(this.value.length, this.value.length); } catch (err) {} }
      this.setCustomValidity('');
    });
    els.cpf.addEventListener('input', function () {
      var pos = this.selectionStart === this.value.length;
      this.value = maskCpf(this.value);
      if (pos) { try { this.setSelectionRange(this.value.length, this.value.length); } catch (err) {} }
      this.setCustomValidity('');
    });
    els.birth.addEventListener('change', updateGuardian);
    els.birth.addEventListener('input', updateGuardian);
    els.name.addEventListener('input', function () { this.setCustomValidity(''); });
    els.guardian.addEventListener('input', function () { this.setCustomValidity(''); });
    els.address.addEventListener('input', function () { this.setCustomValidity(''); });

    els.form.addEventListener('submit', handleSubmit);
  }

  /* ---------- render ---------- */
  function renderLocations() {
    els.locations.innerHTML = '';
    LOCATION_ORDER.forEach(function (id) {
      var loc = LOCATIONS[id];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'agm-choice';
      b.setAttribute('data-agm-loc', id);
      b.setAttribute('aria-pressed', 'false');
      var strong = document.createElement('b');
      strong.textContent = loc.label;
      var span = document.createElement('span');
      span.textContent = loc.desc;
      b.appendChild(strong);
      b.appendChild(span);
      b.addEventListener('click', function () { selectLocation(id); });
      els.locations.appendChild(b);
    });
  }

  function selectLocation(id) {
    var loc = LOCATIONS[id];
    if (!loc) return;
    state.loc = id;
    state.period = '';
    state.insurance = '';
    if (id === 'domiciliar') {
      state.payment = 'particular';
    } else if (id === 'otovix_lista_espera') {
      state.payment = 'particular';
      state.period = 'Lista de espera';
    } else {
      if (state.payment === 'convenio' && loc.allowConvenio) {
        // mantém convênio
      } else {
        state.payment = 'particular';
      }
    }
    clearError();
    render();
  }

  function render() {
    // localizações
    Array.prototype.forEach.call(els.locations.querySelectorAll('[data-agm-loc]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-agm-loc') === state.loc ? 'true' : 'false');
    });

    var loc = state.loc ? LOCATIONS[state.loc] : null;

    // forma de atendimento
    els.payments.innerHTML = '';
    if (!loc || loc.waitlist) {
      els.paymentGroup.hidden = true;
    } else {
      els.paymentGroup.hidden = false;
      ['particular', 'convenio'].forEach(function (pt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'agm-chip';
        b.setAttribute('data-agm-pay', pt);
        b.setAttribute('aria-pressed', state.payment === pt ? 'true' : 'false');
        b.textContent = PAYMENT_LABEL[pt];
        if (pt === 'convenio' && !loc.allowConvenio) {
          b.disabled = true;
          b.title = 'Atendimento domiciliar é particular';
        }
        b.addEventListener('click', function () {
          if (b.disabled) return;
          state.payment = pt;
          if (pt !== 'convenio') { state.insurance = ''; els.insurance.value = ''; }
          clearError();
          render();
        });
        els.payments.appendChild(b);
      });
    }

    // notas de pagamento / convênio
    var pNote = '';
    if (loc) {
      if (loc.id === 'domiciliar') {
        pNote = 'Atendimento domiciliar é <b>particular</b>: R$ 700 em dias úteis e R$ 800 em fins de semana (até 2 pacientes); 3 ou mais: R$ 1.100 e R$ 1.200.';
      } else if (loc.id === 'meridional_vitoria' && state.payment === 'convenio') {
        pNote = 'A cobertura pode variar conforme o seu plano. <b>Confirmamos se o seu convênio cobre a consulta antes de marcar.</b>';
      } else if (loc.id === 'coolmeia_serra' && state.payment === 'convenio') {
        pNote = 'Convênios da unidade Serra em confirmação — validamos antes de marcar. Se não for aceito, oferecemos particular com recibo para reembolso.';
      } else if (loc.id === 'meridional_vitoria') {
        pNote = 'Consulta particular no Meridional Vitória: <b>R$ 350</b>.';
      }
    }
    if (pNote) { els.paymentNote.innerHTML = pNote; els.paymentNote.hidden = false; }
    else { els.paymentNote.hidden = true; els.paymentNote.innerHTML = ''; }

    // convênio (select)
    var showInsurance = !!(loc && !loc.waitlist && state.payment === 'convenio' && loc.insurances.length);
    els.insuranceField.hidden = !showInsurance;
    if (showInsurance) {
      els.insuranceLabel.textContent = 'Qual convênio?';
      els.insurance.innerHTML = '';
      var ph = document.createElement('option');
      ph.value = '';
      ph.textContent = 'Selecione o seu convênio';
      els.insurance.appendChild(ph);
      loc.insurances.forEach(function (name) {
        var o = document.createElement('option');
        o.value = name;
        o.textContent = name;
        els.insurance.appendChild(o);
      });
      els.insurance.value = state.insurance || '';
      if (state.insurance && els.insurance.value !== state.insurance) {
        state.insurance = '';
        els.insurance.value = '';
      }
      if (loc.id === 'coolmeia_serra') {
        els.insuranceNote.textContent = 'Convênios da unidade Serra em confirmação — validamos antes de marcar.';
        els.insuranceNote.hidden = false;
      } else {
        els.insuranceNote.hidden = true;
        els.insuranceNote.textContent = '';
      }
    }

    // dia/turno
    if (!loc || loc.waitlist) {
      els.periodGroup.hidden = true;
      els.periods.innerHTML = '';
    } else {
      els.periodGroup.hidden = false;
      els.periodLegend.textContent = '3. ' + loc.periodLabel;
      els.periods.innerHTML = '';
      loc.periods.forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'agm-chip';
        b.setAttribute('data-agm-period', p);
        b.setAttribute('aria-pressed', state.period === p ? 'true' : 'false');
        b.textContent = p;
        b.addEventListener('click', function () {
          state.period = p;
          clearError();
          render();
        });
        els.periods.appendChild(b);
      });
    }

    // Otovix
    els.otovixNote.hidden = !(loc && loc.waitlist);
    els.nextBtn.textContent = (loc && loc.waitlist) ? 'Entrar na lista de espera' : 'Continuar';

    // passo 2
    els.step1.hidden = state.step !== 1;
    els.step2.hidden = state.step !== 2;
    els.success.hidden = state.step !== 'success';
    els.dots.style.visibility = state.step === 'success' ? 'hidden' : 'visible';
    els.dot1.setAttribute('aria-current', state.step === 2 ? '' : 'step');
    els.waLink.style.visibility = state.step === 'success' ? 'hidden' : 'visible';

    if (loc && state.step === 2) {
      var payTxt = loc.waitlist ? 'Lista de espera' : (PAYMENT_LABEL[state.payment] || '');
      if (state.payment === 'convenio' && state.insurance) payTxt += ' · ' + state.insurance;
      els.summary.innerHTML = '';
      var lines = [
        ['Local', loc.label + (loc.waitlist ? ' (em breve)' : '')],
        ['Atendimento', payTxt],
        ['Dia/turno', loc.waitlist ? 'Avisar quando abrir' : state.period]
      ];
      lines.forEach(function (pair) {
        var div = document.createElement('div');
        var b = document.createElement('b');
        b.textContent = pair[0] + ': ';
        div.appendChild(b);
        div.appendChild(document.createTextNode(pair[1]));
        els.summary.appendChild(div);
      });
      els.step2Otovix.hidden = !loc.waitlist;

      var showCard = !loc.waitlist && state.payment === 'convenio';
      els.cardField.hidden = !showCard;
      if (!showCard) els.card.value = '';
      updateGuardian();
    }
  }

  function updateGuardian() {
    if (!els) return;
    var age = ageInYears(els.birth.value);
    var isChild = age !== null && age >= 0 && age <= 12;
    els.guardianField.hidden = !isChild;
    if (isChild) {
      els.guardian.required = true;
      els.guardianHint.textContent = 'Paciente com ' + age + ' ano' + (age === 1 ? '' : 's') + ' — informe o nome do responsável.';
    } else {
      els.guardian.required = false;
      els.guardian.setCustomValidity('');
    }
  }

  /* ---------- validação ---------- */
  function showError(msg) {
    els.error.textContent = msg;
    els.error.hidden = false;
    try { els.error.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  }
  function clearError() {
    if (!els) return;
    els.error.hidden = true;
    els.error.textContent = '';
    els.success.hidden = state.step !== 'success';
    if (els.errorActions) els.errorActions.hidden = true;
  }

  function validateStep1() {
    var loc = state.loc ? LOCATIONS[state.loc] : null;
    if (!loc) { showError('Escolha onde prefere ser atendido.'); return false; }
    if (!loc.waitlist) {
      if (!state.payment) { showError('Escolha a forma de atendimento: convênio ou particular.'); return false; }
      if (state.payment === 'convenio') {
        if (!loc.allowConvenio) { showError('O atendimento domiciliar é particular.'); return false; }
        if (!state.insurance) { showError('Selecione o seu convênio.'); return false; }
      }
      if (!state.period) { showError('Escolha o melhor dia/turno.'); return false; }
    }
    return true;
  }

  function isValidBrWhatsapp(wa) {
    if (!wa) return false;
    var ddd = parseInt(wa.slice(0, 2), 10);
    if (isNaN(ddd) || ddd < 11) return false;
    if (wa.length === 11) return wa.charAt(2) === '9';
    if (wa.length === 10) return /^[2-5]$/.test(wa.charAt(2));
    return false;
  }

  function validateForm() {
    clearError();
    var nameVal = els.name.value.trim();
    els.name.setCustomValidity(
      nameVal.length >= 3 && nameVal.length <= 120 ? '' : 'Informe o nome completo (mínimo 3 caracteres).'
    );
    var wa = digitsOnly(els.whatsapp.value);
    els.whatsapp.setCustomValidity(
      isValidBrWhatsapp(wa)
        ? '' : 'Informe o WhatsApp com DDD válido, ex.: (27) 99999-9999.'
    );
    var age = ageInYears(els.birth.value);
    els.birth.setCustomValidity((age === null || age < 0) ? 'Informe uma data de nascimento válida.' : '');
    var cpf = digitsOnly(els.cpf.value);
    els.cpf.setCustomValidity(isValidCpf(cpf) ? '' : 'CPF inválido. Confira os números.');
    var addrVal = els.address.value.replace(/\s*\r?\n\s*/g, ', ').trim();
    els.address.setCustomValidity(
      addrVal.length >= 5 && addrVal.length <= 240 ? '' : 'Informe o endereço completo: rua, número, bairro e cidade.'
    );
    var guardianVal = els.guardian.value.trim();
    if (!els.guardianField.hidden) {
      els.guardian.setCustomValidity(
        guardianVal.length >= 3 && guardianVal.length <= 120 ? '' : 'Informe o nome completo do responsável.'
      );
    }
    els.lgpd.setCustomValidity(els.lgpd.checked ? '' : 'É necessário autorizar o uso dos dados para o agendamento.');

    if (typeof els.form.reportValidity === 'function') {
      if (!els.form.reportValidity()) return false;
    }
    // checagem defensiva extra
    if (nameVal.length < 3 || nameVal.length > 120 || !isValidBrWhatsapp(wa) || age === null || age < 0 ||
        !isValidCpf(cpf) || addrVal.length < 5 || addrVal.length > 240 || !els.lgpd.checked) return false;
    if (!els.guardianField.hidden && (guardianVal.length < 3 || guardianVal.length > 120)) return false;
    return true;
  }

  /* ---------- payload e envio ---------- */
  function buildPayload() {
    var loc = LOCATIONS[state.loc];
    var age = ageInYears(els.birth.value);
    var isPediatric = age !== null && age >= 0 && age <= 12;
    var isConvenio = !loc.waitlist && state.payment === 'convenio';
    return {
      location: loc.id,
      paymentType: loc.waitlist ? 'particular' : state.payment,
      insuranceName: isConvenio ? state.insurance : '',
      insuranceCard: isConvenio ? els.card.value.trim() : '',
      preferredPeriod: loc.waitlist ? 'Lista de espera' : state.period,
      patientName: els.name.value.trim(),
      whatsapp: digitsOnly(els.whatsapp.value),
      birthDate: els.birth.value,
      cpf: digitsOnly(els.cpf.value),
      address: els.address.value.replace(/\s*\r?\n\s*/g, ', ').trim(),
      guardianName: isPediatric ? els.guardian.value.trim() : '',
      lgpdConsent: true,
      website: els.website.value
    };
  }

  function buildSafeSummary(payload) {
    var loc = LOCATIONS[payload.location];
    var pay = payload.paymentType === 'convenio' ? 'Convênio' : 'Particular';
    if (payload.insuranceName) pay += ' (' + payload.insuranceName + ')';
    return {
      location: loc ? loc.label : payload.location,
      payment: pay,
      period: payload.preferredPeriod,
      name: payload.patientName
    };
  }

  function whatsappStructuredText(safe) {
    return 'Olá! Gostaria de agendar uma consulta pelo site.\n' +
      'Local: ' + safe.location + '\n' +
      'Forma de atendimento: ' + safe.payment + '\n' +
      'Dia/turno: ' + safe.period + '\n' +
      'Nome: ' + safe.name;
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (state.sending) return;
    if (!validateStep1()) { state.step = 1; render(); return; }
    if (!validateForm()) return;

    var payload = buildPayload();
    state.lastSafe = buildSafeSummary(payload);

    // honeypot preenchido: ignora silenciosamente (bot)
    if (payload.website) {
      showSuccess('');
      return;
    }

    state.sending = true;
    var originalLabel = els.submit.textContent;
    els.submit.disabled = true;
    els.submit.textContent = 'Enviando...';
    els.errorActions.hidden = true;

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS) : null;

    var fetchOpts = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    };
    if (controller) fetchOpts.signal = controller.signal;

    fetch(BOOKING_ENDPOINT, fetchOpts)
      .then(function (res) {
        return res.text().then(function (txt) {
          var data = null;
          try { data = txt ? JSON.parse(txt) : null; } catch (err) { data = null; }
          if (!res.ok) {
            var msg = data && (data.error || data.message) ? (data.error || data.message) : '';
            var error = new Error('HTTP ' + res.status + (msg ? ' ' + msg : ''));
            error.status = res.status;
            throw error;
          }
          return data || {};
        });
      })
      .then(function (data) {
        var protocol = data.id || data.protocol || data.requestId || data.bookingId || '';
        showSuccess(String(protocol));
      })
      .catch(function () {
        showSubmitError();
      })
      .then(function () {
        if (timer) clearTimeout(timer);
        state.sending = false;
        if (els.submit) {
          els.submit.disabled = false;
          els.submit.textContent = originalLabel;
        }
      });
  }

  function showSuccess(protocol) {
    // limpa o formulário e os dados da memória
    try { els.form.reset(); } catch (e) {}
    els.form.querySelectorAll('input, textarea, select').forEach(function (f) {
      if (f.type === 'checkbox') f.checked = false; else f.value = '';
    });
    els.birth.setCustomValidity('');
    els.whatsapp.setCustomValidity('');
    els.cpf.setCustomValidity('');
    els.name.setCustomValidity('');
    els.address.setCustomValidity('');
    els.guardian.setCustomValidity('');
    els.guardian.required = false;
    els.error.hidden = true;
    els.error.textContent = '';
    els.errorActions.hidden = true;

    state.loc = null;
    state.payment = null;
    state.insurance = '';
    state.period = '';
    state.lastSafe = null;
    state.step = 'success';

    if (protocol) {
      els.protocol.textContent = 'Protocolo #' + protocol;
      els.protocol.hidden = false;
      els.waSuccess.href = waLink('Olá! Acabei de enviar um pedido de agendamento pelo site (protocolo #' + protocol + ').');
    } else {
      els.protocol.hidden = true;
      els.protocol.textContent = '';
      els.waSuccess.href = waLink('Olá! Acabei de enviar um pedido de agendamento pelo site.');
    }
    render();
    try { els.successTitle.focus(); } catch (e) {}
  }

  function showSubmitError() {
    var safe = state.lastSafe;
    if (safe) {
      els.waFallback.href = waLink(whatsappStructuredText(safe));
    } else {
      els.waFallback.href = waLink(WA_DEFAULT_TEXT);
    }
    els.errorActions.hidden = false;
    els.error.textContent = '';
    var b = document.createElement('b');
    b.textContent = 'Não conseguimos enviar seu pedido agora.';
    els.error.appendChild(b);
    els.error.appendChild(document.createTextNode(
      'Seus dados continuam preenchidos aqui. Tente novamente em instantes ou envie o resumo pelo WhatsApp — é só tocar no botão abaixo.'
    ));
    els.error.hidden = false;
    try { els.error.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  }

  /* ---------- abertura / foco ---------- */
  function focusFirstIn(container) {
    var target = container.querySelector('input:not([type="hidden"]):not([tabindex="-1"]), select, textarea, button, a[href]');
    if (target) { try { target.focus(); } catch (e) {} }
  }

  function getFocusable() {
    if (!els) return [];
    return Array.prototype.filter.call(
      els.dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      function (el) { return el.offsetParent !== null && !el.hidden; }
    );
  }

  function trapFocus(e) {
    var list = getFocusable();
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || !els.dialog.contains(document.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  function open(opts) {
    build();
    lastFocused = document.activeElement;
    state.step = 1;
    state.sending = false;
    els.error.hidden = true;
    els.error.textContent = '';
    els.errorActions.hidden = true;
    els.success.hidden = true;
    els.protocol.hidden = true;
    els.submit.disabled = false;
    els.submit.textContent = 'Enviar pedido de agendamento';
    // reseta os dados do formulário a cada abertura
    try { els.form.reset(); } catch (e) {}
    els.guardianField.hidden = true;
    els.guardian.required = false;
    els.card.value = '';
    if (!state.loc) state.step = 1;

    var preset = opts && opts.location && LOCATIONS[opts.location] ? opts.location : null;
    if (preset) {
      state.loc = null;
      selectLocation(preset);
    } else {
      render();
    }

    els.root.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    if (els.dialog && els.dialog.focus) {
      try { els.dialog.focus({ preventScroll: true }); } catch (e) { els.dialog.focus(); }
    }
    renderLocations();
    render();
  }

  function close() {
    if (!els || els.root.hidden) return;
    els.root.hidden = true;
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    // limpa dados da memória ao fechar
    if (els.form) {
      try { els.form.reset(); } catch (e) {}
      els.birth.setCustomValidity('');
      els.whatsapp.setCustomValidity('');
      els.cpf.setCustomValidity('');
      els.name.setCustomValidity('');
      els.address.setCustomValidity('');
      els.guardian.setCustomValidity('');
    }
    state.loc = null; state.payment = null; state.insurance = ''; state.period = '';
    state.lastSafe = null; state.step = 1; state.sending = false;
    if (lastFocused && typeof lastFocused.focus === 'function') {
      try { lastFocused.focus({ preventScroll: true }); } catch (e) { try { lastFocused.focus(); } catch (e2) {} }
    }
  }

  /* ---------- integração com botões [data-agendar] ---------- */
  document.addEventListener('click', function (e) {
    var trigger = e.target && e.target.closest ? e.target.closest('[data-agendar]') : null;
    if (!trigger) return;
    e.preventDefault();
    var local = trigger.getAttribute('data-agendar-local') || trigger.getAttribute('data-local') || '';
    open({ location: local });
  });

  window.AgendarModal = { open: open, close: close };
})();
