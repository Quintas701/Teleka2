# saborconecta_project/saborconecta_backend/saborconecta_backend/asgi.py

import os
import django
from django.core.asgi import get_asgi_application

# 1. First, set up the environment and load Django's settings.
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'saborconecta_backend.settings')
django.setup()

# 2. Now that settings are loaded, it's safe to import Channels and your application's code.
from channels.routing import ProtocolTypeRouter, URLRouter
from .middleware import TokenAuthMiddlewareStack
import receitas.routing

# 3. Define the application routing.
application = ProtocolTypeRouter({
    "http": get_asgi_application(),
    "websocket": TokenAuthMiddlewareStack(
        URLRouter(
            receitas.routing.websocket_urlpatterns
        )
    ),
})