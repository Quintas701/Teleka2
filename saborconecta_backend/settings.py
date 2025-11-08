"""
Django settings for saborconecta_backend.

Compat VSCode (dev) e Render (prod):
- Usa DATABASE_URL/REDIS_URL se existirem (Render).
- Mantém seu fluxo local (PostGIS/Spatialite/SQLite e InMemory Channels) se não houver envs.
- DRF + TokenAuth + CORS + Channels + WhiteNoise.
"""

import os
from pathlib import Path

# ------------------------------------------------------------------
# Básico
# ------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent.parent

# Chaves/flags via env (NUNCA hardcode segredos)
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", os.getenv("SECRET_KEY", "dev-insecure-key"))
DEBUG = os.getenv("DJANGO_DEBUG", os.getenv("DEBUG", "True")).lower() in ("1", "true", "yes")
ENV = os.getenv("ENV", "development")  # opcional: defina "production" no Render
# Carrega variáveis do arquivo .env em dev, sem impactar produção/Render
try:
    from dotenv import load_dotenv
    load_dotenv(BASE_DIR / ".env")
except Exception:
    pass

def _csv_env(name: str, default: str = "") -> list[str]:
    raw = os.getenv(name, default) or ""
    parts = [x.strip() for x in raw.split(",")]
    return [x for x in parts if x]

ALLOWED_HOSTS = _csv_env("DJANGO_ALLOWED_HOSTS", ".onrender.com,localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = _csv_env("CSRF_TRUSTED_ORIGINS", "https://*.onrender.com")

# Locale
LANGUAGE_CODE = "pt-pt"
TIME_ZONE = "Africa/Luanda"
USE_I18N = True
USE_TZ = True

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ------------------------------------------------------------------
# Apps
# ------------------------------------------------------------------
INSTALLED_APPS = [
    # Django core
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.gis",  # GIS/Spatialite/PostGIS

    # 3rd-party
    "rest_framework",
    "rest_framework.authtoken",
    "corsheaders",
    "channels",

    # Apps do projeto
    "receitas",

    "gerador_receitas",

    "gerador_receitas",

 
]

# Custom User
AUTH_USER_MODEL = os.getenv("AUTH_USER_MODEL", "receitas.CustomUser")

# ------------------------------------------------------------------
# Middleware (ordem do CORS antes de CommonMiddleware)
# ------------------------------------------------------------------
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",

    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",

    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "saborconecta_backend.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "saborconecta_backend.wsgi.application"
ASGI_APPLICATION = "saborconecta_backend.asgi.application"

# ------------------------------------------------------------------
# Banco de Dados
# ------------------------------------------------------------------
DATABASES = None
DATABASE_URL = os.getenv("DATABASE_URL")
USE_POSTGIS_DB = os.getenv("USE_POSTGIS_DB", "False").lower() in ("1", "true", "yes")

if DATABASE_URL:
    try:
        import dj_database_url  # instalado em prod; opcional em dev
        DATABASES = {
            "default": dj_database_url.parse(DATABASE_URL, conn_max_age=600)
        }
    except Exception:
        DATABASES = None  # se pacote ausente em dev, cai no fluxo abaixo

if not DATABASES:
    if USE_POSTGIS_DB:
        # Dev/local com PostGIS
        DATABASES = {
            "default": {
                "ENGINE": "django.contrib.gis.db.backends.postgis",
                "NAME": os.getenv("DB_NAME", "teleka_db"),
                "USER": os.getenv("DB_USER", "postgres"),
                "PASSWORD": os.getenv("DB_PASSWORD", ""),
                "HOST": os.getenv("DB_HOST", "localhost"),
                "PORT": os.getenv("DB_PORT", "5432"),
            }
        }
    else:
        # Spatialite se lib disponível; caso contrário, SQLite puro
        if os.getenv("SPATIALITE_LIBRARY_PATH"):
            DATABASES = {
                "default": {
                    "ENGINE": "django.contrib.gis.db.backends.spatialite",
                    "NAME": str(BASE_DIR / "db.sqlite3"),
                    "SPATIALITE_LIBRARY_PATH": os.getenv("SPATIALITE_LIBRARY_PATH"),
                }
            }
        else:
            DATABASES = {
                "default": {
                    "ENGINE": "django.db.backends.sqlite3",
                    "NAME": BASE_DIR / "db.sqlite3",
                }
            }

# ------------------------------------------------------------------
# Channels (WebSockets)
# ------------------------------------------------------------------
REDIS_URL = os.getenv("REDIS_URL")
REDIS_HOST = os.getenv("REDIS_HOST")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))

