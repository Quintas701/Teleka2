# saborconecta_project/saborconecta_backend/receitas/routing.py
from django.urls import re_path
from . import consumers

websocket_urlpatterns = [
    # Rota para o consumidor de localização
    # Aceita /ws/location e /ws/location/
    re_path(r"^ws/location/?$", consumers.LocationConsumer.as_asgi()),

    # Rota genérica para chats privados e de grupo
    # Aceita /ws/chat/<id> e /ws/chat/<id>/
    re_path(r"^ws/chat/(?P<conversa_id>\d+)/?$", consumers.PrivateChatConsumer.as_asgi()),
]
