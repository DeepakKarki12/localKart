"""Generate a 96-character JWT_SECRET for one environment."""

import secrets


if __name__ == "__main__":
    print(secrets.token_hex(48))
