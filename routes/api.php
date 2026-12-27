<?php

use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\TransporterDocumentsController;
use App\Http\Controllers\Api\EnquiryController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\MarketplaceController;
use App\Http\Middleware\AuthenticateAccount;
use App\Http\Middleware\EnsureSameOrigin;
use App\Http\Middleware\RequireAccountType;
use App\Http\Middleware\RequireAdministrator;
use Illuminate\Support\Facades\Route;

Route::get('/health', [HealthController::class, 'show']);
Route::get('/marketplace/public-demand', [MarketplaceController::class, 'publicDemand'])->middleware('throttle:120,1');
Route::post('/enquiries', [EnquiryController::class, 'store'])->middleware(EnsureSameOrigin::class);

Route::prefix('auth')->group(function (): void {
    Route::post('/register', [AuthController::class, 'register'])->middleware(['throttle:10,1', EnsureSameOrigin::class]);
    Route::post('/login', [AuthController::class, 'login'])->middleware(['throttle:10,1', EnsureSameOrigin::class]);
    Route::post('/logout', [AuthController::class, 'logout'])->middleware(EnsureSameOrigin::class);
    Route::post('/forgot', [AuthController::class, 'forgot'])->middleware(['throttle:5,1', EnsureSameOrigin::class]);
    Route::post('/reset', [AuthController::class, 'reset'])->middleware(['throttle:10,1', EnsureSameOrigin::class]);
    Route::get('/me', [AuthController::class, 'me'])->middleware(AuthenticateAccount::class);
});

// The setup secret is accepted only while no administrator exists. Afterward,
// all administrator creation requires a live administrator session.
Route::post('/admin/setup', [AdminController::class, 'setupFirstAdministrator'])->middleware(['throttle:5,1', EnsureSameOrigin::class]);
Route::middleware(AuthenticateAccount::class)->prefix('admin')->group(function (): void {
    Route::middleware(RequireAdministrator::class.':admins.manage')->group(function (): void {
        Route::get('/accounts/pending', [AdminController::class, 'pendingTransporters']);
        Route::post('/accounts/{userId}/approve', [AdminController::class, 'approveTransporter'])->middleware(EnsureSameOrigin::class);
    });
    Route::middleware(RequireAdministrator::class.':enquiries.manage')->group(function (): void {
        Route::get('/enquiries', [AdminController::class, 'enquiries']);
        Route::patch('/enquiries', [AdminController::class, 'updateEnquiry']);
    });
    Route::post('/administrators', [AdminController::class, 'createAdministrator'])->middleware([RequireAdministrator::class.':admins.manage', EnsureSameOrigin::class]);
});

Route::middleware([AuthenticateAccount::class, RequireAccountType::class.':transporter'])->prefix('transporter')->group(function (): void {
    Route::get('/quotations', [TransporterDocumentsController::class, 'quotations']);
    Route::post('/quotations', [TransporterDocumentsController::class, 'createQuotation'])->middleware(EnsureSameOrigin::class);
    Route::get('/invoices', [TransporterDocumentsController::class, 'invoices']);
    Route::post('/invoices', [TransporterDocumentsController::class, 'createInvoice'])->middleware(EnsureSameOrigin::class);
});

Route::middleware([AuthenticateAccount::class, RequireAccountType::class.':client,transporter', 'throttle:120,1'])->prefix('marketplace')->group(function (): void {
    Route::get('/products', [MarketplaceController::class, 'products']);
    Route::get('/products/{listing}/photo', [MarketplaceController::class, 'listingPhoto']);
    Route::get('/products/{listing}', [MarketplaceController::class, 'showProduct']);
    Route::post('/products/{listing}/enquiries', [MarketplaceController::class, 'createEnquiry'])->middleware(EnsureSameOrigin::class);

    Route::get('/listings', [MarketplaceController::class, 'myListings']);
    Route::post('/listings', [MarketplaceController::class, 'createListing'])->middleware(EnsureSameOrigin::class);
    Route::match(['put', 'patch'], '/listings/{listing}', [MarketplaceController::class, 'updateListing'])->middleware(EnsureSameOrigin::class);
    Route::delete('/listings/{listing}', [MarketplaceController::class, 'removeListing'])->middleware(EnsureSameOrigin::class);

    Route::get('/requests', [MarketplaceController::class, 'requests']);
    Route::post('/requests', [MarketplaceController::class, 'createRequest'])->middleware(EnsureSameOrigin::class);
    Route::patch('/requests/{sourcingRequest}', [MarketplaceController::class, 'updateRequest'])->middleware(EnsureSameOrigin::class);
    Route::post('/requests/{sourcingRequest}/offers', [MarketplaceController::class, 'createOffer'])->middleware(EnsureSameOrigin::class);
    Route::get('/offers', [MarketplaceController::class, 'offers']);
    Route::patch('/offers/{offer}', [MarketplaceController::class, 'decideOffer'])->middleware(EnsureSameOrigin::class);

    Route::get('/enquiries', [MarketplaceController::class, 'enquiries']);
    Route::post('/enquiries/{enquiry}/messages', [MarketplaceController::class, 'replyToEnquiry'])->middleware(EnsureSameOrigin::class);

    Route::get('/orders', [MarketplaceController::class, 'orders']);
    Route::post('/orders', [MarketplaceController::class, 'createOrder'])->middleware(EnsureSameOrigin::class);
    Route::patch('/orders/{order}', [MarketplaceController::class, 'updateOrder'])->middleware(EnsureSameOrigin::class);
});

Route::get('/admin/marketplace/oversight', [MarketplaceController::class, 'adminOverview'])
    ->middleware([AuthenticateAccount::class, RequireAdministrator::class.':marketplace.manage']);
