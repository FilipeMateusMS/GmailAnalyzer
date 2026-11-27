# Recursos do GmailAnalyzer

Esta pasta contém modelos de configuração e dados para inicializar ou conferir as abas da planilha usada pelo Google Apps Script.

## Arquivos

- `config.example.json`: modelo dos parâmetros que correspondem ao objeto `CONFIG` no início de `main.gs`.
- `regras.csv`: cabeçalho e exemplos de regras para a aba **Regras**.
- `links.csv`: estrutura e exemplo para a aba **Links**.
- `delecao.csv`: estrutura e exemplo para a aba **Delecao**.

## Como usar

1. Importe `main.gs` para um projeto do Google Apps Script.
2. No código, substitua `CONFIG.emailRelatorio` por um endereço real seu. O endereço deste repositório é fictício.
3. Execute `inicializarAplicacao()`. O script cria uma planilha no Google Drive, cria as três abas e insere uma regra demonstrativa na aba **Regras** caso ela esteja vazia.
4. Abra a URL da planilha exibida no log do Apps Script.
5. A regra `DEMO-001` já estará cadastrada. Para testá-la, envie para a sua própria caixa uma mensagem cujo assunto contenha `[DEMO GmailAnalyzer]` e cujo remetente seja `demo.sender@example.com` — ou ajuste o remetente na planilha para um endereço controlado por você.
6. Execute `processarEmails()` manualmente. Depois de validar, execute `configurarGatilhoDiario()`.

## Importação manual de CSV

Os CSVs são modelos de referência. O script não lê arquivos diretamente desta pasta do GitHub: o Apps Script executa no Google e não tem acesso automático aos arquivos do repositório.

Se quiser preencher uma aba manualmente, importe o CSV correspondente na aba de mesmo nome da planilha. Não existe aba de histórico de execuções: os dados de auditoria ficam somente no relatório enviado por e-mail. Preserve os cabeçalhos e a ordem das colunas. Para a aba **Regras**, não importe uma segunda linha de cabeçalho sobre a planilha já inicializada.

## Valores fictícios

Todos os endereços `example.com`, IDs `DEMO_*`, datas e mensagens são dados ilustrativos. Não representam mensagens ou contas reais. A regra de deleção de exemplo vem desativada.

**Segurança:** a ação `DELETAR` do código atual apenas aplica a etiqueta `DELETAR`, arquiva e registra a mensagem para revisão. Não realiza exclusão física nem move automaticamente para a lixeira.
