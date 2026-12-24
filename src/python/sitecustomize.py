# Loaded into a Python app under test. Sends every *.stripe.com call to the simulated company,
# so no app code changes and no call can reach the real Stripe.
import importlib.abc, importlib.util, os, sys
from urllib.parse import urlsplit, urlunsplit

TARGET = os.environ.get('WHOLECO_STRIPE_URL')


def _to_company(url):
    parts = urlsplit(str(url))
    host = (parts.hostname or '').lower()
    if host != 'stripe.com' and not host.endswith('.stripe.com'):
        return url
    target = urlsplit(TARGET)
    return urlunsplit((target.scheme, target.netloc, parts.path, parts.query, parts.fragment))


def _requests(module):
    original = module.Session.request
    module.Session.request = lambda self, method, url, *a, **k: original(self, method, _to_company(url), *a, **k)


def _httpx(module):
    for name in ('Client', 'AsyncClient'):
        cls = getattr(module, name)
        original = cls.build_request
        cls.build_request = lambda self, method, url, *a, _original=original, **k: _original(self, method, _to_company(url), *a, **k)


def _urllib(module):
    original = module.Request.__init__

    def init(self, url, *a, **k):
        original(self, _to_company(url), *a, **k)

    module.Request.__init__ = init


PATCHES = {'requests': _requests, 'httpx': _httpx, 'urllib.request': _urllib}


class _Patch(importlib.abc.MetaPathFinder):
    busy = set()

    def find_spec(self, name, path=None, target=None):
        if name not in PATCHES or name in self.busy:
            return None
        self.busy.add(name)
        try:
            spec = importlib.util.find_spec(name)
        finally:
            self.busy.discard(name)
        if not spec or not spec.loader:
            return None
        run = spec.loader.exec_module

        def exec_module(module):
            run(module)
            PATCHES[name](module)

        spec.loader.exec_module = exec_module
        return spec


if TARGET:
    for name, patch in PATCHES.items():
        if name in sys.modules:
            patch(sys.modules[name])
    sys.meta_path.insert(0, _Patch())
