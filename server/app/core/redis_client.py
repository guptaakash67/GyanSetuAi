import logging
import os

import redis

logger = logging.getLogger(__name__)
REDIS_URL = os.getenv("REDIS_URL")

if not REDIS_URL:
    raise ValueError(
        "REDIS_URL is required. Set it in the environment or server/.env "
        "for local development."
    )

redis_client = redis.from_url(
    REDIS_URL,
    decode_responses=True,
)


def test_connection():
    try:
        redis_client.ping()
    except redis.RedisError as error:
        logger.exception("Redis connection failed")
        raise RuntimeError("Redis is unavailable.") from error
    logger.info("Redis connected successfully")
