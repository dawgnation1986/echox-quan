<?php

use App\Http\Controllers\Admin\SsoController;
use Illuminate\Support\Facades\Route;

Route::get('/', fn() => redirect('/admin'));

// APP 免密进后台：票据兑换成会话后再跳控制台
Route::get('/admin/sso', [SsoController::class, 'consume'])->name('admin.sso');
