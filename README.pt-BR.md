[English](README.md) · [Português](README.pt-BR.md)

# tenant-isolation-lab

[![CI](https://github.com/arthurribettm/tenant-isolation-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/arthurribettm/tenant-isolation-lab/actions/workflows/ci.yml)

Um projeto de estudo sobre testes de **permissões de API e isolamento de tenants**.
É uma pequena API para duas oficinas de bicicleta fictícias. Todos os dados e tokens são inventados,
e ninguém usa isso em produção.

## O problema

Em um sistema multi-tenant, um único banco de dados guarda os dados de várias empresas.
Dois bugs são graves e fáceis de passar batido em testes manuais:

- um usuário de uma empresa lê ou altera dados de outra empresa chutando um id;
- um usuário vê ou faz algo que o papel dele não deveria permitir.

Este laboratório aplica o isolamento no Postgres com Row-Level Security (RLS) e os papéis na API.
Depois testa os dois e confere se os testes realmente falham quando a proteção é quebrada.

```
request -> token -> role check -> transaction: set tenant, SET LOCAL ROLE app_user -> RLS -> response filter
```

Stack: TypeScript, Fastify, [PGlite](https://pglite.dev) (Postgres no próprio processo, sem Docker),
Zod, Playwright Test.

## Como rodar

Precisa do Node 20 ou superior. Não precisa baixar navegador.

```sh
npm ci
npm run typecheck
npm test                 # testes de API e banco de dados
npm run verify:defects   # prova que os testes pegam os defeitos plantados
npm start                # opcional: roda a API em uma porta livre
```

Com a API rodando:

```sh
curl -H "Authorization: Bearer demo-north-owner" http://127.0.0.1:PORT/work-orders
```

Os tokens seguem o formato `demo-<north|south>-<owner|mechanic|reception>`.

## Matriz de permissões

| Recurso | Ação | owner | mechanic | reception |
| --- | --- | :-: | :-: | :-: |
| customers | list, get | sim | sim | sim |
| customers | create, update | sim | não | sim |
| customers | delete | sim | não | não |
| bikes | list, get | sim | sim | sim |
| bikes | create | sim | não | sim |
| bikes | update | sim | sim | sim |
| bikes | delete | sim | não | não |
| work-orders | list, get | sim | sim | sim |
| work-orders | create | sim | não | sim |
| work-orders | update | sim | sim | não |
| work-orders | delete | sim | não | não |
| work-orders | ler ou gravar `internalCostCents` | sim | não | não |

[`tests/matrix.spec.ts`](tests/matrix.spec.ts) guarda essa tabela como dados e gera um teste
por célula. Ela é escrita à mão, e não importada do código do servidor: se os testes lessem
as regras do próprio servidor, uma regra errada ainda assim passaria.

A suíte tem 97 testes. Ela verifica o isolamento nos dois sentidos entre `north` e `south`.
Um registro de outro tenant retorna `404`, o mesmo que um registro que não existe.

O teste da matriz aponta qualquer rota registrada que falte na tabela. Ele inclui as rotas HEAD automáticas.
Os testes de validação rejeitam JSON malformado, patches vazios, preços negativos e status desconhecidos de ordens de serviço.
Eles também verificam que excluir um cliente com bicicleta retorna `409`.
Após cada recusa, os testes consultam os dados novamente e conferem que ficaram iguais.

## Onde olhar

| Arquivo | Conteúdo |
| --- | --- |
| [`migrations/`](migrations) | schema, papel `app_user`, políticas de RLS |
| [`src/db.ts`](src/db.ts) | a transação que define o tenant e reduz privilégios |
| [`src/app.ts`](src/app.ts) | rotas e SQL. As consultas não têm `where tenant_id`, de propósito |
| [`tests/`](tests) | testes de matriz, cross-tenant, campo financeiro e banco de dados |

Dois detalhes fáceis de errar:

- **Superusers ignoram RLS.** O PGlite conecta como superuser, então toda consulta de negócio
  troca para `app_user` antes. Um teste confere qual papel está realmente rodando as consultas.
- **Checagens de chave estrangeira ignoram RLS.** As chaves incluem `tenant_id`, para que uma
  bicicleta não possa apontar para o cliente de outra oficina.

## Defeitos plantados

Cada um é um bug realista, ligado com `PLANTED_DEFECT=<name>`.
Só funciona com `NODE_ENV=test`; fora disso, a aplicação se recusa a iniciar.

| Nome | O bug | O que pega o bug |
| --- | --- | --- |
| `rls-bypass` | a aplicação esquece o `SET LOCAL ROLE`, então as consultas rodam como superuser e veem todos os tenants | testes cross-tenant e de banco de dados |
| `finance-leak` | o filtro de resposta deixa todos os papéis verem `internalCostCents` | testes financeiros e schemas estritos de resposta |
| `reception-delete` | `reception` tem permissão para excluir | as linhas de "reception não pode excluir" da matriz |
| `empty-patch-status` | um patch vazio retorna `422` em vez de `400` | o teste de validação do patch vazio |

`npm run verify:defects` roda a suíte uma vez sem defeitos (precisa passar) e uma vez para cada
defeito (precisa falhar na área esperada). Um crash ou erro de carregamento não conta como detecção.

## CI

O GitHub Actions roda typecheck, testes e a verificação de defeitos no Node 20 e 22, e guarda
os relatórios como artifact.

## Limites honestos

- Isto é um laboratório, não um produto real. A autenticação é um token estático falso.
- O processo ainda mantém uma conexão de superuser (usada para migrations e busca de token).
  `SET LOCAL ROLE` pode ser desfeito por SQL rodando na mesma sessão, então o RLS aqui não protege
  contra SQL injection. As consultas usam parâmetros, mas nenhum teste tenta atacá-las. Um sistema
  real deve conectar com um login separado sem direitos de superuser.
- O PGlite tem uma única conexão. Nada aqui testa pools de conexão ou requisições simultâneas,
  que é onde uma configuração de tenant pode vazar entre requisições.
- O campo financeiro é ocultado pela API, não por permissões de coluna no banco de dados.
- Quatro defeitos plantados mostram que os testes conseguem falhar para esses bugs. Não provam que
  a suíte encontra todo bug de permissão.
- Sem paginação, rate limiting, log de auditoria ou teste de carga.

## O que eu faria em seguida

- Rodar os mesmos testes contra um servidor Postgres real com login sem superuser e pool de conexões.
- Adicionar um teste de concorrência misturando requisições dos dois tenants.
- Proteger `internal_cost_cents` também no banco de dados.
- Conferir automaticamente se toda tabela com `tenant_id` está com RLS habilitado.

## Como foi construído

Construído com Claude Code como projeto de estudo. A matriz de permissões e os defeitos plantados
estão ali para que o resultado possa ser verificado rodando o código, sem precisar confiar no autor
ou na IA.

## Licença

[MIT](LICENSE)
