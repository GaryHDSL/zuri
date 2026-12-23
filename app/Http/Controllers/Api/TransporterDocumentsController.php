<?php

namespace App\Http\Controllers\Api;

use App\Models\Invoice;
use App\Models\Quotation;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class TransporterDocumentsController
{
    public function quotations(Request $request)
    {
        $transporter = $request->attributes->get('auth_user');

        return response()->json(['ok' => true, 'quotations' => Quotation::query()
            ->with('items')->where('transporter_id', $transporter->getKey())->latest()->limit(200)->get()]);
    }

    public function createQuotation(Request $request)
    {
        $data = $request->validate($this->documentRules());
        $transporter = $request->attributes->get('auth_user');
        $client = $this->clientFor($data['client_user_id'] ?? null);
        if (isset($data['client_user_id']) && ! $client) {
            return response()->json(['ok' => false, 'error' => 'Choose an active client account.'], 422);
        }

        $quotation = DB::transaction(function () use ($data, $transporter, $client): Quotation {
            [$subtotal, $items] = $this->calculateItems($data['items']);
            $tax = round((float) ($data['tax'] ?? 0), 2);
            $quotation = Quotation::create([
                'quotation_number' => $this->documentNumber('QTE'),
                'transporter_id' => $transporter->getKey(),
                'client_user_id' => $client?->getKey(),
                'client_name' => trim($data['client_name']),
                'client_email' => isset($data['client_email']) ? mb_strtolower(trim($data['client_email'])) : $client?->email,
                'currency' => $data['currency'] ?? 'ZAR',
                'subtotal' => $subtotal,
                'tax' => $tax,
                'total' => round($subtotal + $tax, 2),
                'status' => 'draft',
                'valid_until' => $data['valid_until'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $quotation->items()->createMany($items);

            return $quotation->load('items');
        });

        return response()->json(['ok' => true, 'quotation' => $quotation], 201);
    }

    public function invoices(Request $request)
    {
        $transporter = $request->attributes->get('auth_user');

        return response()->json(['ok' => true, 'invoices' => Invoice::query()
            ->with('items')->where('transporter_id', $transporter->getKey())->latest()->limit(200)->get()]);
    }

    public function createInvoice(Request $request)
    {
        $data = $request->validate($this->documentRules() + [
            'quotation_id' => ['nullable', 'string', 'max:36'],
            'due_date' => ['nullable', 'date', 'after_or_equal:today'],
        ]);
        $transporter = $request->attributes->get('auth_user');
        $client = $this->clientFor($data['client_user_id'] ?? null);
        if (isset($data['client_user_id']) && ! $client) {
            return response()->json(['ok' => false, 'error' => 'Choose an active client account.'], 422);
        }

        $quotation = null;
        if (! empty($data['quotation_id'])) {
            $quotation = Quotation::query()->whereKey($data['quotation_id'])
                ->where('transporter_id', $transporter->getKey())->first();
            if (! $quotation) {
                return response()->json(['ok' => false, 'error' => 'The quotation was not found for this transporter.'], 422);
            }
        }

        $invoice = DB::transaction(function () use ($data, $transporter, $client, $quotation): Invoice {
            [$subtotal, $items] = $this->calculateItems($data['items']);
            $tax = round((float) ($data['tax'] ?? 0), 2);
            $invoice = Invoice::create([
                'invoice_number' => $this->documentNumber('INV'),
                'transporter_id' => $transporter->getKey(),
                'client_user_id' => $client?->getKey() ?? $quotation?->client_user_id,
                'quotation_id' => $quotation?->getKey(),
                'client_name' => trim($data['client_name']),
                'client_email' => isset($data['client_email']) ? mb_strtolower(trim($data['client_email'])) : $client?->email ?? $quotation?->client_email,
                'currency' => $data['currency'] ?? 'ZAR',
                'subtotal' => $subtotal,
                'tax' => $tax,
                'total' => round($subtotal + $tax, 2),
                'status' => 'draft',
                'due_date' => $data['due_date'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $invoice->items()->createMany($items);

            return $invoice->load('items');
        });

        return response()->json(['ok' => true, 'invoice' => $invoice], 201);
    }

    private function documentRules(): array
    {
        return [
            'client_user_id' => ['nullable', 'string', 'max:36'],
            'client_name' => ['required', 'string', 'min:2', 'max:160'],
            'client_email' => ['nullable', 'email', 'max:254'],
            'currency' => ['nullable', Rule::in(['ZAR', 'USD', 'EUR', 'GBP'])],
            'tax' => ['nullable', 'numeric', 'min:0', 'max:1000000000'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'valid_until' => ['nullable', 'date', 'after_or_equal:today'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.description' => ['required', 'string', 'min:1', 'max:500'],
            'items.*.quantity' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'items.*.unit_price' => ['required', 'numeric', 'min:0', 'max:100000000'],
        ];
    }

    private function clientFor(?string $id): ?User
    {
        return $id === null ? null : User::query()->whereKey($id)
            ->where('account_type', 'client')->where('status', 'active')->first();
    }

    private function calculateItems(array $items): array
    {
        $subtotal = 0.0;
        $normalized = [];
        foreach ($items as $item) {
            $quantity = round((float) $item['quantity'], 3);
            $unitPrice = round((float) $item['unit_price'], 2);
            $lineTotal = round($quantity * $unitPrice, 2);
            $subtotal += $lineTotal;
            $normalized[] = [
                'id' => (string) Str::uuid(),
                'description' => trim($item['description']),
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'line_total' => $lineTotal,
            ];
        }

        return [round($subtotal, 2), $normalized];
    }

    private function documentNumber(string $prefix): string
    {
        return $prefix.'-'.now()->format('Ymd').'-'.Str::upper(Str::random(8));
    }
}
