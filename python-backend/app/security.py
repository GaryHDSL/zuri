import hashlib
import secrets

import bcrypt


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("ascii")


def verify_password(password: str, stored_hash: str | None, salt: str | None) -> tuple[bool, bool]:
    if salt:
        for size in (32, 64):
            candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 210000, dklen=size).hex()
            if secrets.compare_digest(candidate, stored_hash or ""):
                return True, True
        return False, True
    if not stored_hash or not stored_hash.startswith(("$2a$", "$2b$", "$2y$")):
        return False, False
    normalized = "$2b$" + stored_hash[4:] if stored_hash.startswith("$2y$") else stored_hash
    try:
        return bcrypt.checkpw(password.encode(), normalized.encode("ascii")), False
    except (ValueError, UnicodeError):
        return False, False
