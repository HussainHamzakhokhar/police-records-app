FROM python:3.12-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --system --uid 10001 ocr && mkdir /data && chown ocr /data
COPY ocrserver ocrserver
USER ocr
ENV DATA_DIR=/data HOST=0.0.0.0 PORT=8080 PYTHONUNBUFFERED=1
CMD ["python", "-m", "ocrserver", "serve"]
