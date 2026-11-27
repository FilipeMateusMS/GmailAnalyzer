/**
 * GmailAnalyzer - implementação em arquivo único (main.gs)
 *
 * CONFIGURAÇÃO INICIAL:
 * 1. Preencha CONFIG.emailRelatorio.
 * 2. Execute inicializarAplicacao() uma vez e autorize as permissões.
 * 3. A inicialização cadastra uma regra demonstrativa na aba Regras.
 *    Você também pode importar resources/regras.csv para preencher/substituir exemplos.
 * 4. Substitua o e-mail demonstrativo em CONFIG.emailRelatorio.
 * 5. Execute configurarGatilhoDiario() para agendar às 16h.
 * 6. Execute processarEmails() para testar.
 *
 * Segurança: DELETAR aplica a etiqueta DELETAR, arquiva e registra na aba Delecao.
 * Não move mensagens para a lixeira nem faz exclusão definitiva automaticamente.
 * O script nunca marca mensagens como lidas.
 */

const CONFIG = {
  maxEmailProcessados: 100,
  emailRelatorio: '', // Informe aqui o e-mail que receberá os relatórios.
  etiquetaRelatorios: 'RELATORIOS',
  etiquetaProcessados: 'Processado',
  etiquetaDeletar: 'DELETAR',
  timezone: 'America/Sao_Paulo',
  nomePlanilha: 'GmailAnalyzer - Dados',
  horarioRelatorio: 16
};

const PLANILHA_PROP = 'GMAIL_ANALYZER_SPREADSHEET_ID';
const ABAS = {
  Regras: ['id', 'ativo', 'acao', 'regexToBody', 'regexToAssunto',
    'emailsInclusosDaAcao', 'emailsExcluidosDaAcao', 'etiqueta',
    'arquivar', 'favoritar', 'prioridade', 'descricao',
    'incluirNoRelatorio', 'nomeNoRelatorio'],
  Links: ['id', 'link', 'ativo', 'remetente', 'linkGmail',
    'dataUltimoEnvio', 'dataPrimeiroEnvio', 'emailId'],
  Delecao: ['dataNaLixeira', 'emailId', 'remetente', 'assunto', 'linkGmail', 'status'],
  Execucoes: ['dataExecucao', 'analisadas', 'processadas', 'etiquetadas',
    'arquivadas', 'marcadasParaDelecao', 'erros', 'resumo']
};

/** Cria a planilha de dados e suas abas. Execute uma única vez. */
function inicializarAplicacao() {
  const props = PropertiesService.getScriptProperties();
  let ss;
  const idSalvo = props.getProperty(PLANILHA_PROP);

  if (idSalvo) {
    try { ss = SpreadsheetApp.openById(idSalvo); } catch (e) {}
  }
  if (!ss) {
    ss = SpreadsheetApp.create(CONFIG.nomePlanilha);
    props.setProperty(PLANILHA_PROP, ss.getId());
  }

  Object.keys(ABAS).forEach(function(nome) {
    let sheet = ss.getSheetByName(nome);
    if (!sheet) sheet = ss.insertSheet(nome);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, ABAS[nome].length).setValues([ABAS[nome]]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, ABAS[nome].length).setFontWeight('bold');
    }
  });

  // Inclui uma regra segura de demonstração somente se a aba estiver vazia.
  // Ela só corresponde a mensagens cujo assunto contenha "[DEMO GmailAnalyzer]".
  const abaRegras = ss.getSheetByName('Regras');
  if (abaRegras.getLastRow() === 1) {
    abaRegras.appendRow([
      'DEMO-001', true, 'ENVIAR_PARA_ETIQUETA', '', '\\[DEMO GmailAnalyzer\\]',
      'demo.sender@example.com', '', 'DEMO_GMAIL_ANALYZER',
      false, false, 10, 'Regra demonstrativa: etiquetar mensagens de teste',
      true, 'Demonstração'
    ]);
  }

  [CONFIG.etiquetaProcessados, CONFIG.etiquetaRelatorios, CONFIG.etiquetaDeletar]
    .forEach(obterOuCriarEtiqueta_);
  Logger.log('Planilha criada/configurada: ' + ss.getUrl());
  Logger.log('Preencha CONFIG.emailRelatorio no main.gs antes de executar.');
  return ss.getUrl();
}

