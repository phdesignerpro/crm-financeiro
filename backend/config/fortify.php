<?php

use Laravel\Fortify\Features;

return [
    'guard' => 'web',
    'passwords' => 'users',
    'username' => 'email',
    'email' => 'email',
    'lowercase_usernames' => true,
    'home' => '/',
    'prefix' => 'api/auth',
    'domain' => null,
    'middleware' => ['web', 'throttle:auth'],
    'auth_middleware' => 'auth',
    'limiters' => ['login' => 'login', 'two-factor' => 'two-factor', 'confirm-password' => 'confirm-password'],
    'views' => false,
    // Sem registro público: contas são criadas por `app:install` ou por convite.
    'features' => [
        Features::resetPasswords(),
        Features::updateProfileInformation(),
        Features::updatePasswords(),
        Features::twoFactorAuthentication(['confirm' => true, 'confirmPassword' => true]),
    ],
];
