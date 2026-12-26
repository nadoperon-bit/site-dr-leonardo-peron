(() => {
  'use strict';
  const curva = document.querySelector('#curva');
  const edema = document.querySelector('#edema');
  const eixo = document.querySelector('#eixo');
  const legenda = document.querySelector('#legenda-modelo');
  const corte = document.querySelector('#corte');

  // A geometria é esquemática. O controle não estima volume ou fluxo de ar.
  function corneto(forma, lado, aumento) {
    const fator = 1 + aumento * .45;
    forma.setAttribute('transform', 'scale(' + lado + ' 1) translate(-104 195) scale(' +
      fator + ' ' + (1 + aumento * .16) + ') translate(104 -195)');
  }

  function desenhar() {
    const k = curva.valueAsNumber / 100;
    const inchado = edema.checked;
    curva.style.setProperty('--pos', curva.value + '%');
    curva.setAttribute('aria-valuetext', k === 0 ? 'Septo central' :
      (k < .4 ? 'Curva discreta' : k < .8 ? 'Curva intermediária' : 'Curva acentuada'));
    eixo.setAttribute('d', 'M0 38C0 88 0 128 ' + k * 20 + ' 157S' + k * 42 +
      ' 218 ' + k * 20 + ' 241Q' + k * 4 + ' 262 0 276');
    corneto(document.querySelector('#concha-e'), 1, Number(inchado));
    corneto(document.querySelector('#concha-d'), -1, Number(inchado));
    let texto;
    if (inchado) {
      texto = k < .08 ? 'Mesmo com o septo central, os cornetos inchados ocupam espaço dos dois lados.' :
        'O inchaço ocupa espaço sem mudar a curva do septo. Observe como a passagem azul se estreita à direita.';
    } else if (k < .08) {
      texto = 'Com o septo no centro, há espaço parecido dos dois lados. Ative o inchaço e observe o que muda.';
    } else {
      texto = 'O septo é a parede central. Arraste a barra ou a ilustração e observe o espaço azul à direita.';
    }
    if (legenda.textContent !== texto) legenda.textContent = texto;
  }
  // O desenho também aceita arrasto horizontal. O controle nativo atende ao teclado.
  let origem;
  corte.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    origem = { x:e.clientX, valor:curva.valueAsNumber, largura:corte.getBoundingClientRect().width };
    corte.setPointerCapture(e.pointerId);
  });
  corte.addEventListener('pointermove', e => {
    if (!origem || !corte.hasPointerCapture(e.pointerId)) return;
    curva.value = origem.valor + 400 * (e.clientX - origem.x) / origem.largura;
    desenhar();
  });
  corte.addEventListener('lostpointercapture', () => { origem = null; });
  corte.classList.add('arrastavel');
  curva.addEventListener('input', desenhar);
  edema.addEventListener('change', desenhar);
  legenda.setAttribute('aria-live','polite');
  desenhar();
  document.querySelector('.ajuste').hidden = false;

  // Cada sequência mostra possibilidades, sem atribuir horários ao ciclo nasal.
  const casos = {
    fixo: [[0,0], [.36,.12], [.12,0]],
    alternado: [[1,0], [0,1], [1,0]],
    rinite: [[0,0], [1,1], [.23,.23]]
  };
  const quadros = document.querySelectorAll('.sequencia svg');
  function comparar(caso) {
    quadros.forEach((svg,i) => {
      const mucosas = svg.querySelectorAll('use[href="#mucosa"]');
      const [esquerdo, direito] = casos[caso][i];
      corneto(mucosas[0],1,esquerdo);
      corneto(mucosas[1],-1,direito);
      svg.querySelector('.parede-exemplo').setAttribute('href', caso === 'fixo' ? '#parede-fixa' : '#parede-reta');
      svg.querySelectorAll('.marcacao').forEach(el => el.remove());
      const alvos = caso === 'fixo' ? [41] : [esquerdo === 1 ? -18 : 0, direito === 1 ? 18 : 0];
      alvos.filter(Boolean).forEach(x => {
        const circulo = document.createElementNS('http://www.w3.org/2000/svg','ellipse');
        circulo.setAttribute('class','marcacao');
        circulo.setAttribute('cx',x);
        circulo.setAttribute('cy',201);
        circulo.setAttribute('rx',caso === 'rinite' ? 14 : 21);
        circulo.setAttribute('ry',34);
        svg.append(circulo);
      });
    });
  }

  // Uma matriz percentual representa a proporção publicada, sem inferir contagens.
  const achado = document.querySelector('.achado');
  const pontos = document.querySelector('#pontos');
  const resposta = document.querySelector('#dado');
  const palpites = document.querySelector('.palpites');
  const opcoes = palpites.querySelectorAll('[data-palpite]');
  const revelar = palpites.querySelector('.revelar');
  const diferenca = document.createElement('p');
  diferenca.className = 'nota';
  resposta.append(diferenca);
  for (let i = 0; i < 100; i++) pontos.append(document.createElement('i'));
  achado.classList.add('aguarda');
  palpites.hidden = pontos.hidden = false;
  resposta.hidden = true;
  function resultado(btn) {
    achado.classList.remove('aguarda');
    opcoes.forEach(item => item.setAttribute('aria-pressed',String(item === btn)));
    Array.from(pontos.children).forEach((ponto,i) => {
      ponto.className = i < 86 ? 'com-desvio' : i === 86 ? 'fracao' : '';
    });
    resposta.hidden = false;
    revelar.textContent = 'Recomeçar';
    if (btn) {
      const delta = 86.6 - Number(btn.dataset.palpite);
      diferenca.textContent = 'Seu palpite ficou ' + Math.abs(delta).toFixed(1).replace('.',',') +
        ' pontos percentuais ' + (delta > 0 ? 'abaixo.' : 'acima.');
    } else {
      diferenca.textContent = '';
    }
  }
  opcoes.forEach(btn => btn.addEventListener('click', () => resultado(btn)));
  revelar.addEventListener('click', () => {
    if (resposta.hidden) return resultado();
    resposta.hidden = true;
    revelar.textContent = 'Ver resposta';
    opcoes.forEach(item => item.setAttribute('aria-pressed','false'));
    achado.classList.add('aguarda');
    Array.from(pontos.children).forEach(ponto => { ponto.className = ''; });
  });

  const grafico = document.querySelector('.grafico svg');
  const guia = grafico.querySelector('#guia-tempo');
  function realcar(periodo,indice) {
    guia.setAttribute('transform', 'translate(' + ((indice - 1) * 160) + ' 0)');
    guia.setAttribute('visibility','visible');
    grafico.querySelectorAll('.serie').forEach(serie => {
      serie.querySelectorAll('circle,rect').forEach((marca,i) => {
        marca.classList.toggle('selecionado', i === indice);
      });
    });
  }

  function seletor(seletor, atributo, atualizar) {
    const area = document.querySelector(seletor);
    const barra = area.querySelector('.escolhas');
    const botoes = Array.from(barra.querySelectorAll('button'));
    function mostrar(botao) {
      atualizar(botao.dataset[atributo],botoes.indexOf(botao));
      botoes.forEach(item => {
        item.setAttribute('aria-pressed',String(botao === item));
        document.getElementById(item.dataset[atributo]).hidden = item !== botao;
      });
    }
    botoes.forEach(botao => {
      botao.setAttribute('aria-controls', botao.dataset[atributo]);
      botao.addEventListener('click', () => mostrar(botao));
    });
    mostrar(barra.querySelector('[aria-pressed="true"]'));
    barra.hidden = false;
    return botoes;
  }

  seletor('.padroes','caso',comparar);
  document.querySelector('.sequencia').hidden = false;
  document.querySelector('.padroes .nota').hidden = false;
  const periodos = seletor('.estudo','periodo',realcar);
  grafico.style.cursor = 'pointer';
  grafico.addEventListener('click', e => {
    const ret = grafico.getBoundingClientRect();
    const i = Math.floor(3 * (e.clientX - ret.left) / ret.width);
    periodos[Math.min(2,Math.max(0,i))].click();
  });
})();
