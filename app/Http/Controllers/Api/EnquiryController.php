<?php

namespace App\Http\Controllers\Api;

use App\Models\Enquiry;
use App\Services\AccountSessions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class EnquiryController
{
    public function store(Request $request, AccountSessions $sessions)
    {
        $data = $request->validate([
            'website' => ['nullable', 'string', 'max:200'],
            'form_type' => ['required', 'string', 'in:contact,sourcing'],
            'name' => ['required', 'string', 'min:2', 'max:160'],
            'email' => ['required', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:60'],
            'company' => ['nullable', 'string', 'max:180'],
            'service' => ['nullable', 'string', 'max:180'],
            'details' => ['nullable', 'string', 'max:5000'],
            'message' => ['nullable', 'string', 'max:5000'],
            'source_page' => ['nullable', 'string', 'max:180'],
            'payload' => ['nullable', 'array'],
        ]);

        if (trim((string) ($data['website'] ?? '')) !== '') {
            return response()->json(['ok' => true, 'message' => 'Enquiry received.'], 201);
        }

        $user = $sessions->userFromRequest($request);
        $enquiry = DB::transaction(function () use ($data, $request, $user): Enquiry {
            return Enquiry::create([
                'id' => (string) Str::uuid(),
                'user_id' => $user?->getKey(),
                'form_type' => $data['form_type'],
                'name' => trim($data['name']),
                'email' => mb_strtolower(trim($data['email'])),
                'phone' => $data['phone'] ?? null,
                'company' => $data['company'] ?? null,
                'service' => $data['service'] ?? null,
                'details' => $data['details'] ?? $data['message'] ?? null,
                'payload_json' => $data['payload'] ?? [],
                'source_page' => $data['source_page'] ?? $request->path(),
                'status' => 'new',
            ]);
        });

        return response()->json(['ok' => true, 'message' => 'Your enquiry has been saved securely.', 'id' => $enquiry->id], 201);
    }
}
