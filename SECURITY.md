# Segurança

Os controles abaixo estão implementados, mas **o sistema não passou por teste de invasão nem auditoria externa**
e não deve ser declarado "totalmente seguro".

## Implementado

- Senhas com bcrypt; mínimo de 12 caracteres com maiúscula, minúscula e número.
- 2FA TOTP (segredo criptografado) com confirmação e códigos de recuperação.
- Limites: login (5/min por e-mail e IP, 20/min por IP, 30/h por e-mail), 2FA, senha, convites e API.
- Sem cadastro público; recuperação de senha não revela se o e-mail existe.
- Sessão no banco, criptografada, cookie HttpOnly, SameSite=Lax e Secure em produção; troca e redefinição de senha
  encerram sessões; desativação de usuário vale na requisição seguinte.
- CSRF; consultas parametrizadas (Eloquent); React escapa a saída; CSP e demais cabeçalhos; HTTPS obrigatório.
- Autorização no backend e regras contra escalonamento (ninguém concede o que não tem; último proprietário protegido).
- Logotipo: só PNG/JPG/WebP, regravado no servidor e guardado fora da pasta pública.
- Anexos: tipos permitidos conferidos pelo conteúdo e pela extensão, até 10 MB, nome aleatório, fora da pasta
  pública, entregues como download; contratos só com `clients.financial`.
- Links de contas aceitam apenas http/https.
- Tokens de convite com hash; links sensíveis usam o fragmento da URL (não vai para logs do servidor).
- `composer audit` e `npm audit` sem vulnerabilidades conhecidas em 24/12/2026.

## Revisão da 1.0 (24/12/2026)

Revisão interna, feita por quem desenvolveu: controllers conferidos quanto à autorização (as exceções são rotas por
código/assinatura ou dados do próprio usuário), modelos com isolamento por organização, nenhuma consulta montada com
texto do usuário, nenhum `{!! !!}` nem `dangerouslySetInnerHTML`, dependências auditadas. Backup e restauração
testados em ambiente local.

## Ainda pendente

- Teste de invasão ou revisão independente antes de vender como SaaS.
- Testar uma restauração a partir de um backup de produção; a cópia para fora é manual.
- Obrigar 2FA por função; troca de e-mail com confirmação.
- LGPD: exportação e anonimização de dados de titulares.
- Antivírus em anexos.

## Cuidados operacionais

- Nunca versionar ou compartilhar `.env`. **Guarde a `APP_KEY` em local seguro**: sem ela não se recuperam os
  dados criptografados (2FA), e trocá-la derruba as sessões.
- `APP_DEBUG=false` em produção. Rode as auditorias de dependências a cada atualização.
- Dados tratados (LGPD): usuários (nome, e-mail, IP, navegador) e clientes (CPF/CNPJ, contatos, documentos). Retenção da auditoria:
  `AUDIT_RETENTION_DAYS` (padrão 365).
- Vulnerabilidades: reporte de forma privada ao responsável pelo projeto, sem abrir issue pública.

## CRM (V0.3)

- Mesmo isolamento por organização; etapa, serviço, responsável e proposta de outra agência são recusados.
- PDF gerado no servidor com acesso remoto, PHP e JavaScript desligados; textos do usuário são escapados.

## Projetos (V0.4)

- Mesmo isolamento por organização; responsável, cliente, dependência e anexo de outra agência são recusados.
- Anexos fora da pasta pública, com tipo e tamanho validados, entregues só como download.
- `projects.view` mostra todos os projetos da agência, inclusive o nome do cliente; não há visibilidade por projeto.

## Financeiro (V0.5)

- Acesso restrito a `finance.view`/`finance.manage`; lançamentos, baixas, exclusões e exportações são auditados.
- CSV neutraliza textos que poderiam virar fórmulas na planilha.
- Recomendado: 2FA para quem tem acesso financeiro e cópia periódica dos backups para fora do servidor.

## Social media e link do cliente (V0.6)

- O código do link fica no fragmento (`#`) do endereço, que não vai para os logs; o banco guarda só o hash.
- O link dá acesso apenas aos conteúdos visíveis daquele cliente, nunca a rascunhos ou comentários internos.
- Quem tiver o link pode aprovar em nome do cliente: o nome informado não é verificado. Use validade curta e cancele links vazados.
- Limite de requisições no acesso público; arquivos só por URL assinada e com o link ainda ativo.

## Importação de relatórios (V0.7)

- CSV de até 5 MB e 20 mil linhas, lido em memória e não armazenado.
- Nenhuma credencial de plataforma de anúncios é pedida ou guardada nesta versão.

## Monitoramento de sites (V0.8)

- Como o endereço é digitado pelo usuário, a consulta só conecta em IPs públicos, portas 80 e 443,
  com o IP resolvido fixado na conexão e sem seguir redirecionamentos (contra SSRF).
- O corpo da resposta é descartado. Endereços com usuário e senha são recusados.
- O sistema não guarda senhas de hospedagem ou painéis, apenas onde o acesso está.

## Relatórios e inteligência artificial (V0.9)

- A chave de API é cifrada com `APP_KEY`, nunca volta pela API e não é registrada em log ou auditoria.
- Enviados ao provedor: indicadores, nomes de campanhas e contas, títulos publicados e anotações de otimização.
  Não são enviados nome do cliente (salvo se constar nesses textos), contatos nem valores financeiros da agência.
- Textos dos dados são tratados como dados, não como instruções; a resposta não executa nenhuma ação.
- A análise só aparece para a equipe. O cliente lê apenas o texto salvo por uma pessoa.
- O link do cliente não inclui a parte interna do relatório.

## Integração com a Meta (0.10.0)

- Tokens e chave secreta cifrados com `APP_KEY`; nunca voltam ao navegador; chamadas usam `appsecret_proof` se a chave secreta for informada.
- Arquivos ficam privados; a Meta os baixa por endereço com assinatura HMAC no caminho, válido por 3 horas.
- A chamada que publica não é repetida automaticamente, para não postar duas vezes.
- Somente leitura nos anúncios: nenhuma campanha ou orçamento é alterado.

## Google Ads (0.16.0)

- Chave secreta e token de renovação cifrados no banco e nunca devolvidos ao navegador; o token de acesso fica só em memória.
- O retorno do OAuth exige sessão autenticada, permissão `integrations.manage` e `state` aleatório de uso único ligado à organização. O resultado volta para a tela como código, sem texto vindo da URL.
- Escopo `adwords` (o único da Google Ads API). O sistema só lê: nenhuma campanha ou orçamento é alterado.

## Gestor de tráfego IA (0.17.0)

- A página de destino é lida com as mesmas proteções contra SSRF do monitor de sites (só IP público, portas 80/443, cada redirecionamento revalidado, até 600 KB).
- E-mails e sequências de dígitos são mascarados antes do envio ao provedor de IA. Os detalhes consultados não são guardados; só o resultado da análise.
- Textos de anúncios, termos pesquisados e páginas são tratados como dados, nunca como instruções; a IA não tem ferramentas nem escrita nas plataformas.
