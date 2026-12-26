/* Interações locais e progressivas. O texto permanece disponível sem scripts. */
(() => {
  'use strict';
  const um = (sel, root = document) => root.querySelector(sel);
  const todos = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // Um controle por figura. Os grupos do desenho e o texto usam o mesmo índice.
  for (const fig of todos('[data-painel]')) {
    const controles = um('.escolhas', fig);
    const opcoes = todos('[data-opcao]', controles);
    const escolher = btn => {
      const valor = btn.dataset.opcao;
      for (const el of opcoes) el.setAttribute('aria-pressed', String(el === btn));
      for (const el of todos('[data-explica],[data-versao]', fig)) {
        el.hidden = (el.dataset.explica ?? el.dataset.versao) !== valor;
      }
      for (const el of todos('[data-mostra]', fig)) {
        el.toggleAttribute('data-oculto', !el.dataset.mostra.split(' ').includes(valor));
      }
      fig.dataset.ativo = valor;
    };
    for (const btn of opcoes) btn.addEventListener('click', () => escolher(btn));
    escolher(opcoes.find(el => el.getAttribute('aria-pressed') === 'true') || opcoes[0]);
    controles.hidden = false;
  }

  // O arrasto horizontal replica o controle nativo sem prender a rolagem vertical.
  function ligarRegua(id, atualizar, direto = false) {
    const campo = document.getElementById(id);
    if (!campo) return;
    const grupo = campo.closest('.ajuste');
    const svg = um('svg', grupo.closest('figure'));
    function aplicar() {
      const valor = campo.valueAsNumber;
      campo.style.setProperty('--pos', (valor / Number(campo.max) * 100) + '%');
      const leitura = atualizar(valor, svg);
      if (leitura) campo.setAttribute('aria-valuetext', leitura);
    }
    let inicio;
    function mover(e) {
      const dx = e.clientX - inicio.x;
      const frac = (e.clientX - inicio.esquerda) / inicio.largura;
      campo.value = direto ? ((frac - direto[0]) / (direto[1] - direto[0])) * campo.max :
        inicio.valor + dx * campo.max * 2.5 / inicio.largura;
      aplicar();
    }
    svg.classList.add('arraste');
    svg.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      const r = svg.getBoundingClientRect();
      inicio = {x:e.clientX, valor:campo.valueAsNumber, esquerda:r.left, largura:r.width};
      svg.setPointerCapture(e.pointerId);
      if (direto) mover(e);
    });
    svg.addEventListener('pointermove', e => {
      if (inicio && svg.hasPointerCapture(e.pointerId)) mover(e);
    });
    svg.addEventListener('lostpointercapture', () => { inicio = null; });
    grupo.addEventListener('input', aplicar);
    grupo.hidden = false;
    aplicar();
  }

  ligarRegua('volume-adenoide', valor => {
    const k = valor / 100;
    const grande = um('#amigdalas').checked;
    um('#tecido-ad').setAttribute('transform', 'translate(268 99) scale(' + (.55 + .60*k) + ' ' + (.46 + .75*k) + ') translate(-268 -99)');
    um('#tecido-am').setAttribute('transform', 'translate(214 232) scale(' + (grande ? '1.70 1.22' : '.89 .9') + ') translate(-214 -232)');
    um('#seta-ar').setAttribute('stroke-width', 6 - 3.8*k);
    const texto = k < .35 ? 'A adenoide fica atrás do nariz, acima do céu da boca. Aqui sobra mais espaço para o ar.' :
      'A adenoide ocupa mais espaço atrás do nariz, perto da abertura da tuba auditiva.';
    um('#nota-perfil').textContent = texto + (grande ? ' As amígdalas aumentadas estreitam a garganta mais abaixo.' : '');
    return k < .35 ? 'Adenoide menor' : k < .65 ? 'Tamanho intermediário' : 'Adenoide maior';
  });

  ligarRegua('som-ambiente', valor => {
    const k = valor / 100;
    um('#cidade-dia').style.opacity = k;
    um('#lua').style.opacity = Math.max(0, 1 - 2*k);
    um('#sol').style.opacity = Math.min(1, Math.max(0, (k-.42)*4));
    um('#faixa-ambiente').setAttribute('transform','translate(0 205) scale(1 ' + (.07 + .93*k) + ') translate(0 -205)');
    const txt = k < .35 ? 'Com pouco som ao redor, o apito se destaca.' :
      k < .65 ? 'O som ao redor pode dividir a atenção com o apito.' : 'Com mais sons ao redor, o apito pode passar despercebido.';
    um('#nota-som').textContent = txt + ' A linha do zumbido continua igual.';
    return k < .35 ? 'Ambiente silencioso' : k < .65 ? 'Som ambiente suave' : 'Ambiente movimentado';
  });

  ligarRegua('frequencia', (valor, svg) => {
    const pontos = todos('.amostra',svg);
    const alvo = pontos[valor];
    for (const ponto of pontos) ponto.classList.toggle('ativa',ponto === alvo);
    um('#cursor-audio').setAttribute('x',Number(alvo.getAttribute('cx')) - 21);
    um('#marca-audio').setAttribute('cx',alvo.getAttribute('cx'));
    um('#marca-audio').setAttribute('cy',alvo.getAttribute('cy'));
    const leitura = alvo.dataset.hz + ' Hz · ' + alvo.dataset.db + ' dB NA';
    um('#leitura-audio').textContent = leitura;
    um('#explica-audio').textContent = valor < 2 ? 'Os sons graves ficaram audíveis em níveis baixos.' :
      valor < 4 ? 'Na faixa intermediária, o limiar muda pouco neste exemplo.' :
      'Para perceber os agudos, a pessoa precisou de um som mais forte.';
    return leitura;
  }, [44/360,324/360]);

  // O caminho indica posições esquemáticas. A simulação tridimensional só é carregada a pedido.
  ligarRegua('posicao-cristais', (valor, svg) => {
    const caminho = um('#percurso',svg);
    // Reserve as pontas da régua para ver os cristais entrarem e saírem do utrículo.
    const limites = [0, 14, 46, 88, 100];
    const trecho = [0, .052, .42, .945, 1];
    const passo = limites.slice(1).findIndex(fim => valor <= fim);
    const fracao = (valor - limites[passo]) / (limites[passo + 1] - limites[passo]);
    const pos = trecho[passo] + fracao * (trecho[passo + 1] - trecho[passo]);
    const p = caminho.getPointAtLength(caminho.getTotalLength() * pos);
    um('#particulas',svg).setAttribute('transform','translate(' + p.x + ' ' + p.y + ')');
    const textos = todos('[data-fase]',svg.closest('figure'));
    textos.forEach((t,i) => { t.hidden = i !== passo; });
    return textos[passo].textContent.trim();
  });
  const abrir = um('#epley-abrir');
  if (abrir) {
    const painel = um('#epley-painel');
    let observador;
    abrir.hidden = false;
    abrir.addEventListener('click', () => {
      observador?.disconnect();
      painel.hidden = !painel.hidden;
      painel.replaceChildren();
      abrir.setAttribute('aria-expanded',String(!painel.hidden));
      abrir.textContent = painel.hidden ? 'Abrir modelo 3D' : 'Fechar modelo 3D';
      if (painel.hidden) return;
      const frame = document.createElement('iframe');
      frame.title = 'Seis etapas do movimento dos cristais no ouvido direito';
      frame.src = './simulador.html';
      frame.addEventListener('load', () => {
        const doc = frame.contentDocument;
        if (!doc || !frame.isConnected) return;
        doc.body.style.minHeight = '0';
        const ajustar = () => {frame.style.height = (doc.body.scrollHeight + 2) + 'px';};
        ajustar();
        if ('ResizeObserver' in window) {
          observador = new ResizeObserver(ajustar);
          observador.observe(doc.body);
        }
      });
      painel.append(frame);
    });
  }
})();
