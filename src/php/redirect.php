<?php
// Runs before a PHP app under test. Tells the official stripe-php library to send its calls to the simulated
// company. It works for apps that install the library with Composer; any other way of calling Stripe is not redirected.
(static function () {
    $target = getenv('WHOLECO_STRIPE_URL');
    if (!$target) {
        return;
    }
    foreach ([getcwd(), dirname($_SERVER['SCRIPT_FILENAME'] ?? '.')] as $dir) {
        for ($up = 0; $dir && $up < 4; $up++, $dir = dirname($dir)) {
            if (!is_file("$dir/vendor/autoload.php")) {
                continue;
            }
            require_once "$dir/vendor/autoload.php";
            if (!class_exists('Stripe\ApiRequestor')) {
                return;
            }
            \Stripe\ApiRequestor::setHttpClient(new class($target) implements \Stripe\HttpClient\ClientInterface {
                private $target;

                public function __construct($target)
                {
                    $this->target = rtrim($target, '/');
                }

                // The extra arguments differ between library versions, so they are passed on as they came.
                public function request($method, $absUrl, $headers, $params, $hasFile, $apiMode = 'v1', $maxNetworkRetries = null)
                {
                    $args = func_get_args();
                    $args[1] = preg_replace('~^https://[a-z.]*stripe\.com~i', $this->target, $absUrl);

                    return \Stripe\HttpClient\CurlClient::instance()->request(...$args);
                }
            });

            return;
        }
    }
})();
