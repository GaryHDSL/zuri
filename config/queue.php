<?php
return [
 'default'=>env('QUEUE_CONNECTION','sync'),
 'connections'=>[
  'sync'=>['driver'=>'sync'],
  'database'=>['driver'=>'database','connection'=>env('DB_QUEUE_CONNECTION'),'table'=>env('DB_QUEUE_TABLE','zuri_jobs'),'queue'=>env('DB_QUEUE','default'),'retry_after'=>90,'after_commit'=>false],
 ],
 'failed'=>['driver'=>env('QUEUE_FAILED_DRIVER','database-uuids'),'database'=>env('DB_CONNECTION','pgsql'),'table'=>'zuri_failed_jobs'],
];