import http.client
import json
import threading
import time

HOST = 'localhost'
PORT = 3000
ADMIN_USER = 'admin'
ADMIN_PASS = 'Password123!'


def request(method, path, body=None, headers=None, cookie=None):
    conn = http.client.HTTPConnection(HOST, PORT, timeout=20)
    if headers is None:
        headers = {}
    if body is not None:
        headers['Content-Type'] = 'application/json'
        body = json.dumps(body)
        headers['Content-Length'] = str(len(body))
    if cookie:
        headers['Cookie'] = cookie
    conn.request(method, path, body=body, headers=headers)
    resp = conn.getresponse()
    data = resp.read().decode('utf-8')
    cookies = resp.getheader('Set-Cookie')
    try:
        payload = json.loads(data) if data else None
    except json.JSONDecodeError:
        payload = data
    conn.close()
    return resp.status, payload, cookies


status, payload, cookies = request('POST', '/api/auth/login', {'username': ADMIN_USER, 'password': ADMIN_PASS})
print(f'LOGIN status={status} payload={payload} cookies={cookies}')
if status != 200:
    raise SystemExit('Login failed')

cookie = None
if cookies:
    cookie = cookies.split(';', 1)[0]

status, payload, _ = request('GET', '/api/auth/status', cookie=cookie)
print(f'AUTH STATUS status={status} payload={payload}')

status, payload, _ = request('GET', '/api/commissions', cookie=cookie)
print(f'Warmup GET /api/commissions status={status} count={len(payload) if isinstance(payload, list) else payload}')

results = []
results_lock = threading.Lock()
start_barrier = threading.Barrier(51)


def worker(idx):
    try:
        start_barrier.wait()
        start = time.time()
        body = {
            'clientName': f'Test {idx}',
            'description': 'Carga alta',
            'price': 100 + idx,
            'dueDate': '2099-12-31',
        }
        status, payload, _ = request('POST', '/api/commissions', body=body, cookie=cookie)
        latency = time.time() - start
        with results_lock:
            results.append((idx, status, latency, payload if status != 201 else 'OK'))
    except Exception as exc:
        with results_lock:
            results.append((idx, 'EX', 0, str(exc)))

threads = [threading.Thread(target=worker, args=(i,)) for i in range(50)]
for t in threads:
    t.start()
for t in threads:
    t.join(timeout=30)

success = sum(1 for r in results if r[1] == 201)
fails = len(results) - success
latencies = [r[2] for r in results if isinstance(r[1], int)]
avg_latency = sum(latencies) / len(latencies) if latencies else 0
print('RESULTS: total=', len(results), 'success=', success, 'fails=', fails, 'avg_latency=', avg_latency)
for r in results[:10]:
    print(r)
