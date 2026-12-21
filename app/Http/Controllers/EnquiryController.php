<?php

namespace App\Http\Controllers;

use App\Models\Enquiry;
use Illuminate\Http\Request;

class EnquiryController extends Controller
{
    public function store(Request $request)
    {
        $input = $request->all();
        $details = $input['message'] ?? $input['details'] ?? $input['description'] ?? $input[' Special Message'] ?? '';
        $service = $input['service'] ?? $input['subject'] ?? $input['Service Looking'] ?? $input['form_type'] ?? 'General enquiry';
        $company = $input['company'] ?? $input['Company'] ?? null;
        if ($company) $details = "Company: {$company}\n\n".$details;

        $data = validator([
            'name' => $input['name'] ?? $input['Client Name'] ?? $input['Name'] ?? null,
            'email' => $input['email'] ?? $input['Email'] ?? null,
            'phone' => $input['phone'] ?? $input['Mobile Number'] ?? null,
            'subject' => $service,
            'message' => $details,
        ], [
            'name'=>['required','string','max:120'],
            'email'=>['required','email','max:190'],
            'phone'=>['nullable','string','max:40'],
            'subject'=>['required','string','max:160'],
            'message'=>['required','string','min:3','max:10000'],
        ])->validate();

        $enquiry = Enquiry::create($data + ['status' => 'new']);
        if ($request->expectsJson()) {
            return response()->json(['ok'=>true,'message'=>'Your enquiry has been received.','reference'=>$enquiry->id], 201);
        }
        return back()->with('success','Thank you. Your enquiry has been received.');
    }
}