if REDIS_URL:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [REDIS_URL]},
        }
    }
elif REDIS_HOST:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [(REDIS_HOST, REDIS_PORT)]},
        }
    }
else:
    CHANNEL_LAYERS = {
        "default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}
    }

# ------------------------------------------------------------------
# REST Framework
# ------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticatedOrReadOnly",
    ],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
}

# ------------------------------------------------------------------
# Static & Media (WhiteNoise + collectstatic no Render)
# ------------------------------------------------------------------
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "static"]
STATICFILES_STORAGE = "whitenoise.storage.CompressedManifestStaticFilesStorage"


MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# ------------------------------------------------------------------
# CORS
# ------------------------------------------------------------------
CORS_ALLOWED_ORIGINS = _csv_env(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000"
)
if not CORS_ALLOWED_ORIGINS and DEBUG:
    # Em dev, se não configurado, liberar para facilitar testes
    CORS_ALLOW_ALL_ORIGINS = True

# ------------------------------------------------------------------
# Segurança (ajuste em prod conforme necessidade)
# ------------------------------------------------------------------
SECURE_SSL_REDIRECT = os.getenv("SECURE_SSL_REDIRECT", "False").lower() in ("1", "true", "yes")
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "False").lower() in ("1", "true", "yes")
CSRF_COOKIE_SECURE = os.getenv("CSRF_COOKIE_SECURE", "False").lower() in ("1", "true", "yes")

# ------------------------------------------------------------------
# OpenAI
# ------------------------------------------------------------------
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

# ------------------------------------------------------------------
# Logs
# ------------------------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {
        "console": {"class": "logging.StreamHandler"},
    },
    "root": {
        "handlers": ["console"],
        "level": "INFO",
    },
    "loggers": {
        "django.db.backends": {
            "handlers": ["console"],
            "level": os.getenv("DJANGO_SQL_LOG_LEVEL", "WARNING"),
        },
    },
}


MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# ------------------------------------------------------------------
# CORS
# ------------------------------------------------------------------
CORS_ALLOWED_ORIGINS = _csv_env(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000"
)
if not CORS_ALLOWED_ORIGINS and DEBUG:
    # Em dev, se não configurado, liberar para facilitar testes
    CORS_ALLOW_ALL_ORIGINS = True

# ------------------------------------------------------------------
# Segurança (ajuste em prod conforme necessidade)
# ------------------------------------------------------------------
SECURE_SSL_REDIRECT = os.getenv("SECURE_SSL_REDIRECT", "False").lower() in ("1", "true", "yes")
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "False").lower() in ("1", "true", "yes")
CSRF_COOKIE_SECURE = os.getenv("CSRF_COOKIE_SECURE", "False").lower() in ("1", "true", "yes")

# ------------------------------------------------------------------
# OpenAI
# ------------------------------------------------------------------
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

# ------------------------------------------------------------------
# Logs
# ------------------------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {
        "console": {"class": "logging.StreamHandler"},
        
    },
    "root": {
        "handlers": ["console"],
        "level": "INFO",
    },
    "loggers": {
        "django.db.backends": {
            "handlers": ["console"],
            "level": os.getenv("DJANGO_SQL_LOG_LEVEL", "WARNING"),
        },
    },
}
# ------------------------------------------------------------------------------
# Outras configurações do projeto
# ------------------------------------------------------------------------------
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

