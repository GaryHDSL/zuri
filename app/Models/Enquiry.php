<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Enquiry extends Model
{
    protected $table = 'zuri_enquiries';
    protected $fillable = ['name','email','phone','subject','message','status'];
}
