# A Django shop in one file, with nothing specific to wholeco. FRAGILE=1 has a common mistake.
import json, os, sys

import django, stripe
from django.conf import settings

settings.configure(ROOT_URLCONF=__name__, ALLOWED_HOSTS=['127.0.0.1'], DEBUG=False, SECRET_KEY='test-only',
                   MIDDLEWARE=['django.middleware.common.CommonMiddleware', 'django.middleware.csrf.CsrfViewMiddleware'])

from django.http import JsonResponse
from django.urls import path
from django.views.decorators.csrf import csrf_exempt

stripe.api_key = os.environ['STRIPE_SECRET_KEY']
APP, SECRET, FRAGILE = os.environ['APP_URL'], os.environ['STRIPE_WEBHOOK_SECRET'], os.environ.get('FRAGILE')
orders = {}


def fulfil(session_id):
    session = stripe.checkout.Session.retrieve(session_id)
    order = orders.get(session.client_reference_id)
    if not order or session.payment_status != 'paid':
        return
    if FRAGILE:
        already = order['fulfilled']
        stripe.checkout.Session.list_line_items(session_id)  # time passes between the check and the delivery
        if already:
            return
    elif order['fulfilled']:
        return
    order['fulfilled'] += 1
    order['status'] = 'paid'


def home(request):
    return JsonResponse({})


def listing(request):
    return JsonResponse(list(orders.values()), safe=False)


def success(request):
    fulfil(request.GET['session'])
    return JsonResponse({})


@csrf_exempt
def checkout(request):
    body = json.loads(request.body)
    order = orders.setdefault(body['ref'], {'ref': body['ref'], 'total': body['total'], 'status': 'pending', 'fulfilled': 0})
    session = stripe.checkout.Session.create(
        mode='payment', client_reference_id=body['ref'], success_url=APP + '/success?session={CHECKOUT_SESSION_ID}',
        line_items=[{'quantity': 1, 'price_data': {'currency': 'sar', 'unit_amount': order['total'], 'product_data': {'name': 'Order ' + body['ref']}}}])
    return JsonResponse({'url': session.url}, status=201)


@csrf_exempt
def webhooks(request):
    try:
        event = stripe.Webhook.construct_event(request.body, request.headers['stripe-signature'], SECRET)
    except Exception:
        return JsonResponse({}, status=400)
    if event['type'] in ('checkout.session.completed', 'checkout.session.async_payment_succeeded'):
        fulfil(event['data']['object']['id'])
    return JsonResponse({})


urlpatterns = [path('', home), path('orders', listing), path('success', success), path('checkout', checkout), path('webhooks', webhooks)]

if __name__ == '__main__':
    from django.core.management import execute_from_command_line
    execute_from_command_line(sys.argv)
