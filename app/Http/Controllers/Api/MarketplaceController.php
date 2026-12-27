<?php

namespace App\Http\Controllers\Api;

use App\Models\MarketplaceEnquiry;
use App\Models\MarketplaceListing;
use App\Models\MarketplaceMessage;
use App\Models\MarketplaceOffer;
use App\Models\MarketplaceOrder;
use App\Models\SourcingRequest;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class MarketplaceController
{
    public const CATEGORIES = [
        'trucks_trailers', 'truck_parts_tyres', 'mining_equipment_supplies', 'agricultural_machinery_products',
        'construction_materials', 'industrial_equipment', 'fuel_logistics_supplies', 'general_wholesale',
    ];

    private function actor(Request $request)
    {
        return $request->attributes->get('auth_user');
    }

    public function products(Request $request)
    {
        $data = $request->validate([
            'category' => ['nullable', Rule::in(self::CATEGORIES)],
            'q' => ['nullable', 'string', 'max:120'],
        ]);
        $query = MarketplaceListing::query()->with('seller:id,name,account_type')->where('status', 'active')
            ->whereHas('seller', fn ($seller) => $seller->where('status', 'active'));
        if (! empty($data['category'])) $query->where('category', $data['category']);
        if (! empty($data['q'])) {
            $term = '%'.trim($data['q']).'%';
            $query->where(fn ($q) => $q->whereRaw('LOWER(title) LIKE LOWER(?)', [$term])->orWhereRaw('LOWER(description) LIKE LOWER(?)', [$term])->orWhereRaw('LOWER(location) LIKE LOWER(?)', [$term]));
        }
        $items = $query->latest()->paginate(30)->through(fn (MarketplaceListing $item) => $this->listingPayload($item));

        return response()->json(['ok' => true, 'products' => $items]);
    }

    public function showProduct(Request $request, MarketplaceListing $listing)
    {
        if (($listing->status !== 'active' || $listing->seller()->value('status') !== 'active') && $listing->seller_id !== $this->actor($request)->getKey()) {
            return response()->json(['ok' => false, 'error' => 'Product not found.'], 404);
        }

        return response()->json(['ok' => true, 'product' => $this->listingPayload($listing->load('seller:id,name,account_type'))]);
    }

    public function myListings(Request $request)
    {
        $items = MarketplaceListing::query()->where('seller_id', $this->actor($request)->getKey())->latest()->paginate(50);

        return response()->json(['ok' => true, 'listings' => $items->through(fn (MarketplaceListing $item) => $this->listingPayload($item))]);
    }

    public function createListing(Request $request)
    {
        $data = $request->validate($this->listingRules());
        $data['seller_id'] = $this->actor($request)->getKey();
        $data['title'] = trim($data['title']);
        $data['description'] = trim($data['description']);
        $data['location'] = trim($data['location']);
        $data['photo_path'] = isset($data['photo']) ? $data['photo']->store('marketplace/listings', 'local') : null;
        unset($data['photo']);
        $listing = MarketplaceListing::create($data);

        return response()->json(['ok' => true, 'listing' => $this->listingPayload($listing)], 201);
    }

    public function updateListing(Request $request, MarketplaceListing $listing)
    {
        if ($listing->seller_id !== $this->actor($request)->getKey()) {
            return response()->json(['ok' => false, 'error' => 'You can only manage your own listings.'], 403);
        }
        $data = $request->validate($this->listingRules(true));
        if (isset($data['photo'])) {
            $oldPhoto = $listing->photo_path;
            $data['photo_path'] = $data['photo']->store('marketplace/listings', 'local');
            unset($data['photo']);
            if ($oldPhoto) Storage::disk('local')->delete($oldPhoto);
        }
        foreach (['title', 'description', 'location'] as $field) {
            if (isset($data[$field])) $data[$field] = trim($data[$field]);
        }
        $listing->update($data);

        return response()->json(['ok' => true, 'listing' => $this->listingPayload($listing->fresh())]);
    }

    public function removeListing(Request $request, MarketplaceListing $listing)
    {
        if ($listing->seller_id !== $this->actor($request)->getKey()) {
            return response()->json(['ok' => false, 'error' => 'You can only manage your own listings.'], 403);
        }
        $listing->update(['status' => 'removed']);

        return response()->json(['ok' => true]);
    }

    public function listingPhoto(Request $request, MarketplaceListing $listing)
    {
        if (! $listing->photo_path || (($listing->status !== 'active' || $listing->seller()->value('status') !== 'active') && $listing->seller_id !== $this->actor($request)->getKey())) {
            return response()->json(['ok' => false, 'error' => 'Product photo not found.'], 404);
        }
        $disk = Storage::disk('local');
        if (! $disk->exists($listing->photo_path)) return response()->json(['ok' => false, 'error' => 'Product photo not found.'], 404);

        return response()->file($disk->path($listing->photo_path), ['Cache-Control' => 'private, max-age=300']);
    }

    /**
     * Public, privacy-safe view of open client demand in SADC destinations.
     * Only approved active accounts' open requests are listed; contact details
     * and customer identities are deliberately excluded.
     */
    public function publicDemand(Request $request)
    {
        $countries = [
            'Angola' => ['angola', 'luanda'],
            'Botswana' => ['botswana', 'gaborone', 'francistown'],
            'Comoros' => ['comoros', 'moroni'],
            'Democratic Republic of the Congo' => ['democratic republic of the congo', 'drc', 'dr congo', 'congo-kinshasa', 'kinshasa', 'lubumbashi', 'kolwezi', 'goma'],
            'Eswatini' => ['eswatini', 'swaziland', 'mbabane', 'manzini'],
            'Lesotho' => ['lesotho', 'maseru'],
            'Madagascar' => ['madagascar', 'antananarivo', 'toamasina'],
            'Malawi' => ['malawi', 'lilongwe', 'blantyre'],
            'Mauritius' => ['mauritius', 'port louis'],
            'Mozambique' => ['mozambique', 'maputo', 'beira', 'nacala'],
            'Namibia' => ['namibia', 'windhoek', 'walvis bay'],
            'Seychelles' => ['seychelles', 'victoria'],
            'South Africa' => ['south africa', 'rsa', 'johannesburg', 'durban', 'cape town', 'pretoria', 'gqeberha', 'richards bay', 'east london', 'polokwane', 'bloemfontein'],
            'Tanzania' => ['tanzania', 'united republic of tanzania', 'dar es salaam', 'dodoma'],
            'Zambia' => ['zambia', 'lusaka', 'kitwe', 'ndola', 'solwezi'],
            'Zimbabwe' => ['zimbabwe', 'harare', 'bulawayo', 'mutare'],
        ];
        $selectedCountry = trim((string) $request->query('country', ''));
        $selectedCategory = trim((string) $request->query('category', ''));
        if ($selectedCountry !== '' && ! array_key_exists($selectedCountry, $countries)) {
            return response()->json(['ok' => false, 'error' => 'Choose a valid SADC country.'], 422);
        }
        if ($selectedCategory !== '' && ! in_array($selectedCategory, self::CATEGORIES, true)) {
            return response()->json(['ok' => false, 'error' => 'Choose a valid sourcing category.'], 422);
        }

        $requests = SourcingRequest::query()
            ->where('status', 'open')
            ->whereHas('owner', fn ($owner) => $owner->where('status', 'active'))
            ->when($selectedCategory !== '', fn ($query) => $query->where('category', $selectedCategory))
            ->latest()
            ->limit(150)
            ->get(['id', 'title', 'category', 'description', 'quantity', 'unit', 'delivery_location', 'currency', 'created_at']);

        $demands = $requests->map(function (SourcingRequest $item) use ($countries, $selectedCountry) {
            $location = Str::lower((string) $item->delivery_location);
            $matchedCountry = null;
            foreach ($countries as $country => $terms) {
                foreach ($terms as $term) {
                    if (Str::contains($location, $term)) {
                        $matchedCountry = $country;
                        break 2;
                    }
                }
            }
            if (! $matchedCountry || ($selectedCountry !== '' && $matchedCountry !== $selectedCountry)) {
                return null;
            }
            $description = strip_tags((string) $item->description);
            $description = preg_replace('/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i', '[contact details hidden]', $description);
            $description = preg_replace('/(?:\\+?\\d[\\d .()\\-]{7,}\\d)/', '[contact details hidden]', $description);

            return [
                'id' => $item->id,
                'title' => $item->title,
                'category' => $item->category,
                'description' => Str::limit(trim($description), 260),
                'quantity' => (float) $item->quantity,
                'unit' => $item->unit,
                'destination_country' => $matchedCountry,
                'delivery_location' => $item->delivery_location,
                'currency' => $item->currency,
                'posted_at' => $item->created_at?->toISOString(),
            ];
        })->filter()->values();

        return response()->json([
            'ok' => true,
            'count' => $demands->count(),
            'countries' => array_keys($countries),
            'demands' => $demands,
            'updated_at' => now()->toISOString(),
        ])->header('Cache-Control', 'public, max-age=45, stale-while-revalidate=90');
    }

    public function requests(Request $request)
    {
        $own = $request->boolean('mine');
        $query = SourcingRequest::query()->with('owner:id,name,account_type');
        $query->where($own ? 'owner_id' : 'status', $own ? $this->actor($request)->getKey() : 'open');
        if (! $own) $query->whereHas('owner', fn ($owner) => $owner->where('status', 'active'));

        return response()->json(['ok' => true, 'requests' => $query->latest()->paginate(30)]);
    }

    public function createRequest(Request $request)
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:180'], 'category' => ['required', Rule::in(self::CATEGORIES)],
            'description' => ['required', 'string', 'min:5', 'max:5000'], 'quantity' => ['required', 'numeric', 'gt:0', 'max:1000000000'],
            'unit' => ['required', 'string', 'max:40'], 'specifications' => ['nullable', 'string', 'max:5000'],
            'delivery_location' => ['required', 'string', 'min:2', 'max:180'], 'target_price' => ['nullable', 'numeric', 'min:0', 'max:100000000000'],
            'currency' => ['nullable', Rule::in(['ZAR', 'USD', 'EUR', 'GBP'])],
        ]);
        $data['owner_id'] = $this->actor($request)->getKey();
        $data['currency'] ??= 'ZAR';
        $requestRecord = SourcingRequest::create($data);

        return response()->json(['ok' => true, 'request' => $requestRecord], 201);
    }

    public function updateRequest(Request $request, SourcingRequest $sourcingRequest)
    {
        if ($sourcingRequest->owner_id !== $this->actor($request)->getKey()) {
            return response()->json(['ok' => false, 'error' => 'You can only manage your own sourcing requests.'], 403);
        }
        $data = $request->validate(['status' => ['required', Rule::in(['open', 'closed'])]]);
        $updated = DB::transaction(function () use ($sourcingRequest, $data): ?SourcingRequest {
            $locked = SourcingRequest::query()->lockForUpdate()->findOrFail($sourcingRequest->id);
            if ($locked->status === 'fulfilled' && $data['status'] === 'open') return null;
            $locked->update($data);

            return $locked->fresh();
        });
        if (! $updated) {
            return response()->json(['ok' => false, 'error' => 'A fulfilled request cannot be reopened.'], 409);
        }

        return response()->json(['ok' => true, 'request' => $updated]);
    }

    public function createOffer(Request $request, SourcingRequest $sourcingRequest)
    {
        if ($sourcingRequest->owner_id === $this->actor($request)->getKey()) {
            return response()->json(['ok' => false, 'error' => 'You cannot supply your own request.'], 403);
        }
        $data = $request->validate([
            'quantity' => ['required', 'numeric', 'gt:0', 'max:1000000000'], 'unit_price' => ['required', 'numeric', 'min:0', 'max:100000000000'],
            'currency' => ['nullable', Rule::in(['ZAR', 'USD', 'EUR', 'GBP'])], 'delivery_days' => ['nullable', 'integer', 'min:0', 'max:3650'],
            'message' => ['nullable', 'string', 'max:3000'],
        ]);
        if (isset($data['quantity']) && round((float) $data['quantity'] * (float) $data['unit_price'], 2) > 999999999999.99) {
            return response()->json(['ok' => false, 'error' => 'The total offer value is above the supported amount.'], 422);
        }
        $supplier = $this->actor($request);
        $offer = DB::transaction(function () use ($data, $sourcingRequest, $supplier): ?MarketplaceOffer {
            $locked = SourcingRequest::query()->lockForUpdate()->findOrFail($sourcingRequest->id);
            if ($locked->owner_id === $supplier->getKey() || $locked->status !== 'open'
                || ! User::query()->whereKey($locked->owner_id)->where('status', 'active')->exists()) return null;
            $data['request_id'] = $locked->id;
            $data['supplier_id'] = $supplier->getKey();
            $data['currency'] ??= $locked->currency;

            return MarketplaceOffer::create($data);
        });
        if (! $offer) return response()->json(['ok' => false, 'error' => 'This sourcing request is closed or cannot be supplied by its owner.'], 409);

        return response()->json(['ok' => true, 'offer' => $offer], 201);
    }

    public function offers(Request $request)
    {
        $id = $this->actor($request)->getKey();
        $items = MarketplaceOffer::query()->with([
            'supplier:id,name,account_type',
            'sourcingRequest:id,owner_id,title,category,quantity,unit,delivery_location,status',
            'sourcingRequest.owner:id,name,account_type',
        ])->where(fn ($query) => $query->where('supplier_id', $id)->orWhereHas('sourcingRequest', fn ($requestQuery) => $requestQuery->where('owner_id', $id)))
            ->latest()->paginate(50);

        return response()->json(['ok' => true, 'offers' => $items]);
    }

    public function decideOffer(Request $request, MarketplaceOffer $offer)
    {
        $decision = $request->validate(['status' => ['required', Rule::in(['accepted', 'rejected'])]])['status'];
        $actor = $this->actor($request);
        if ($offer->sourcingRequest()->value('owner_id') !== $actor->getKey()) {
            return response()->json(['ok' => false, 'error' => 'Only the request owner can decide an offer.'], 403);
        }
        if ($offer->status !== 'pending') return response()->json(['ok' => false, 'error' => 'This offer has already been decided.'], 409);

        $order = DB::transaction(function () use ($offer, $decision): ?MarketplaceOrder {
            $lockedOffer = MarketplaceOffer::query()->lockForUpdate()->findOrFail($offer->id);
            $requestRecord = SourcingRequest::query()->lockForUpdate()->findOrFail($lockedOffer->request_id);
            if ($lockedOffer->status !== 'pending' || $requestRecord->status !== 'open') return null;
            if ($decision === 'accepted' && ! User::query()->whereKey($lockedOffer->supplier_id)->where('status', 'active')->exists()) return null;
            $total = round((float) $lockedOffer->quantity * (float) $lockedOffer->unit_price, 2);
            if ($decision === 'accepted' && $total > 999999999999.99) return null;
            $lockedOffer->update(['status' => $decision]);
            if ($decision === 'rejected') return null;

            $requestRecord->update(['status' => 'fulfilled']);
            MarketplaceOffer::query()->where('request_id', $requestRecord->id)->where('id', '!=', $lockedOffer->id)->where('status', 'pending')->update(['status' => 'rejected']);

            return MarketplaceOrder::create([
                'request_id' => $requestRecord->id, 'offer_id' => $lockedOffer->id,
                'buyer_id' => $requestRecord->owner_id, 'seller_id' => $lockedOffer->supplier_id,
                'quantity' => $lockedOffer->quantity, 'unit_price' => $lockedOffer->unit_price,
                'total' => $total, 'currency' => $lockedOffer->currency, 'status' => 'accepted',
                'notes' => $lockedOffer->message,
            ]);
        });
        if ($decision === 'accepted' && ! $order) return response()->json(['ok' => false, 'error' => 'The request or offer is no longer open.'], 409);

        return response()->json(['ok' => true, 'status' => $decision, 'order' => $order]);
    }

    public function createEnquiry(Request $request, MarketplaceListing $listing)
    {
        $buyer = $this->actor($request);
        if ($listing->status !== 'active' || $listing->seller()->value('status') !== 'active') return response()->json(['ok' => false, 'error' => 'This listing is not available.'], 404);
        if ($listing->seller_id === $buyer->getKey()) return response()->json(['ok' => false, 'error' => 'You cannot enquire about your own listing.'], 403);
        $data = $request->validate([
            'quantity' => ['nullable', 'numeric', 'gt:0', 'max:1000000000'], 'message' => ['required', 'string', 'min:2', 'max:3000'],
            'offer_price' => ['nullable', 'numeric', 'min:0', 'max:100000000000'], 'currency' => ['nullable', Rule::in(['ZAR', 'USD', 'EUR', 'GBP'])],
        ]);
        $enquiry = DB::transaction(function () use ($data, $listing, $buyer): MarketplaceEnquiry {
            $enquiry = MarketplaceEnquiry::create([
                'listing_id' => $listing->id, 'buyer_id' => $buyer->getKey(), 'seller_id' => $listing->seller_id,
                'quantity' => $data['quantity'] ?? null, 'message' => trim($data['message']),
                'offer_price' => $data['offer_price'] ?? null, 'currency' => $data['currency'] ?? $listing->currency,
            ]);
            MarketplaceMessage::create([
                'enquiry_id' => $enquiry->id, 'sender_id' => $buyer->getKey(), 'body' => trim($data['message']),
                'offer_price' => $data['offer_price'] ?? null, 'currency' => $data['currency'] ?? $listing->currency,
            ]);

            return $enquiry;
        });

        return response()->json(['ok' => true, 'enquiry' => $enquiry], 201);
    }

    public function enquiries(Request $request)
    {
        $id = $this->actor($request)->getKey();
        $items = MarketplaceEnquiry::query()->with([
            'listing:id,title,category', 'buyer:id,name,account_type', 'seller:id,name,account_type',
            'messages.sender:id,name,account_type',
        ])->where(fn ($query) => $query->where('buyer_id', $id)->orWhere('seller_id', $id))->latest()->paginate(50);

        return response()->json(['ok' => true, 'enquiries' => $items]);
    }

    public function replyToEnquiry(Request $request, MarketplaceEnquiry $enquiry)
    {
        $actor = $this->actor($request);
        if (! in_array($actor->getKey(), [$enquiry->buyer_id, $enquiry->seller_id], true)) {
            return response()->json(['ok' => false, 'error' => 'This enquiry is private to its participants.'], 403);
        }
        if (in_array($enquiry->status, ['accepted', 'rejected', 'closed'], true)) {
            return response()->json(['ok' => false, 'error' => 'This enquiry is closed.'], 409);
        }
        $data = $request->validate([
            'message' => ['required', 'string', 'min:1', 'max:3000'], 'offer_price' => ['nullable', 'numeric', 'min:0', 'max:100000000000'],
            'currency' => ['nullable', Rule::in(['ZAR', 'USD', 'EUR', 'GBP'])],
        ]);
        $message = DB::transaction(function () use ($data, $actor, $enquiry): MarketplaceMessage {
            $enquiry->update(['status' => 'negotiating']);

            return MarketplaceMessage::create([
                'enquiry_id' => $enquiry->id, 'sender_id' => $actor->getKey(), 'body' => trim($data['message']),
                'offer_price' => $data['offer_price'] ?? null, 'currency' => $data['currency'] ?? 'ZAR',
            ]);
        });

        return response()->json(['ok' => true, 'message' => $message->load('sender:id,name,account_type')], 201);
    }

    public function createOrder(Request $request)
    {
        $data = $request->validate([
            'listing_id' => ['required', 'string', 'max:36', Rule::exists('marketplace_listings', 'id')],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:1000000000'], 'notes' => ['nullable', 'string', 'max:3000'],
        ]);
        $buyer = $this->actor($request);
        $order = DB::transaction(function () use ($data, $buyer): ?MarketplaceOrder {
            $listing = MarketplaceListing::query()->lockForUpdate()->find($data['listing_id']);
            if (! $listing || $listing->status !== 'active' || $listing->unit_price === null || $listing->seller_id === $buyer->getKey()
                || ! User::query()->whereKey($listing->seller_id)->where('status', 'active')->exists()) return null;
            if ($listing->quantity !== null && (float) $data['quantity'] > (float) $listing->quantity) return null;
            $total = round((float) $data['quantity'] * (float) $listing->unit_price, 2);
            if ($total > 999999999999.99) return null;

            return MarketplaceOrder::create([
                'listing_id' => $listing->id, 'buyer_id' => $buyer->getKey(), 'seller_id' => $listing->seller_id,
                'quantity' => $data['quantity'], 'unit_price' => $listing->unit_price,
                'total' => $total,
                'currency' => $listing->currency, 'status' => 'pending', 'notes' => $data['notes'] ?? null,
            ]);
        });
        if (! $order) return response()->json(['ok' => false, 'error' => 'This product is unavailable, unpriced, your own listing, or has insufficient quantity.'], 409);

        return response()->json(['ok' => true, 'order' => $order], 201);
    }

    public function orders(Request $request)
    {
        $id = $this->actor($request)->getKey();
        $items = MarketplaceOrder::query()->with([
            'listing:id,title,category', 'sourcingRequest:id,title,category',
            'buyer:id,name,account_type', 'seller:id,name,account_type',
        ])->where(fn ($query) => $query->where('buyer_id', $id)->orWhere('seller_id', $id))->latest()->paginate(50);

        return response()->json(['ok' => true, 'orders' => $items]);
    }

    public function updateOrder(Request $request, MarketplaceOrder $order)
    {
        $status = $request->validate(['status' => ['required', Rule::in(['accepted', 'rejected', 'processing', 'shipped', 'completed', 'cancelled'])]])['status'];
        $actor = $this->actor($request);
        if ($order->buyer_id !== $actor->getKey() && $order->seller_id !== $actor->getKey()) {
            return response()->json(['ok' => false, 'error' => 'This order is private to its participants.'], 403);
        }
        $order = DB::transaction(function () use ($order, $actor, $status): ?MarketplaceOrder {
            $locked = MarketplaceOrder::query()->lockForUpdate()->findOrFail($order->id);
            $isBuyer = $locked->buyer_id === $actor->getKey();
            $isSeller = $locked->seller_id === $actor->getKey();
            $allowed = ($locked->status === 'pending' && (($isSeller && in_array($status, ['accepted', 'rejected'], true)) || ($isBuyer && $status === 'cancelled')))
                || ($locked->status === 'accepted' && $isSeller && $status === 'processing')
                || ($locked->status === 'processing' && $isSeller && $status === 'shipped')
                || ($locked->status === 'shipped' && $isBuyer && $status === 'completed');
            if (! $allowed) return null;

            if ($status === 'accepted' && $locked->listing_id) {
                $listing = MarketplaceListing::query()->lockForUpdate()->find($locked->listing_id);
                if (! $listing || $listing->status !== 'active') return null;
                if ($listing->quantity !== null) {
                    if ((float) $listing->quantity < (float) $locked->quantity) return null;
                    $remaining = (float) $listing->quantity - (float) $locked->quantity;
                    $listing->update(['quantity' => $remaining, 'status' => $remaining <= 0 ? 'sold' : $listing->status]);
                }
            }
            $locked->update(['status' => $status]);

            return $locked->fresh();
        });
        if (! $order) return response()->json(['ok' => false, 'error' => 'That order update is not allowed or stock is no longer available.'], 409);

        return response()->json(['ok' => true, 'order' => $order]);
    }

    public function adminOverview()
    {
        return response()->json(['ok' => true, 'marketplace' => [
            'active_listings' => MarketplaceListing::query()->where('status', 'active')->count(),
            'open_requests' => SourcingRequest::query()->where('status', 'open')->count(),
            'open_enquiries' => MarketplaceEnquiry::query()->whereIn('status', ['open', 'negotiating'])->count(),
            'active_orders' => MarketplaceOrder::query()->whereIn('status', ['pending', 'accepted', 'processing', 'shipped'])->count(),
        ]]);
    }

    private function listingRules(bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$required, 'string', 'min:3', 'max:180'], 'category' => [$required, Rule::in(self::CATEGORIES)],
            'description' => [$required, 'string', 'min:5', 'max:5000'], 'unit_price' => ['nullable', 'numeric', 'min:0', 'max:100000000000'],
            'currency' => [$partial ? 'sometimes' : 'nullable', Rule::in(['ZAR', 'USD', 'EUR', 'GBP'])],
            'quantity' => ['nullable', 'numeric', 'min:0', 'max:1000000000'], 'unit' => ['nullable', 'string', 'max:40'],
            'location' => [$required, 'string', 'min:2', 'max:180'],
            'status' => [$partial ? 'sometimes' : 'nullable', Rule::in(['active', 'paused', 'sold'])],
            'photo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
        ];
    }

    private function listingPayload(MarketplaceListing $listing): array
    {
        $data = $listing->toArray();
        unset($data['photo_path']);
        $data['photo_url'] = $listing->photo_path ? url('/api/marketplace/products/'.$listing->id.'/photo') : null;
        if ($listing->relationLoaded('seller')) {
            $data['seller'] = $listing->seller ? $listing->seller->only(['id', 'name', 'account_type']) : null;
        }

        return $data;
    }
}
