<?php

use App\Http\Controllers\Admin\AuthController;
use App\Http\Controllers\Admin\BannerController;
use App\Http\Controllers\Admin\BroadcastController;
use App\Http\Controllers\Admin\CategoryController;
use App\Http\Controllers\Admin\CommentController;
use App\Http\Controllers\Admin\ContentController;
use App\Http\Controllers\Admin\ForumAdminController;
use App\Http\Controllers\Admin\LevelController;
use App\Http\Controllers\Admin\ActivityController;
use App\Http\Controllers\Admin\CouponController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\FeatureController;
use App\Http\Controllers\Admin\PayController;
use App\Http\Controllers\Admin\PluginController;
use App\Http\Controllers\Admin\GroupController;
use App\Http\Controllers\Admin\RechargeController;
use App\Http\Controllers\Admin\ServiceController;
use App\Http\Controllers\Admin\ShopController;
use App\Http\Controllers\Admin\SourceController;
use App\Http\Controllers\Admin\SystemController;
use App\Http\Controllers\Admin\UserController;
use Illuminate\Support\Facades\Route;

Route::get('/admin/login', [AuthController::class, 'showLogin']);
Route::post('/admin/login', [AuthController::class, 'login']);
Route::post('/admin/logout', [AuthController::class, 'logout']);

