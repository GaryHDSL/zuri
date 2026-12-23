FROM php:8.3-cli-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libpq-dev unzip git \
    && docker-php-ext-install pdo_pgsql \
    && php -m | grep -q '^pdo_pgsql$' \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /var/www/html
COPY composer.json ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-progress --optimize-autoloader --no-scripts
COPY . .
RUN mkdir -p bootstrap/cache storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs \
    && composer dump-autoload --no-dev --optimize \
    && chown -R www-data:www-data bootstrap/cache storage \
    && chmod -R u+rwX,g+rwX bootstrap/cache storage
ENV APP_ENV=production
EXPOSE 8080
USER www-data
CMD ["sh","-c","php artisan migrate --force && exec php artisan serve --host=0.0.0.0 --port=${PORT:-8080}"]
