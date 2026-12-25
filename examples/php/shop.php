<?php
// A shop written with the official Stripe library for PHP and nothing specific to wholeco. FRAGILE=1 has a common mistake.
// Run with PHP's built-in server: php -S 127.0.0.1:8000 shop.php
require_once __DIR__ . '/vendor/autoload.php';

$stripe = new \Stripe\StripeClient(getenv('STRIPE_SECRET_KEY'));
$app = getenv('APP_URL');
$fragile = getenv('FRAGILE');
$store = getenv('SHOP_STORE');

// Each request is a new run of this script, so orders live in a file. The lock covers one read or write only.
function orders(callable $change = null)
{
    global $store;
    $file = fopen($store, 'c+');
    flock($file, LOCK_EX);
    $all = json_decode(stream_get_contents($file), true) ?: [];
    if ($change) {
        $all = $change($all);
        ftruncate($file, 0);
        rewind($file);
        fwrite($file, json_encode($all));
    }
    fclose($file);

    return $all;
}

function fulfil($id)
{
    global $stripe, $fragile;
    $session = $stripe->checkout->sessions->retrieve($id);
    $ref = $session->client_reference_id;
    if (!isset(orders()[$ref]) || $session->payment_status !== 'paid') {
        return;
    }
    $deliver = function (array $all) use ($ref, $session) {
        $all[$ref]['intent'] = $session->payment_intent;
        $all[$ref]['fulfilled']++;
        $all[$ref]['status'] = 'paid';

        return $all;
    };
    if ($fragile) {
        $already = orders()[$ref]['fulfilled'];
        $stripe->checkout->sessions->allLineItems($id); // time passes between the check and the delivery
        if (!$already) {
            orders($deliver);
        }

        return;
    }
    // Check and delivery happen under one lock.
    orders(fn (array $all) => $all[$ref]['fulfilled'] ? $all : $deliver($all));
}

function answer($code, $body = [])
{
    http_response_code($code);
    header('content-type: application/json');
    echo json_encode($body ?: new stdClass());
}

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
try {
    $raw = file_get_contents('php://input');
    if ($path === '/checkout') {
        $body = json_decode($raw, true);
        $ref = $body['ref'];
        orders(function (array $all) use ($ref, $body) {
            $all[$ref] ??= ['ref' => (string) $ref, 'total' => $body['total'], 'status' => 'pending', 'fulfilled' => 0];

            return $all;
        });
        $session = $stripe->checkout->sessions->create([
            'mode' => 'payment',
            'client_reference_id' => $ref,
            'success_url' => $app . '/success?session={CHECKOUT_SESSION_ID}',
            'line_items' => [['quantity' => 1, 'price_data' => ['currency' => 'sar', 'unit_amount' => $body['total'], 'product_data' => ['name' => "Order $ref"]]]],
        ]);
        answer(201, ['url' => $session->url]);
    } elseif ($path === '/webhooks') {
        try {
            $event = \Stripe\Webhook::constructEvent($raw, $_SERVER['HTTP_STRIPE_SIGNATURE'] ?? '', getenv('STRIPE_WEBHOOK_SECRET'));
        } catch (\Exception $error) {
            answer(400);

            return;
        }
        $object = $event->data->object;
        if (in_array($event->type, ['checkout.session.completed', 'checkout.session.async_payment_succeeded'])) {
            fulfil($object->id);
        }
        if ($event->type === 'charge.refunded' && $object->refunded) {
            orders(function (array $all) use ($object) {
                foreach ($all as &$order) {
                    if (($order['intent'] ?? null) === $object->payment_intent) {
                        $order['status'] = 'returned';
                    }
                }

                return $all;
            });
        }
        answer(200);
    } elseif ($path === '/success') {
        fulfil($_GET['session']);
        answer(200);
    } elseif ($path === '/orders') {
        http_response_code(200);
        header('content-type: application/json');
        echo json_encode(array_values(orders()));
    } else {
        answer(200);
    }
} catch (\Exception $error) {
    answer(502, ['error' => $error->getMessage()]);
}
