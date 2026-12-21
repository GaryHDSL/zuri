<?php

namespace App\Http\Controllers;

use App\Models\Enquiry;
use Illuminate\Http\Request;

class EnquiryController extends Controller
{
    public function store(Request $request)
    {
        $data = $request->validate([
            'name'=>['required','string','max:120'],
            'email'=>['required','email','max:190'],
            'phone'=>['nullable','string','max:40'],
            'subject'=>['required','string','max:160'],
            'message'=>['required','string','min:10','max:10000'],
        ]);
        Enquiry::create($data);
        return back()->with('success','Thank you. Your enquiry has been received.');
    }
}