/** Cria ou substitui o gatilho diário de processamento às 16h. */
function configurarGatilhoDiario() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'processarEmails') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('processarEmails').timeBased().everyDays(1)
    .atHour(CONFIG.horarioRelatorio).inTimezone(CONFIG.timezone).create();
  Logger.log('Gatilho diário configurado para a faixa das 16h.');
}

function removerGatilhoDiario() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'processarEmails') ScriptApp.deleteTrigger(t);
  });
}

/** Função principal chamada manualmente ou pelo gatilho. */
function processarEmails() {
  const inicio = new Date();
  const stats = {
    analisadas: 0, processadas: 0, etiquetadas: 0, arquivadas: 0,
    marcadasParaDelecao: 0, erros: [], etiquetas: {}, porRegra: {}, links: []
  };

  try {
    validarConfiguracao_();
    const ss = obterPlanilha_();
    const regras = carregarRegras_(ss, stats);
    const labelProcessado = obterOuCriarEtiqueta_(CONFIG.etiquetaProcessados);
    const threads = GmailApp.search(
      '-label:' + String(CONFIG.etiquetaProcessados).replace(/"/g, ''),
      0,
      Math.max(1, Number(CONFIG.maxEmailProcessados))
    );

    for (let i = 0; i < threads.length; i++) {
      const thread = threads[i];
      const mensagens = thread.getMessages();

      // Gmail aplica etiquetas no nível da conversa. Processamos a conversa
      // inteira para não etiquetar como concluídas mensagens irmãs não analisadas.
      if (mensagens.length > Number(CONFIG.maxEmailProcessados) - stats.analisadas) {
        if (stats.analisadas === 0) {
          stats.erros.push('Conversa ' + thread.getId() +
            ' excede o limite de mensagens por execução e foi ignorada.');
        }
        break;
      }

      let threadOk = true;
      let arquivarThread = false;

      mensagens.forEach(function(msg) {
        stats.analisadas++;
        try {
          const resultado = processarMensagem_(msg, regras, ss, stats);
          stats.processadas++;
          arquivarThread = arquivarThread || resultado.arquivar;
        } catch (e) {
          threadOk = false;
          stats.erros.push('Mensagem ' + msg.getId() + ': ' + erroTexto_(e));
        }
      });

      if (threadOk) {
        thread.addLabel(labelProcessado);
        stats.etiquetadas++;
        contar_(stats.etiquetas, CONFIG.etiquetaProcessados);
        if (arquivarThread) {
          thread.moveToArchive();
          stats.arquivadas++;
        }
      }
    }
  } catch (e) {
    stats.erros.push('Falha geral: ' + erroTexto_(e));
    Logger.log(e.stack || e);
  } finally {
    try { registrarExecucao_(stats); }
    catch (e) { Logger.log('Erro ao registrar execução: ' + erroTexto_(e)); }
    try { enviarRelatorio_(inicio, stats); }
    catch (e) { Logger.log('Erro ao enviar relatório: ' + erroTexto_(e)); }
  }

  Logger.log(JSON.stringify(stats));
  return stats;
}

/** Aplica todas as regras correspondentes a uma mensagem. */
function processarMensagem_(msg, regras, ss, stats) {
  const assunto = msg.getSubject() || '';
  const remetente = msg.getFrom() || '';
  const email = extrairEmail_(remetente);
  const corpo = msg.getPlainBody() || '';
  const data = msg.getDate();
  const emailId = msg.getId();
  const linkGmail = 'https://mail.google.com/mail/u/0/#all/' + emailId;
  let arquivar = false;

  extrairLinks_(corpo).forEach(function(url) {
    salvarLink_(ss, {
      link: url, remetente: remetente, linkGmail: linkGmail,
      data: data, emailId: emailId
    });
    stats.links.push({link: url, remetente: remetente, linkGmail: linkGmail});
  });

  regras.forEach(function(regra) {
    if (!regraCorresponde_(regra, assunto, corpo, email)) return;

    const nome = regra.nomeNoRelatorio || regra.descricao || regra.id;
    if (!stats.porRegra[nome]) {
      stats.porRegra[nome] = {
        incluirNoRelatorio: regra.incluirNoRelatorio,
        mensagens: []
      };
    }

    if (regra.acao === 'ENVIAR_PARA_ETIQUETA') {
      msg.getThread().addLabel(obterOuCriarEtiqueta_(regra.etiqueta));
      contar_(stats.etiquetas, regra.etiqueta);
      stats.etiquetadas++;
    } else if (regra.acao === 'DELETAR') {
      msg.getThread().addLabel(obterOuCriarEtiqueta_(CONFIG.etiquetaDeletar));
      contar_(stats.etiquetas, CONFIG.etiquetaDeletar);
      registrarDelecao_(ss, msg, remetente, assunto, linkGmail);
      stats.marcadasParaDelecao++;
      arquivar = true;
    } else {
      throw new Error('Ação não reconhecida: ' + regra.acao);
    }

    if (regra.favoritar) msg.star();
    if (regra.arquivar || regra.acao === 'DELETAR') arquivar = true;

    if (regra.incluirNoRelatorio) {
      stats.porRegra[nome].mensagens.push({
        assunto: assunto, remetente: remetente, data: data, linkGmail: linkGmail
      });
    }
  });

  return {arquivar: arquivar};
}

/** Lê, valida e ordena as regras ativas por prioridade crescente. */
function carregarRegras_(ss, stats) {
  const sheet = ss.getSheetByName('Regras');
  if (!sheet || sheet.getLastRow() < 2) return [];
  const dados = sheet.getDataRange().getValues();
  const cab = dados[0].map(function(v) { return String(v).trim(); });
  const regras = [];

  for (let i = 1; i < dados.length; i++) {
    if (dados[i].every(function(v) { return v === '' || v === null; })) continue;
    const obj = {};
    cab.forEach(function(k, j) { obj[k] = dados[i][j]; });
    if (!bool_(obj.ativo, false)) continue;
    try { regras.push(validarRegra_(obj)); }
    catch (e) {
      stats.erros.push('Regra ' + (obj.id || (i + 1)) + ': ' + erroTexto_(e));
    }
  }
  regras.sort(function(a, b) { return a.prioridade - b.prioridade; });
  return regras;
}

function validarRegra_(o) {
  const r = {
    id: String(o.id || '').trim(),
    acao: String(o.acao || '').trim().toUpperCase(),
    regexToBody: String(o.regexToBody || '').trim(),
    regexToAssunto: String(o.regexToAssunto || '').trim(),
    emailsInclusosDaAcao: String(o.emailsInclusosDaAcao || '').trim(),
    emailsExcluidosDaAcao: String(o.emailsExcluidosDaAcao || '').trim(),
    etiqueta: String(o.etiqueta || '').trim(),
    arquivar: bool_(o.arquivar, false),
    favoritar: bool_(o.favoritar, false),
    prioridade: Number(o.prioridade || 9999),
    descricao: String(o.descricao || '').trim(),
    incluirNoRelatorio: bool_(o.incluirNoRelatorio, false),
    nomeNoRelatorio: String(o.nomeNoRelatorio || '').trim()
  };

  if (!r.id) throw new Error('id é obrigatório.');
  if (!r.regexToBody && !r.regexToAssunto) throw new Error('Informe regexToBody ou regexToAssunto.');
  if (r.emailsInclusosDaAcao && r.emailsExcluidosDaAcao) {
    throw new Error('Listas de remetentes inclusos e excluídos não podem coexistir.');
  }
  if (['ENVIAR_PARA_ETIQUETA', 'DELETAR'].indexOf(r.acao) < 0) {
    throw new Error('Ação inválida: ' + r.acao);
  }
  if (r.acao === 'ENVIAR_PARA_ETIQUETA' && !r.etiqueta) {
    throw new Error('A ação ENVIAR_PARA_ETIQUETA exige etiqueta.');
  }
  if (r.regexToBody) new RegExp(r.regexToBody, 'i');
  if (r.regexToAssunto) new RegExp(r.regexToAssunto, 'i');
  if (!Number.isFinite(r.prioridade)) r.prioridade = 9999;
  return r;
}

function regraCorresponde_(r, assunto, corpo, email) {
  if (r.regexToAssunto && !new RegExp(r.regexToAssunto, 'i').test(assunto)) return false;
  if (r.regexToBody && !new RegExp(r.regexToBody, 'i').test(corpo)) return false;

  if (r.emailsInclusosDaAcao) {
    return listaEmails_(r.emailsInclusosDaAcao).indexOf(email) >= 0;
  }
  if (r.emailsExcluidosDaAcao) {
    return listaEmails_(r.emailsExcluidosDaAcao).indexOf(email) < 0;
  }
  return true;
}

/** Deduplica links pela URL e atualiza a data do último envio. */
function salvarLink_(ss, d) {
  const sheet = ss.getSheetByName('Links');
  const last = sheet.getLastRow();
  const urls = last > 1
    ? sheet.getRange(2, 2, last - 1, 1).getValues().map(function(r) { return String(r[0]); })
    : [];
  const pos = urls.indexOf(d.link);

  if (pos >= 0) {
    const row = pos + 2;
    sheet.getRange(row, 3, 1, 6).setValues([[
      true, d.remetente, d.linkGmail, d.data, sheet.getRange(row, 7).getValue(), d.emailId
    ]]);
  } else {
    sheet.appendRow([Utilities.getUuid(), d.link, true, d.remetente,
      d.linkGmail, d.data, d.data, d.emailId]);
  }
}

/** Registra para revisão; não executa exclusão física. */
function registrarDelecao_(ss, msg, remetente, assunto, linkGmail) {
  const sheet = ss.getSheetByName('Delecao');
  const id = msg.getId();
  const ids = sheet.getLastRow() > 1
    ? sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues().map(function(r) { return String(r[0]); })
    : [];
  if (ids.indexOf(id) >= 0) return;
  sheet.appendRow([new Date(), id, remetente, assunto, linkGmail, 'AGUARDANDO_REVISAO']);
}

/** Gera e envia o relatório, inclusive quando nenhuma mensagem foi processada. */
function enviarRelatorio_(inicio, s) {
  if (!CONFIG.emailRelatorio || CONFIG.emailRelatorio.indexOf('@') < 1) {
    throw new Error('Preencha CONFIG.emailRelatorio no início do main.gs.');
  }
  const fim = new Date();
  const fmt = function(d) {
    return Utilities.formatDate(d, CONFIG.timezone, 'dd/MM/yyyy HH:mm:ss');
  };
  let html = '<div style="font-family:Arial,sans-serif;color:#202124;max-width:850px">';
  html += '<h2>Relatório GmailAnalyzer</h2><p><b>Início:</b> ' + html_(fmt(inicio)) +
    '<br><b>Fim:</b> ' + html_(fmt(fim)) + '</p><h3>Resumo</h3><ul>';
  html += '<li>Mensagens analisadas: ' + s.analisadas + '</li>';
  html += '<li>Mensagens processadas: ' + s.processadas + '</li>';
  html += '<li>Contagens de etiquetas aplicadas: ' + s.etiquetadas + '</li>';
  html += '<li>Conversas arquivadas: ' + s.arquivadas + '</li>';
  html += '<li>Mensagens marcadas para revisão de deleção: ' + s.marcadasParaDelecao + '</li>';
  html += '<li>Erros: ' + s.erros.length + '</li></ul>';

  html += '<h3>Etiquetas aplicadas</h3><ul>';
  const etiquetas = Object.keys(s.etiquetas);
  if (!etiquetas.length) html += '<li>Nenhuma.</li>';
  etiquetas.forEach(function(k) { html += '<li>' + html_(k) + ': ' + s.etiquetas[k] + '</li>'; });
  html += '</ul><h3>Mensagens por regra</h3>';
  let grupos = 0;
  Object.keys(s.porRegra).forEach(function(nome) {
    const grupo = s.porRegra[nome];
    if (!grupo.incluirNoRelatorio) return;
    grupos++;
    html += '<h4>' + html_(nome) + '</h4><ul>';
    grupo.mensagens.forEach(function(m) {
      html += '<li><b>' + html_(m.assunto || '(sem assunto)') + '</b> — ' +
        html_(m.remetente) + ' — ' + html_(fmt(m.data)) +
        ' — <a href="' + html_(m.linkGmail) + '">Abrir mensagem</a></li>';
    });
    html += '</ul>';
  });
  if (!grupos) html += '<p>Nenhuma mensagem de regra configurada para aparecer no relatório.</p>';

  html += '<h3>Links encontrados</h3><ul>';
  if (!s.links.length) html += '<li>Nenhum link identificado.</li>';
  s.links.forEach(function(l) {
    html += '<li><a href="' + html_(l.link) + '">' + html_(l.link) + '</a> — ' +
      html_(l.remetente) + ' — <a href="' + html_(l.linkGmail) + '">Mensagem original</a></li>';
  });
  html += '</ul>';

  if (s.erros.length) {
    html += '<h3>Erros</h3><ul>';
    s.erros.forEach(function(e) { html += '<li>' + html_(e) + '</li>'; });
    html += '</ul>';
  } else {
    html += '<p><b>Erros:</b> nenhum.</p>';
  }
  html += '<hr><small>Relatório automático do GmailAnalyzer.</small></div>';

  const assunto = 'GmailAnalyzer - Relatório ' +
    Utilities.formatDate(fim, CONFIG.timezone, 'dd/MM/yyyy HH:mm');
  GmailApp.sendEmail(CONFIG.emailRelatorio, assunto,
    'Seu cliente de e-mail não exibiu o relatório HTML.',
    {htmlBody: html, name: 'GmailAnalyzer'});

  Utilities.sleep(500);
  const query = 'in:sent to:' + CONFIG.emailRelatorio.replace(/[^\w@.+-]/g, '') +
    ' subject:"' + assunto.replace(/"/g, '') + '"';
  const enviados = GmailApp.search(query, 0, 5);
  if (enviados.length) enviados[0].addLabel(obterOuCriarEtiqueta_(CONFIG.etiquetaRelatorios));
}

function registrarExecucao_(s) {
  const sheet = obterPlanilha_().getSheetByName('Execucoes');
  sheet.appendRow([new Date(), s.analisadas, s.processadas, s.etiquetadas,
    s.arquivadas, s.marcadasParaDelecao, s.erros.length,
    s.erros.join(' | ').substring(0, 45000)]);
}

/* ------------------------------ Auxiliares ------------------------------ */

function validarConfiguracao_() {
  if (!Number.isFinite(Number(CONFIG.maxEmailProcessados)) || Number(CONFIG.maxEmailProcessados) < 1) {
    throw new Error('maxEmailProcessados deve ser maior que zero.');
  }
  if (!CONFIG.timezone) throw new Error('Configure timezone.');
  if (!CONFIG.emailRelatorio || CONFIG.emailRelatorio.indexOf('@') < 1) {
    throw new Error('Preencha CONFIG.emailRelatorio no início do main.gs.');
  }
  obterPlanilha_();
}

function obterPlanilha_() {
  const id = PropertiesService.getScriptProperties().getProperty(PLANILHA_PROP);
  if (!id) throw new Error('Execute inicializarAplicacao() antes de processar.');
  return SpreadsheetApp.openById(id);
}

function obterOuCriarEtiqueta_(nome) {
  return GmailApp.getUserLabelByName(nome) || GmailApp.createLabel(nome);
}

function bool_(v, padrao) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v === '' || v === null) return false;
  const t = String(v).trim().toLowerCase();
  if (['true', 'verdadeiro', 'sim', 's', '1', 'yes'].indexOf(t) >= 0) return true;
  if (['false', 'falso', 'não', 'nao', 'n', '0', 'no'].indexOf(t) >= 0) return false;
  return padrao;
}

function listaEmails_(texto) {
  return String(texto).split(/[;,\n]+/)
    .map(function(v) { return extrairEmail_(v).toLowerCase().trim(); })
    .filter(function(v) { return !!v; });
}

function extrairEmail_(texto) {
  const s = String(texto || '').trim();
  const m = s.match(/<([^>]+)>/);
  const valor = m ? m[1] : s;
  const email = valor.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return email ? email[0].toLowerCase() : valor.toLowerCase();
}

function extrairLinks_(texto) {
  const matches = String(texto || '').match(/https?:\/\/[^\s<>"'{}|\\^]+/gi) || [];
  const unicos = {};
  matches.forEach(function(url) {
    const limpo = url.replace(/[),.;!?]+$/g, '');
    if (limpo) unicos[limpo] = true;
  });
  return Object.keys(unicos);
}

function contar_(obj, chave) {
  obj[chave] = (obj[chave] || 0) + 1;
}

function html_(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function erroTexto_(e) {
  return e && e.message ? e.message : String(e);
}
