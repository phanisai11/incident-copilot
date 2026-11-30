"""Safe deterministic tools for the harness demo.

Same security posture as a production tool gateway: calculator is an
AST whitelist (no eval), file reads are sandbox-confined, and every
call is budgeted by the harness.
"""
from __future__ import annotations

import ast
import operator
import time
from datetime import datetime, timezone
from pathlib import Path

SANDBOX = Path(__file__).resolve().parent.parent.parent / "data"
SANDBOX.mkdir(exist_ok=True)


class ToolError(Exception):
    pass


_ALLOWED_OPS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod, ast.Pow: operator.pow,
    ast.USub: operator.neg, ast.UAdd: operator.pos,
}


def calculator(expression: str) -> str:
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as e:
        raise ToolError(f"parse error: {e}")

    def ev(node):
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return node.value
        if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_OPS:
            if isinstance(node.op, ast.Pow):
                right = ev(node.right)
                if isinstance(right, (int, float)) and abs(right) > 1024:
                    raise ToolError("exponent too large")
                return _ALLOWED_OPS[type(node.op)](ev(node.left), right)
            return _ALLOWED_OPS[type(node.op)](ev(node.left), ev(node.right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in _ALLOWED_OPS:
            return _ALLOWED_OPS[type(node.op)](ev(node.operand))
        raise ToolError(f"disallowed construct")

    try:
        return str(ev(tree))
    except ZeroDivisionError:
        raise ToolError("division by zero")


def get_time() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds") + "Z"


def read_file(path: str, max_bytes: int = 4096) -> str:
    p = (SANDBOX / path).resolve()
    if not str(p).startswith(str(SANDBOX.resolve())):
        raise ToolError("path escapes sandbox")
    if not p.is_file():
        raise ToolError(f"not found: {path}")
    return p.read_bytes()[:max_bytes].decode("utf-8", errors="replace")


def text_stats(text: str) -> str:
    words = text.split()
    return f"{len(words)} words, {len(set(words))} unique, " \
           f"{len(text)} chars"


TOOL_REGISTRY = {
    "calculator": {"fn": calculator,
                   "description": "Safe arithmetic (AST whitelist)."},
    "get_time": {"fn": get_time,
                 "description": "Current UTC time ISO-8601."},
    "read_file": {"fn": read_file,
                  "description": "Read a file inside data/ sandbox."},
    "text_stats": {"fn": text_stats,
                   "description": "Word/char stats for a text blob."},
}
