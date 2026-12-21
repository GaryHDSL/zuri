<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SitePage extends Model
{
    protected $table = 'zuri_site_pages';
    protected $fillable = ['slug','title','content','meta_title','meta_description','is_published'];
    protected $casts = ['content'=>'array','is_published'=>'boolean'];
}
