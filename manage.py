#!/usr/bin/env python

import os
import sys
from pathlib import Path

# ✅ Configuração do GDAL (antes de qualquer import do Django)
if os.name == 'nt' and 'CONDA_PREFIX' in os.environ:
    gdal_dll_path = Path(os.environ['CONDA_PREFIX']) / 'Library' / 'bin' / 'gdal311.dll'
    if gdal_dll_path.exists():
        os.environ['GDAL_LIBRARY_PATH'] = str(gdal_dll_path)
        print(f"GDAL DLL set to: {gdal_dll_path}")
    else:
        print("GDAL DLL not found. Verifique o caminho.")

# ✅ Definindo o módulo de configurações do Django antes de qualquer import Django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "saborconecta_backend.settings")

# ✅ Agora é seguro importar qualquer módulo do Django
from django.core.management import execute_from_command_line

def main():
    """Ponto de entrada para comandos de linha de comando do Django."""
    execute_from_command_line(sys.argv)

if __name__ == "__main__":
    main()
