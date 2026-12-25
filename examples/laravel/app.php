<?php
// Replaces bootstrap/app.php of a fresh Laravel app. The shop's routes get no web middleware, so webhooks need no CSRF token.
use Illuminate\Foundation\Application;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(using: function () {
        require __DIR__.'/../routes/shop.php';
    })
    ->withMiddleware(function () {})
    ->withExceptions(function () {})
    ->create();