Route::prefix('admin')->middleware('admin.auth')->name('admin.')->group(function () {
    Route::get('/', [DashboardController::class, 'index'])->name('dashboard');

    Route::get('/users', [UserController::class, 'index'])->name('users');
    Route::post('/users', [UserController::class, 'store'])->name('users.store');
    Route::get('/users/picker', [UserController::class, 'picker'])->name('users.picker');
    Route::get('/users/{id}', [UserController::class, 'show'])->name('users.show')->whereNumber('id');
    Route::post('/users/{id}', [UserController::class, 'update'])->name('users.update')->whereNumber('id');
    Route::post('/users/{id}/coin', [UserController::class, 'coin'])->name('users.coin')->whereNumber('id');
    Route::post('/users/{id}/balance', [UserController::class, 'balance'])->name('users.balance')->whereNumber('id');
    Route::post('/users/{id}/ban', [UserController::class, 'ban'])->name('users.ban')->whereNumber('id');
    Route::post('/users/{id}/password', [UserController::class, 'resetPassword'])->name('users.password')->whereNumber('id');
    Route::post('/users/{id}/avatar', [UserController::class, 'resetAvatar'])->name('users.avatar')->whereNumber('id');
    Route::post('/users/{id}/notify', [UserController::class, 'notify'])->name('users.notify')->whereNumber('id');
    Route::post('/users/{id}/role', [UserController::class, 'role'])->name('users.role')->whereNumber('id');
    Route::post('/users/{id}/identity', [UserController::class, 'identity'])->name('users.identity')->whereNumber('id');
    Route::post('/users/{id}/delete', [UserController::class, 'destroy'])->name('users.delete')->whereNumber('id');
    Route::post('/users/{id}/service', [ServiceController::class, 'accountAttach'])->name('users.service')->whereNumber('id');
    Route::post('/users/{id}/service/remove', [ServiceController::class, 'accountDetach'])->name('users.service.remove')->whereNumber('id');

    Route::get('/levels', [LevelController::class, 'index'])->name('levels');
    Route::post('/levels/recalc', [LevelController::class, 'recalc'])->name('levels.recalc');

    Route::get('/sources', [SourceController::class, 'index'])->name('sources');
    Route::post('/sources/{id}', [SourceController::class, 'update'])->name('sources.update')->whereNumber('id');
    Route::post('/sources/{id}/toggle', [SourceController::class, 'toggle'])->name('sources.toggle')->whereNumber('id');
    Route::post('/sources/{id}/delete', [SourceController::class, 'destroy'])->name('sources.delete')->whereNumber('id');

    Route::get('/categories', [CategoryController::class, 'index'])->name('categories');
    Route::post('/categories', [CategoryController::class, 'store'])->name('categories.store');
    Route::post('/categories/{id}', [CategoryController::class, 'update'])->name('categories.update')->whereNumber('id');
    Route::post('/categories/{id}/toggle', [CategoryController::class, 'toggle'])->name('categories.toggle')->whereNumber('id');
    Route::post('/categories/{id}/delete', [CategoryController::class, 'destroy'])->name('categories.delete')->whereNumber('id');

    Route::get('/comments', [CommentController::class, 'index'])->name('comments');
    Route::post('/comments/{id}/toggle', [CommentController::class, 'toggle'])->name('comments.toggle')->whereNumber('id');
    Route::post('/comments/{id}/delete', [CommentController::class, 'destroy'])->name('comments.delete')->whereNumber('id');

    Route::get('/announcements', [ContentController::class, 'announcements'])->name('announcements');
    Route::post('/announcements', [ContentController::class, 'announcementStore'])->name('announcements.store');
    Route::post('/announcements/{id}/delete', [ContentController::class, 'announcementDelete'])->name('announcements.delete')->whereNumber('id');

    Route::get('/forum/nodes', [ForumAdminController::class, 'nodes'])->name('forum.nodes');
    Route::post('/forum/nodes', [ForumAdminController::class, 'nodeStore'])->name('forum.nodes.store');
    Route::post('/forum/nodes/{id}', [ForumAdminController::class, 'nodeUpdate'])->name('forum.nodes.update')->whereNumber('id');
    Route::post('/forum/nodes/{id}/delete', [ForumAdminController::class, 'nodeDelete'])->name('forum.nodes.delete')->whereNumber('id');
    Route::get('/forum/topics', [ForumAdminController::class, 'topics'])->name('forum.topics');
    Route::post('/forum/topics/{id}/action', [ForumAdminController::class, 'topicAction'])->name('forum.topics.action')->whereNumber('id');
    Route::get('/forum/replies', [ForumAdminController::class, 'replies'])->name('forum.replies');
    Route::post('/forum/replies/{id}/delete', [ForumAdminController::class, 'replyDelete'])->name('forum.replies.delete')->whereNumber('id');

    Route::get('/banners', [BannerController::class, 'index'])->name('banners');
    Route::post('/banners', [BannerController::class, 'store'])->name('banners.store');
    Route::post('/banners/{id}', [BannerController::class, 'update'])->name('banners.update')->whereNumber('id');
    Route::post('/banners/{id}/toggle', [BannerController::class, 'toggle'])->name('banners.toggle')->whereNumber('id');
    Route::post('/banners/{id}/delete', [BannerController::class, 'destroy'])->name('banners.delete')->whereNumber('id');

    Route::get('/messages', [ContentController::class, 'messages'])->name('messages');
    Route::post('/messages', [ContentController::class, 'messageStore'])->name('messages.store');
    Route::post('/messages/{id}/delete', [ContentController::class, 'messageDelete'])->name('messages.delete')->whereNumber('id');

    Route::get('/feedbacks', [ContentController::class, 'feedbacks'])->name('feedbacks');
    Route::post('/feedbacks/{id}/reply', [ContentController::class, 'feedbackReply'])->name('feedbacks.reply')->whereNumber('id');

    Route::get('/service', [ServiceController::class, 'index'])->name('service');
    Route::get('/service/accounts', [ServiceController::class, 'accountIndex'])->name('service.accounts');
    Route::post('/service/accounts', [ServiceController::class, 'accountStore'])->name('service.accounts.store');
    Route::post('/service/accounts/attach', [ServiceController::class, 'accountAttachExisting'])->name('service.accounts.attach');
    Route::get('/service/feed', [ServiceController::class, 'feed'])->name('service.feed');
    Route::post('/service/reply', [ServiceController::class, 'reply'])->name('service.reply');
    Route::post('/service/account', [ServiceController::class, 'account'])->name('service.account');
    Route::post('/service/accounts/{id}/delete', [ServiceController::class, 'accountDelete'])->name('service.accounts.delete')->whereNumber('id');

    Route::get('/goods', [ShopController::class, 'goods'])->name('goods');
    Route::post('/goods', [ShopController::class, 'goodsStore'])->name('goods.store');
    Route::post('/goods/{id}', [ShopController::class, 'goodsUpdate'])->name('goods.update')->whereNumber('id');
    Route::post('/goods/{id}/delete', [ShopController::class, 'goodsDelete'])->name('goods.delete')->whereNumber('id');

    Route::get('/orders', [ShopController::class, 'orders'])->name('orders');
    Route::get('/orders/{id}/express', [ShopController::class, 'orderExpress'])->name('orders.express')->whereNumber('id');
    Route::get('/orders/{id}/express-map', [ShopController::class, 'orderExpressMap'])->name('orders.express.map')->whereNumber('id');
    Route::post('/orders/{id}/status', [ShopController::class, 'orderStatus'])->name('orders.status')->whereNumber('id');

    Route::get('/recharge', [RechargeController::class, 'packages'])->name('recharge');
    Route::post('/recharge/config', [RechargeController::class, 'configSave'])->name('recharge.config');
    Route::post('/recharge/packages', [RechargeController::class, 'packageStore'])->name('recharge.packages.store');
    Route::post('/recharge/packages/{id}', [RechargeController::class, 'packageUpdate'])->name('recharge.packages.update')->whereNumber('id');
    Route::post('/recharge/packages/{id}/delete', [RechargeController::class, 'packageDelete'])->name('recharge.packages.delete')->whereNumber('id');
    Route::get('/recharge/orders', [RechargeController::class, 'orders'])->name('recharge.orders');
    Route::post('/recharge/orders/{id}/paid', [RechargeController::class, 'orderPaid'])->name('recharge.orders.paid')->whereNumber('id');
    Route::post('/recharge/orders/{id}/cancel', [RechargeController::class, 'orderCancel'])->name('recharge.orders.cancel')->whereNumber('id');
    Route::post('/recharge/orders/{id}/refund', [RechargeController::class, 'orderRefund'])->name('recharge.orders.refund')->whereNumber('id');

    Route::get('/pay', [PayController::class, 'index'])->name('pay');
    Route::post('/pay', [PayController::class, 'save'])->name('pay.save');
    Route::post('/pay/probe', [PayController::class, 'probe'])->name('pay.probe');

    Route::get('/activities', [ActivityController::class, 'index'])->name('activities');
    Route::post('/activities', [ActivityController::class, 'store'])->name('activities.store');
    Route::post('/activities/prize/{id}/delete', [ActivityController::class, 'prizeDelete'])->name('activities.prize.delete')->whereNumber('id');
    Route::post('/activities/prize/{id}', [ActivityController::class, 'prizeUpdate'])->name('activities.prize.update')->whereNumber('id');
    Route::post('/activities/{id}/prizes', [ActivityController::class, 'prizeStore'])->name('activities.prizes')->whereNumber('id');
    Route::post('/activities/{id}', [ActivityController::class, 'update'])->name('activities.update')->whereNumber('id');
    Route::post('/activities/{id}/delete', [ActivityController::class, 'destroy'])->name('activities.delete')->whereNumber('id');

    Route::get('/coupons', [CouponController::class, 'index'])->name('coupons');
    Route::post('/coupons', [CouponController::class, 'store'])->name('coupons.store');
    Route::post('/coupons/grant', [CouponController::class, 'grant'])->name('coupons.grant');
    Route::post('/coupons/{id}', [CouponController::class, 'update'])->name('coupons.update')->whereNumber('id');
    Route::post('/coupons/{id}/toggle', [CouponController::class, 'toggle'])->name('coupons.toggle')->whereNumber('id');
    Route::post('/coupons/{id}/delete', [CouponController::class, 'destroy'])->name('coupons.delete')->whereNumber('id');

    Route::get('/broadcast', [BroadcastController::class, 'index'])->name('broadcast');
    Route::post('/broadcast', [BroadcastController::class, 'send'])->name('broadcast.send');

    Route::get('/releases', [SystemController::class, 'releases'])->name('releases');
    Route::post('/releases', [SystemController::class, 'releaseStore'])->name('releases.store');
    Route::post('/releases/{id}/delete', [SystemController::class, 'releaseDelete'])->name('releases.delete')->whereNumber('id');

    Route::get('/features', [FeatureController::class, 'index'])->name('features');
    Route::post('/features/save', [FeatureController::class, 'save'])->name('features.save');
    Route::post('/features/reset', [FeatureController::class, 'reset'])->name('features.reset');

    Route::get('/plugins', [PluginController::class, 'index'])->name('plugins');
    Route::post('/plugins/save', [PluginController::class, 'save'])->name('plugins.save');
    Route::post('/plugins/{id}/toggle', [PluginController::class, 'toggle'])->name('plugins.toggle')->whereNumber('id');
    Route::post('/plugins/{id}/delete', [PluginController::class, 'destroy'])->name('plugins.delete')->whereNumber('id');

    // 群聊管理（实时生效：APP 2-4 秒轮询同步）
    Route::get('/groups', [GroupController::class, 'index'])->name('groups');
    Route::post('/groups/settings', [GroupController::class, 'settings'])->name('groups.settings');
    Route::get('/groups/{id}', [GroupController::class, 'show'])->name('groups.show')->whereNumber('id');
    Route::post('/groups/{id}/update', [GroupController::class, 'update'])->name('groups.update')->whereNumber('id');
    Route::post('/groups/{id}/mute-member', [GroupController::class, 'muteMember'])->name('groups.mute_member')->whereNumber('id');
    Route::post('/groups/{id}/remove-member', [GroupController::class, 'removeMember'])->name('groups.remove_member')->whereNumber('id');
    Route::post('/groups/{id}/approve', [GroupController::class, 'approve'])->name('groups.approve')->whereNumber('id');
    Route::post('/groups/{id}/messages/{messageId}/delete', [GroupController::class, 'deleteMessage'])->name('groups.message.delete')->whereNumber('id')->whereNumber('messageId');

    Route::get('/settings', [SystemController::class, 'settings'])->name('settings');
    Route::post('/settings', [SystemController::class, 'settingsSave'])->name('settings.save');
    Route::get('/settings/data-check', [SystemController::class, 'dataCheck'])->name('settings.data-check');
    Route::post('/settings/data-check/repair', [SystemController::class, 'dataCheckRepair'])->name('settings.data-check.repair');

    Route::get('/admins', [SystemController::class, 'admins'])->name('admins');
    Route::post('/admins', [SystemController::class, 'adminStore'])->name('admins.store');
    Route::post('/admins/{id}/password', [SystemController::class, 'adminPassword'])->name('admins.password')->whereNumber('id');
    Route::post('/admins/{id}/role', [SystemController::class, 'adminRole'])->name('admins.role')->whereNumber('id');
    Route::post('/admins/{id}/delete', [SystemController::class, 'adminDelete'])->name('admins.delete')->whereNumber('id');

    Route::post('/roles', [SystemController::class, 'roleStore'])->name('roles.store');
    Route::post('/roles/{id}', [SystemController::class, 'roleUpdate'])->name('roles.update')->whereNumber('id');
    Route::post('/roles/{id}/delete', [SystemController::class, 'roleDelete'])->name('roles.delete')->whereNumber('id');

    Route::get('/logs', [SystemController::class, 'logs'])->name('logs');
});
