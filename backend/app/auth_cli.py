"""User administration from the command line (run inside backend/).

    python -m app.auth_cli create-user analyst@example.com
    python -m app.auth_cli set-password analyst@example.com
    python -m app.auth_cli disable analyst@example.com
    python -m app.auth_cli enable analyst@example.com
    python -m app.auth_cli unlock analyst@example.com
    python -m app.auth_cli list

Passwords are typed at a hidden prompt, never passed as arguments, so they stay out of
shell history and process lists.
"""

from __future__ import annotations

import argparse
import getpass
import sys
from datetime import datetime

from . import auth


def ask_password() -> str:
    first = getpass.getpass("Password (min. 12 characters): ")
    second = getpass.getpass("Repeat password: ")
    if first != second:
        raise ValueError("Passwords do not match.")
    return first


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.auth_cli")
    sub = parser.add_subparsers(dest="cmd", required=True)
    for name in ("create-user", "set-password", "disable", "enable", "unlock"):
        sub.add_parser(name).add_argument("email")
    sub.add_parser("list")
    args = parser.parse_args(argv)

    try:
        if args.cmd == "create-user":
            auth.create_user(args.email, ask_password())
            print("User created.")
        elif args.cmd == "set-password":
            auth.set_password(args.email, ask_password())
            print("Password changed. Open sessions for this user were ended.")
        elif args.cmd == "disable":
            auth.set_disabled(args.email, True)
            print("User disabled and signed out.")
        elif args.cmd == "enable":
            auth.set_disabled(args.email, False)
            print("User enabled.")
        elif args.cmd == "unlock":
            auth.unlock(args.email)
            print("Failed-login lockout cleared.")
        elif args.cmd == "list":
            for u in auth.list_users():
                last = (
                    datetime.fromtimestamp(u["last_login_at"]).strftime("%Y-%m-%d %H:%M")
                    if u["last_login_at"]
                    else "never"
                )
                status = "disabled" if u["disabled"] else "active"
                print(f"{u['email']:<40} {status:<11} last login: {last}")
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
