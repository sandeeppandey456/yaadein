"""Object storage adapter: local disk by default; S3-compatible when S3_BUCKET is set
(AWS S3 / Cloudflare R2 / Supabase Storage via its S3 endpoint)."""
import os, uuid
from ..config import settings

def put(data: bytes, suffix: str = "") -> str:
    key = f"{uuid.uuid4()}{suffix}"
    if settings.s3_bucket:
        import boto3  # optional dependency, only needed in production
        boto3.client("s3", endpoint_url=os.getenv("S3_ENDPOINT") or None).put_object(
            Bucket=settings.s3_bucket, Key=key, Body=data)
        return key
    os.makedirs(settings.storage_dir, exist_ok=True)
    with open(os.path.join(settings.storage_dir, key), "wb") as f:
        f.write(data)
    return key

def get(key: str) -> bytes:
    if settings.s3_bucket:
        import boto3
        return boto3.client("s3", endpoint_url=os.getenv("S3_ENDPOINT") or None) \
            .get_object(Bucket=settings.s3_bucket, Key=key)["Body"].read()
    with open(os.path.join(settings.storage_dir, key), "rb") as f:
        return f.read()
