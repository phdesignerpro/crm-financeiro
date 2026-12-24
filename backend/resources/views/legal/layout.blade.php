<!doctype html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title') · PH Growth Studio</title>
    <link rel="icon" href="/app/icone-phgrowth.png" type="image/png">
    <style>
        body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.6; color: #1c1b29; background: #f6f7fb; margin: 0; padding: 24px 16px; }
        main { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 28px; }
        h1 { font-size: 26px; margin: 0 0 4px; } h2 { font-size: 18px; margin: 28px 0 8px; }
        a { color: #b00208; } nav { margin-bottom: 20px; font-size: 14px; } nav a { margin-right: 16px; }
        .muted { color: #6b7280; font-size: 14px; }
    </style>
</head>
<body>
<main>
    <nav><a href="/sobre">Sobre</a><a href="/privacidade">Política de Privacidade</a><a href="/termos">Termos de Serviço</a><a href="/entrar">Entrar</a></nav>
    @yield('content')
    <p class="muted">PH Growth · Contato: <a href="mailto:{{ config('app.contact_email') }}">{{ config('app.contact_email') }}</a></p>
</main>
</body>
</html>
