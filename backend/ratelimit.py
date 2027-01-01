from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

# In-memory, so counts are per gunicorn worker. Point storage_uri at Redis if this
# ever runs on more than one machine.
limiter = Limiter(key_func=get_remote_address, storage_uri="memory://")
