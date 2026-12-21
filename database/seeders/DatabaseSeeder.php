<?php

namespace Database\Seeders;

use App\Models\SitePage;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $pages = [
            'home'=>'Zuri Logistics Group',
            'about'=>'About Zuri Logistics Group',
            'service'=>'Our Services',
            'contact'=>'Contact Zuri Logistics Group',
            'fleet'=>'Fleet Logistics',
            'mining'=>'Mining Logistics',
            'repairs'=>'Truck Repairs and ECU Diagnostics',
            'sourcing'=>'Sourcing Services',
            'sadc-logistics'=>'SADC Cross-Border Logistics',
            'trans'=>'Transport Services',
            'under'=>'Underwriting and Logistics Support',
            'price'=>'Pricing',
            'quote'=>'Request a Quote',
            'mineral-prices'=>'Mineral Prices',
            'news'=>'Logistics News',
            'team'=>'Partners',
            'ceased'=>'Ceased and Unclaimed Goods',
            'complains'=>'Complaints',
            'account'=>'Customer Account',
            'dashboard'=>'Customer Dashboard',
        ];

        foreach ($pages as $slug => $title) {
            $file = resource_path("views/site/{$slug}.blade.php");
            if (!is_file($file)) continue;
            $html = file_get_contents($file);
            $html = preg_replace('/^@verbatim\s*/', '', $html);
            $html = preg_replace('/\s*@endverbatim\s*$/', '', $html);
            SitePage::firstOrCreate(
                ['slug' => $slug],
                [
                    'title' => $title,
                    'content' => ['html' => $html],
                    'meta_title' => $title,
                    'meta_description' => 'Zuri Logistics Group — container logistics, mining logistics and logistics control tower services.',
                    'is_published' => true,
                ]
            );
        }
    }
}
