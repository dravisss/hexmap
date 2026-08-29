from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os

PORT = 8123
os.chdir(Path(__file__).resolve().parent)
print(f'HexaMap Studio V10: http://127.0.0.1:{PORT}')
ThreadingHTTPServer(('127.0.0.1', PORT), SimpleHTTPRequestHandler).serve_forever()
