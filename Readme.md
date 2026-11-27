# Requisitos Funcionais — Gerenciador Automatizado de Gmail

## 1. Objetivo

Desenvolver uma aplicação utilizando Google Apps Script para automatizar o gerenciamento de mensagens do Gmail.

A aplicação deverá consultar mensagens ainda não processadas, identificar correspondências com regras configuradas, executar as ações correspondentes, armazenar links encontrados e gerar relatórios por e-mail.

## 2. Convenções de processamento

- Quando uma mensagem for processada ela terá a seguinte etiqueta ```Processado```
- A aplicação não deverá marcar mensagens automaticamente como lidas.

## 3. Configuração da aplicação

A aplicação deverá consultar um arquivo que estará na mesma pasta do arquivo de principal que terá uma variável com as seguintes configurações

### Parâmetros

| Parâmetro | Descrição |
|---|---|
| maxEmailProcessados | Quantidade máxima de e-mails processados por execução |
| emailRelatorio | Endereço de e-mail que receberá os relatórios |
| etiquetaRelatorios | Etiqueta utilizada para classificar os relatórios enviados |
| etiquetaProcessados | Etiqueta opcional para identificar mensagens processadas |
| etiquetaDeletar | Etiqueta utilizada para identificar mensagens autorizadas para exclusão |
| timezone | Fuso horário utilizado nos registros e relatórios |

## 4. Configuração das regras de processamento

A aplicação deverá consultar uma tabela armazenada no Google Drive contendo as regras utilizadas para identificar e processar mensagens.

### Estrutura da tabela de regras

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| id | String | Sim | Identificador único da regra |
| ativo | Boolean | Sim | Define se a regra está habilitada |
| acao | String | Sim | Ação que deverá ser executada |
| regexToBody | String | Não | Expressão regular para pesquisar no corpo |
| regexToAssunto | String | Não | Expressão regular para pesquisar no assunto |
| emailsInclusosDaAcao | String | Não | Lista de remetentes autorizados |
| emailsExcluidosDaAcao | String | Não | Lista de remetentes ignorados |
| etiqueta | String | Não | Etiqueta utilizada pela ação |
| arquivar | Boolean | Sim | Define se a mensagem deverá ser arquivada |
| favoritar | Boolean | Sim | Define se a mensagem deverá ser favoritada |
| prioridade | Integer | Não | Ordem de avaliação das regras |
| descricao | String | Sim | Descrição da regra |
| incluirNoRelatorio | Boolean | Sim | define se a regra terá uma seção no relatório. |
| nomeNoRelatorio | String | Sim | define se a regra terá uma seção no relatório. |

### Validações

1. Pelo menos um dos campos `regexToBody` ou `regexToAssunto` deverá possuir valor.
2. Os campos `emailsInclusosDaAcao` e `emailsExcluidosDaAcao` não poderão possuir valores simultaneamente.
3. Quando `emailsInclusosDaAcao` estiver preenchido, somente os remetentes informados poderão executar a ação.
4. Quando `emailsExcluidosDaAcao` estiver preenchido, os remetentes informados não poderão executar a ação.
5. Quando ambos estiverem vazios, a regra poderá ser aplicada a qualquer remetente que corresponda aos critérios de pesquisa.
6. Quando a ação exigir uma etiqueta, o campo `etiqueta` deverá ser obrigatório.
7. Expressões regulares inválidas deverão gerar registro de erro e impedir a execução daquela regra.

### Ações disponíveis

- ENVIAR_PARA_ETIQUETA
- DELETAR( Envia para a etiqueta de deleção e arquiva )

- Toda mensagem processada será colocada com a etiqueta ```Processado```
- A ação de arquivamento será controlada pelo campo `arquivar`, no caso da ação DELETAR sempre arquiva

## 5. Processamento dos e-mails

A aplicação deverá:

1. Consultar mensagens que ainda não tem a etiqueta ```Processado```
2. Respeitar o limite definido em `maxEmailProcessados`.
3. Obter o assunto, remetente, corpo, data de recebimento e identificador da mensagem.
4. Consultar as regras ativas.
5. Verificar as expressões regulares e os remetentes autorizados.
6. Executar as ações correspondentes.
7. Registrar os resultados das operações.
8. Colocar a etiqueta ```Processado``` somente após a conclusão bem-sucedida do processamento.

### Regras de exclusão

A exclusão deverá possuir um mecanismo de segurança.

