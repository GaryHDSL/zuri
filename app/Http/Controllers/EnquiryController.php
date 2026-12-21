<?php

namespace App\Http\Controllers;

use App\Models\Enquiry;
use Illuminate\Http\Request;

class EnquiryController extends Controller
{
    public function store(Request $request)
    {
        $input = $request->all();
        $pick = function (array $aliases) use ($input) {
            foreach ($input as $key => $value) {
                $normalized = strtolower(trim((string) $key));
                foreach ($aliases as $alias) {
                    if ($normalized === strtolower(trim($alias)) && $value !== '') return $value;
                }
            }
            return null;
        };

        $name = $pick(['name','client name']) ?? 'Website visitor';
        $email = $pick(['email']);
        $phone = $pick(['phone','mobile','mobile number','contact number']);
        $subject = $pick(['service','subject','service looking','need','form_type']) ?? 'General enquiry';
        $details = $pick(['message','details','description','special message']);
        if (!$details) {
            $ignored = ['_token','name','client name','email','phone','mobile','mobile number','contact number','company','form_type','source_page'];
            $parts = [];
            foreach ($input as $key => $value) {
                if (in_array(strtolower(trim((string) $key)), $ignored, true) || !is_scalar($value) || trim((string) $value) === '') continue;
                $parts[] = trim((string) $key).': '.trim((string) $value);
            }
            $details = implode("\n", $parts);
        }
        $company = $pick(['company']);
        if ($company) $details = "Company: {$company}\n".$details;

        $data = validator([
            'name' => $name,
            'email' => $email,
            'phone' => $phone,
            'subject' => $subject,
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
