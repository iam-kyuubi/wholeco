<?php
// Becomes routes/shop.php of a fresh Laravel app: a shop with nothing specific to wholeco. FRAGILE=1 has a common mistake.
use Illuminate\Support\Facades\Route;

// Orders live in a file. The lock covers one read or write only.
function orders(?callable $change = null)
{
    $file = fopen(getenv('SHOP_STORE'), 'c+');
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

function stripe()
{
    return new \Stripe\StripeClient(getenv('STRIPE_SECRET_KEY'));
}

function fulfil($id)
{
    $session = stripe()->checkout->sessions->retrieve($id);
    $ref = $session->client_reference_id;
    if (! isset(orders()[$ref]) || $session->payment_status !== 'paid') {
        return;
    }
    $deliver = function (array $all) use ($ref) {
        $all[$ref]['fulfilled']++;
        $all[$ref]['status'] = 'paid';

        return $all;
    };
    if (getenv('FRAGILE')) {
        $already = orders()[$ref]['fulfilled'];
        stripe()->checkout->sessions->allLineItems($id); // time passes between the check and the delivery
        if (! $already) {
            orders($deliver);
        }

        return;
    }
    orders(fn (array $all) => $all[$ref]['fulfilled'] ? $all : $deliver($all));
}

Route::get('/', fn () => response()->json((object) []));
// Says whether the server passed the redirect on to PHP, without calling Stripe.
Route::get('/probe', fn () => response()->json(['redirected' => getenv('WHOLECO_STRIPE_URL') && str_ends_with((string) ini_get('auto_prepend_file'), 'redirect.php')]));
Route::get('/orders', fn () => response()->json(array_values(orders())));
Route::get('/success', function () {
    fulfil(request()->query('session'));

    return response()->json((object) []);
});
Route::post('/checkout', function () {
    $body = json_decode(request()->getContent(), true);
    $ref = $body['ref'];
    orders(function (array $all) use ($ref, $body) {
        $all[$ref] ??= ['ref' => (string) $ref, 'total' => $body['total'], 'status' => 'pending', 'fulfilled' => 0];

        return $all;
    });
    $session = stripe()->checkout->sessions->create([
        'mode' => 'payment',
        'client_reference_id' => $ref,
        'success_url' => getenv('APP_URL').'/success?session={CHECKOUT_SESSION_ID}',
        'line_items' => [['quantity' => 1, 'price_data' => ['currency' => 'sar', 'unit_amount' => $body['total'], 'product_data' => ['name' => "Order $ref"]]]],
    ]);

    return response()->json(['url' => $session->url], 201);
});
Route::post('/webhooks', function () {
    try {
        $event = \Stripe\Webhook::constructEvent(request()->getContent(), request()->header('stripe-signature', ''), getenv('STRIPE_WEBHOOK_SECRET'));
    } catch (\Exception $error) {
        return response()->json((object) [], 400);
    }
    if (in_array($event->type, ['checkout.session.completed', 'checkout.session.async_payment_succeeded'])) {
        fulfil($event->data->object->id);
    }

    return response()->json((object) []);
});
