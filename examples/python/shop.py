# A shop written with the official Stripe library for Python and nothing specific to wholeco. FRAGILE=1 has a common mistake.
import json, os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

import stripe

stripe.api_key = os.environ['STRIPE_SECRET_KEY']
APP, SECRET, FRAGILE = os.environ['APP_URL'], os.environ['STRIPE_WEBHOOK_SECRET'], os.environ.get('FRAGILE')
orders = {}


def fulfil(session_id):
    session = stripe.checkout.Session.retrieve(session_id)
    order = orders.get(session.client_reference_id)
    if not order or session.payment_status != 'paid':
        return
    order['intent'] = session.payment_intent
    if FRAGILE:
        already = order['fulfilled']
        stripe.checkout.Session.list_line_items(session_id)  # time passes between the check and the delivery
        if already:
            return
    elif order['fulfilled']:
        return
    order['fulfilled'] += 1
    order['status'] = 'paid'


class Shop(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end(self, code, body=None):
        data = json.dumps({} if body is None else body).encode()
        self.send_response(code)
        self.send_header('content-type', 'application/json')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == '/success':
            fulfil(parse_qs(url.query)['session'][0])
        self.end(200, list(orders.values()) if url.path == '/orders' else {})

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get('content-length') or 0))
        try:
            if self.path == '/checkout':
                body = json.loads(raw)
                order = orders.setdefault(body['ref'], {'ref': body['ref'], 'total': body['total'], 'status': 'pending', 'fulfilled': 0})
                session = stripe.checkout.Session.create(
                    mode='payment', client_reference_id=body['ref'], success_url=APP + '/success?session={CHECKOUT_SESSION_ID}',
                    line_items=[{'quantity': 1, 'price_data': {'currency': 'sar', 'unit_amount': body['total'], 'product_data': {'name': 'Order ' + body['ref']}}}])
                return self.end(201, {'url': session.url})
            if self.path == '/webhooks':
                try:
                    event = stripe.Webhook.construct_event(raw, self.headers['stripe-signature'], SECRET)
                except Exception:
                    return self.end(400)
                if event['type'] in ('checkout.session.completed', 'checkout.session.async_payment_succeeded'):
                    fulfil(event['data']['object']['id'])
                obj = event['data']['object']
                if event['type'] == 'charge.refunded' and obj['refunded']:
                    for order in orders.values():
                        if order.get('intent') == obj['payment_intent']:
                            order['status'] = 'returned'
                return self.end(200)
            self.end(200)
        except Exception as error:
            self.end(502, {'error': str(error)})


ThreadingHTTPServer(('127.0.0.1', int(os.environ['PORT'])), Shop).serve_forever()