- Uma mensagem somente poderá ser excluída quando estiver identificada pela etiqueta `DELETAR`.
- Quando o arquivo de configuração colocar que deve deletar, os emails que se encaixam na regra devem ser armazenados em uma tabela de deleção com os seguintes campos

| Parâmetro | Descrição |
|---|---|
| dataNaLixeira | Data que foi colocado na lixeira |
| emailId | Identificador do email |

### Arquivamento

Quando `arquivar = true`, a mensagem deverá receber a etiqueta configurada e ser removida da Caixa de entrada.

Quando `arquivar = false`, a mensagem deverá permanecer na Caixa de entrada.

## 6. Armazenamento de links

A aplicação deverá possuir uma tabela no Google Drive para armazenar links encontrados nas mensagens processadas.

### Estrutura da tabela

| Campo | Tipo | Descrição |
|---|---|---|
| id | String | Identificador único do registro |
| link | String | URL encontrada |
| ativo | Boolean | Indica se o link continua ativo |
| remetente | String | Remetente da mensagem |
| linkGmail | String | Link para acessar a mensagem original |
| dataUltimoEnvio | DateTime | Data do último envio do link |
| dataPrimeiroEnvio | DateTime | Data em que o link foi identificado pela primeira vez |
| emailId | String | Identificador da mensagem de origem |

### Regras

1. Links encontrados deverão ser armazenados na tabela.
2. A aplicação deverá verificar se o link já existe antes de cadastrar um novo registro.
3. Links repetidos não deverão gerar registros duplicados.
4. Quando um link já cadastrado for encontrado novamente, deverá ser atualizado o campo `dataUltimoEnvio`.
5. Os links encontrados durante a execução deverão ser incluídos no relatório enviado por e-mail.

## 7. Relatórios por e-mail

Ao final de cada execução, a aplicação deverá enviar um e-mail para o endereço configurado em `emailRelatorio`.

O relatório deve agrupar as mensagens por regra ( as mensagens que tiverem incluirNoRelatorio = true ), em vez de simplesmente listar todas juntas. Assim, você consegue identificar rapidamente quais mensagens importantes foram encontradas por cada critério.

O e-mail deverá receber a etiqueta `RELATORIOS`.

### Conteúdo do relatório

- Data e horário da execução.
- Quantidade de mensagens analisadas.
- Quantidade de mensagens etiquetadas.
- Quantidade de mensagens arquivadas.
- Quantidade de mensagens excluídas.
- Regras que tiveram erros
- Relação das etiquetas aplicadas e suas respectivas quantidades.
- Relação dos links encontrados, com remetente e link para a mensagem original. ( Já processados os links )
- Mensagens que forem de regras que contém ```incluirNoRelatorio = true``` devem estar no relátorio o links para o email

O relatório deverá ser enviado mesmo quando nenhuma mensagem for processada, permitindo acompanhar a execução da automação.

## 8. Execução automática

A aplicação deverá permitir execução automática por meio de gatilhos de tempo do Google Apps Script.

A frequência deverá ser configurável para todo as 16:00 

## 9. Estrutura do repositório e inicialização

A implementação atual está concentrada em `main.gs`. Os modelos de arquivos auxiliares ficam em `resources/`:

- `config.example.json`: referência dos parâmetros do objeto `CONFIG` em `main.gs`.
- `regras.csv`: modelo de regras com uma regra de demonstração ativa e uma regra de deleção inativa.
- `links.csv` e `delecao.csv`: modelos das tabelas de apoio.

Os arquivos em `resources/` são modelos para consulta/importação manual; o Google Apps Script não carrega automaticamente arquivos da pasta do GitHub. Ao executar `inicializarAplicacao()`, o código cria uma planilha no Google Drive com as abas `Regras`, `Links` e `Delecao`, e insere uma regra demonstrativa se a aba `Regras` estiver vazia. O histórico da execução não é gravado em uma aba: a auditoria é feita exclusivamente pelo relatório enviado por e-mail.

Antes de executar o processamento, informe um endereço real em `CONFIG.emailRelatorio`. Os endereços `example.com`, IDs e registros com prefixo `DEMO` são fictícios. Para testar a regra demonstrativa, ajuste o remetente na aba `Regras` para um endereço que você controla e envie uma mensagem com `[DEMO GmailAnalyzer]` no assunto.

A ação `DELETAR` apenas etiqueta, arquiva e registra para revisão. A implementação não faz exclusão física automática.
