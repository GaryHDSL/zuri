@php
$html = $page->content['html'] ?? '';
$title = e($page->meta_title ?: $page->title);
$description = e($page->meta_description ?: 'Container logistics, mining logistics and logistics control tower services.');
$html = preg_replace_callback('/<title>.*?<\\/title>/is', fn () => '<title>'.$title.'</title>', $html, 1);
$html = preg_replace_callback('/<meta\\s+name=["\\']description["\\']\\s+content=["\\'][^"\\']*["\\']\\s*\\/?>/i', fn () => '<meta name="description" content="'.$description.'">', $html, 1);
@endphp
{!! $html !!}
