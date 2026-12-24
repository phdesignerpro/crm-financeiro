@extends('legal.layout')
@section('title', 'Política de Privacidade')
@section('content')
    <h1>Política de Privacidade</h1>
    <p class="muted">Atualizada em 24/12/2026.</p>
    <p>Esta política explica como a PH Growth trata dados no PH Growth Studio (app.phgrowth.com.br), em linha com a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).</p>

    <h2>Quais dados tratamos</h2>
    <ul>
        <li><strong>Usuários da plataforma:</strong> nome, e-mail, senha (guardada somente como resumo criptográfico), sessões e registro das ações feitas no sistema.</li>
        <li><strong>Clientes e contatos da agência:</strong> dados cadastrais e comerciais, documentos, projetos, conteúdos e lançamentos informados pela equipe.</li>
        <li><strong>Google Ads:</strong> identificação e nome das contas de anúncios, nomes de campanhas e resultados diários (investimento, impressões, cliques, conversões e valor das conversões). Quando a equipe pede uma análise, são consultados também palavras-chave, termos pesquisados, textos dos anúncios, configurações das campanhas e ações de conversão.</li>
        <li><strong>Meta (Facebook, Instagram e Meta Ads):</strong> Páginas, perfis e contas de anúncios vinculados, resultados de campanhas e os conteúdos publicados pela plataforma.</li>
    </ul>

    <h2>Para que usamos</h2>
    <p>Prestar os serviços contratados, gerar painéis e relatórios de resultados, publicar os conteúdos aprovados, manter a segurança do sistema e cumprir obrigações legais. Não vendemos dados e não os usamos para publicidade própria.</p>

    <h2>Dados obtidos das APIs do Google</h2>
    <p>O acesso ao Google Ads depende da autorização do titular da conta Google (OAuth) e é usado somente para ler os resultados das campanhas. A plataforma não altera campanhas, anúncios ou orçamentos.</p>
    <p>O uso e a transferência das informações recebidas das APIs do Google obedecem à <a href="https://developers.google.com/terms/api-services-user-data-policy">Política de Dados do Usuário dos Serviços de API do Google</a>, incluindo os requisitos de Uso Limitado. Esses dados não são vendidos, não são usados para publicidade e não são usados para treinar modelos de inteligência artificial.</p>

    <h2>Compartilhamento</h2>
    <ul>
        <li><strong>Cliente da agência:</strong> vê os resultados das próprias campanhas nos relatórios, PDFs e links que a equipe envia.</li>
        <li><strong>Inteligência artificial, quando a equipe pede uma análise:</strong> nomes de campanhas, palavras-chave, termos pesquisados, textos e criativos de anúncios, configurações, resultados, o conteúdo público das páginas de destino, anotações de otimização, títulos de conteúdos e observações escritas pela equipe são enviados ao provedor configurado pela agência (Anthropic, OpenAI ou Google) somente para gerar aquele texto. Isso inclui resultados do Google Ads.</li>
        <li><strong>Infraestrutura:</strong> hospedagem na Hostinger.</li>
        <li><strong>Autoridades:</strong> quando houver obrigação legal.</li>
    </ul>

    <h2>Segurança e cookies</h2>
    <p>O acesso é por HTTPS, com controle de permissões. Tokens e chaves de integração são guardados cifrados. Usamos apenas cookies necessários para o login e a proteção da sessão, e uma preferência de tema no navegador.</p>

    <h2>Por quanto tempo guardamos</h2>
    <p>Os dados ficam enquanto forem necessários à prestação do serviço ou exigidos por lei. Ao desconectar o Google nas Integrações, a autorização é revogada e as credenciais são apagadas. Os resultados já importados continuam nos relatórios até serem excluídos pela equipe ou a pedido do titular.</p>

    <h2>Seus direitos</h2>
    <p>Você pode pedir acesso, correção ou exclusão dos seus dados, e informações sobre o compartilhamento, pelo e-mail abaixo. Também pode retirar o acesso da plataforma a qualquer momento em <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>.</p>
@endsection
