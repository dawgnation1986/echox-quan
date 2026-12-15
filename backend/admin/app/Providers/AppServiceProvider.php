<?php

namespace App\Providers;

use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // 走隧道 / 反代时 Laravel 只看到 http，生成的跳转地址会掉回 http。
        // 这里按转发头把协议纠正成 https，免密登录跳控制台就不会多绕一跳。
        if (!$this->app->runningInConsole()) {
            $proto = (string)request()->header('X-Forwarded-Proto', '');
            $cf = (string)request()->header('CF-Visitor', '');
            if (stripos($proto, 'https') !== false || stripos($cf, 'https') !== false) {
                URL::forceScheme('https');
            }
        }
    }
}
