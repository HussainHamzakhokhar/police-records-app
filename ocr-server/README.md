# Your own Urdu reading server (Waraq)

This optional server reads photos of Urdu FIRs better than the phone can. It uses the free
[Waraq Urdu OCR](https://huggingface.co/Hami23/waraq-urdu-ocr) model (Apache-2.0). There is no fee per page and no OCR company
is involved. The app works fully without this server.

**What happens to a page:** the user agrees for that one page → the phone sends it over HTTPS → the server keeps it in memory only,
reads it, and drops the picture → the phone collects the text, which is then deleted (or deleted after 5 minutes if never collected).
Nothing is written to disk or to a log. The user compares every field with the paper before saving.

## 1. Choose where it runs

| | Office computer | Rented server |
|---|---|---|
| Cost | Electricity only | About €16–21 a month (8 processors, 16 GB; Hetzner prices seen in December 2026, check before ordering) |
| Where pages go | Stay on your own machine | To a data centre, probably abroad |
| Needs | An always-on PC with 8 GB+ memory and Docker | A domain name |

**Before sending real police papers to any server, get written permission from the responsible officer.** For real cases, the office
computer is the safer choice. A graphics card is not needed, only faster.

## 2. Install (Linux, about 30 minutes plus a 2.7 GB download)

1. Install [Docker](https://docs.docker.com/engine/install/). Copy this `ocr-server` folder to the machine and open a terminal in it.
2. Download the model. It is checked automatically, and you can run this again if the connection drops:
   ```bash
   sh get-model.sh
   ```
3. Point a name such as `ocr.example.org` at the machine (a DNS "A" record), and open ports 80 and 443.
4. Start it. Caddy gets the HTTPS certificate by itself:
   ```bash
   echo "DOMAIN=ocr.example.org" > .env
   docker compose up -d --build
   ```
5. Check it. This must show `"modelReady":true` (the first start takes a minute):
   ```bash
   curl https://ocr.example.org/v1/health
   ```

**Office computer without a public address:** use a private network such as Tailscale on the PC and the phones, and its HTTPS
feature (`tailscale serve`) in place of Caddy. The server is then invisible to the rest of the internet. The app refuses addresses
that are not HTTPS.

## 3. Connect a phone

1. On the server, make a code. It works once, for a few minutes:
   ```bash
   docker compose exec ocr python -m ocrserver pair "SI Ahmed phone"
   ```
2. In the app, sign in as Admin → **Settings → Online OCR server** → type the address and the code → **Connect**.

The phone gets its own key, kept in Android's protected key storage. The APK contains no key or password.

```bash
docker compose exec ocr python -m ocrserver devices       # list phones
docker compose exec ocr python -m ocrserver revoke <id>   # lost phone: cut it off at once
```

## 4. Looking after it

- Update every month: `docker compose build --pull && docker compose up -d`, plus the machine's own security updates.
- Only the list of phones is stored (volume `devices`, keys hashed). If it is lost, connect the phones again.
- Limits: 6 MB per picture, one page at a time per phone, 30 pages an hour per phone (`JOBS_PER_HOUR`).
- "reading failed" in `docker compose logs ocr` names only the kind of error, never the contents of a page.

## 5. Without Docker (testing on one computer)

Build or install [llama.cpp](https://github.com/ggml-org/llama.cpp), then:
```bash
llama-server -m models/waraq-urdu-ocr-Q8_0.gguf --mmproj models/mmproj-waraq-urdu-ocr-F16.gguf -c 4096 -np 1 --port 8081
python3 -m venv venv && venv/bin/pip install -r requirements.txt
venv/bin/python -m ocrserver serve            # http://127.0.0.1:8080, behind an HTTPS proxy for phones
venv/bin/python -m unittest discover -s tests
```

## 6. Measured accuracy and speed

RESULTS_PENDING
