# SPDX-License-Identifier: MIT
"""A plain, slow, second implementation of plaidgrid's rules, used only to work out the expected answers of the shared test cases.

It is written separately from the TypeScript core on purpose: the core must agree with it on every case, so a mistake has to be made
twice, in two languages, before a case can pin it. It runs on the standard library of Python 3.10+ and reads the files in spec/.

Natural text order and accent folding follow the Unicode collation only roughly (enough for the invented rows, which hold letters,
digits and spaces in the columns that are sorted); cases that depend on them carry the tag memory-only or accents.
"""
from __future__ import annotations

import datetime
import json
import math
import re
import unicodedata
from decimal import Decimal

TRIM = " \t\n\r\x0b\x0c"
RESERVED = {"sort", "page", "per_page"}
BOOLS = {"1": True, "true": True, "yes": True, "on": True, "0": False, "false": False, "no": False, "off": False}
LIST_MAX = 50
TEXT_MAX = 200
SEARCH_OP_MAX = 100
PAGE_MAX = 1_000_000
EDIT_TEXT_MAX = 10_000
SAFE_INT = 2 ** 53 - 1  # the whole numbers every language holds exactly
INT_RE = re.compile(r"-?[0-9]{1,18}")
DEC_RE = re.compile(r"-?[0-9]{1,18}(\.[0-9]{1,6})?")
DATE_RE = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})")
UNRESERVED = set(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")


class Bad:
    """A value whose percent-encoding or UTF-8 is broken."""


BAD = Bad()


def trim(s: str) -> str:
    return s.strip(TRIM)


def decode(part: str):
    raw = bytearray()
    i = 0
    b = part.encode("utf-8")
    while i < len(b):
        c = b[i]
        if c == 0x2B:  # +
            raw.append(0x20)
            i += 1
        elif c == 0x25:  # %
            h = b[i + 1:i + 3]
            if len(h) != 2 or not all(x in b"0123456789abcdefABCDEF" for x in h):
                return BAD
            raw.append(int(h, 16))
            i += 3
        else:
            raw.append(c)
            i += 1
    if 0 in raw:  # PostgreSQL cannot hold U+0000 in a text and fails on it
        return BAD
    try:
        return raw.decode("utf-8", "strict")
    except UnicodeDecodeError:
        return BAD


def encode(s: str) -> str:
    out = []
    for byte in s.encode("utf-8"):
        out.append(chr(byte) if byte in UNRESERVED else "%%%02X" % byte)
    return "".join(out)


def parse(qs: str) -> dict[str, list]:
    params: dict[str, list] = {}
    for piece in qs.split("&"):
        if piece == "":
            continue
        name, eq, value = piece.partition("=")
        name = decode(name)
        if isinstance(name, Bad):
            continue
        params.setdefault(name, []).append(decode(value))
    return params


def clen(s: str) -> int:
    return len(s)  # Python counts code points, as the rules do


def canon_int(t: str) -> str:
    neg = t.startswith("-")
    digits = (t[1:] if neg else t).lstrip("0") or "0"
    return "-" + digits if neg and digits != "0" else digits


def canon_dec(t: str) -> str:
    neg = t.startswith("-")
    body = t[1:] if neg else t
    whole, _, frac = body.partition(".")
    whole = whole.lstrip("0") or "0"
    frac = frac.rstrip("0")
    out = whole + ("." + frac if frac else "")
    return "-" + out if neg and out != "0" else out


def valid_date(t: str) -> bool:
    m = DATE_RE.fullmatch(t)
    if not m:
        return False
    y, mo, d = (int(x) for x in m.groups())
    if y < 1:
        return False
    try:
        datetime.date(y, mo, d)
    except ValueError:
        return False
    return True


def check_value(t: str, kind: str, allowed, longest: int):
    """t is already trimmed and not blank. Returns (canonical, None) or (None, code)."""
    if kind == "text":
        if clen(t) > longest:
            return None, "too_long"
        if allowed is not None and t not in allowed:
            return None, "not_allowed"
        return t, None
    if kind == "int":
        return (canon_int(t), None) if INT_RE.fullmatch(t) else (None, "bad_value")
    if kind == "decimal":
        return (canon_dec(t), None) if DEC_RE.fullmatch(t) else (None, "bad_value")
    if kind == "date":
        return (t, None) if valid_date(t) else (None, "bad_value")
    if kind == "bool":
        w = t.lower() if t.isascii() else t
        return (("true" if BOOLS[w] else "false"), None) if w in BOOLS else (None, "bad_value")
    raise ValueError(kind)


def bad_text(s: str) -> bool:
    return "\x00" in s or any(0xD800 <= ord(ch) <= 0xDFFF for ch in s)


def is_number(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def is_safe_whole(v) -> bool:
    return is_number(v) and float(v).is_integer() and abs(v) <= SAFE_INT


def check_edit(col: dict, value):
    """One new value for a column: (normal text, None), (None, None) when it empties the cell, or (None, code)."""
    kind = col["kind"]
    text = ""
    if isinstance(value, str):
        if bad_text(value):
            return None, "bad_value"
        text = trim(value)
    elif value is not None:
        if kind == "bool" and isinstance(value, bool):
            text = "true" if value else "false"
        elif kind == "int" and is_safe_whole(value):
            text = str(int(value))
        elif kind == "decimal" and is_number(value):
            text = format(Decimal(repr(value)), "f")
        else:
            return None, "bad_value"
    if text == "":
        return (None, "required") if col.get("required") else (None, None)
    return check_value(text, kind, col.get("allowed"), EDIT_TEXT_MAX)


def read_edit(spec: dict, body) -> dict:
    """A change sent to a server, { id, changes }, as an object or its JSON text."""
    problems: list[dict] = []
    out = {"id": "", "changes": {}, "problems": problems}
    if isinstance(body, str):
        try:
            body = json.loads(body)
        except ValueError:
            body = None
    changes = body.get("changes") if isinstance(body, dict) else None
    if not isinstance(changes, dict) or not changes:
        problems.append({"column": "", "code": "bad_value"})
        return out

    rid = body.get("id")
    if next(c for c in spec["columns"] if c["id"] == spec["rowId"])["kind"] == "int":
        text = trim(rid) if isinstance(rid, str) else str(int(rid)) if is_safe_whole(rid) else ""
        ident = canon_int(text) if INT_RE.fullmatch(text) else None
    else:
        ident = rid if isinstance(rid, str) and rid != "" and not bad_text(rid) and clen(rid) <= TEXT_MAX else None
    if ident is None:
        problems.append({"column": spec["rowId"], "code": "bad_value"})
    else:
        out["id"] = ident

    # the columns in the definition's order, then the names it does not know
    for col in spec["columns"]:
        if col["id"] not in changes:
            continue
        if not col.get("editable"):
            problems.append({"column": col["id"], "code": "not_editable"})
            continue
        value, code = check_edit(col, changes[col["id"]])
        if code:
            problems.append({"column": col["id"], "code": code})
        else:
            out["changes"][col["id"]] = value
    known = {c["id"] for c in spec["columns"]}
    problems.extend({"column": name, "code": "not_editable"} for name in changes if name not in known)
    return out


class Table:
    def __init__(self, spec: dict, rows: list[dict]):
        self.spec = spec
        self.rows = rows
        self.cols = {c["id"]: c for c in spec["columns"]}
        self.order = [c["id"] for c in spec["columns"]]
        self.search_name = spec.get("search", {}).get("name", "q")
        self.search_max = spec.get("search", {}).get("maxLength", 100)
        self.searchable = [c["id"] for c in spec["columns"] if c.get("searchable")]
        self.filters = spec.get("filters", [])
        s = spec.get("sort", {})
        self.max_sort = s.get("maxColumns", 3)
        self.default_sort = self.parse_sort_tokens(s["default"]) if s.get("default") else []
        p = spec.get("paging", {})
        self.size = p.get("size", 20)
        self.max_size = p.get("maxSize", 100)
        self.row_id = spec["rowId"]

    def parse_sort_tokens(self, text: str):
        out = []
        for tok in text.split(","):
            desc = tok.startswith("-")
            col = tok[1:] if desc else tok
            if col not in self.cols or not self.cols[col].get("sortable") or any(c == col for c, _ in out):
                return None
            out.append((col, desc))
        if len(out) > self.max_sort:
            return None
        return out

    # ------------------------------------------------------------------ reading
    def read(self, qs: str) -> dict:
        p = parse(qs)
        problems = []
        state = {"search": "", "filters": {}, "sort": None, "page": 1, "perPage": self.size}

        vals = p.get(self.search_name, [])
        if len(vals) > 1 or (vals and isinstance(vals[0], Bad)):
            problems.append((self.search_name, "bad_value"))
        elif vals and trim(vals[0]) != "":
            t = trim(vals[0])
            if clen(t) > self.search_max:
                problems.append((self.search_name, "too_long"))
            else:
                state["search"] = t

        for f in self.filters:
            name, col, op = f["name"], self.cols[f["column"]], f["op"]
            vals = p.get(name, [])
            longest = SEARCH_OP_MAX if op in ("contains", "starts") else TEXT_MAX
            if op == "in":
                if any(isinstance(v, Bad) for v in vals):
                    problems.append((name, "bad_value"))
                    continue
                # one value is a comma list; a parameter given more than once has one item per value, never split
                items = [trim(x) for x in (vals[0].split(",") if len(vals) == 1 else vals)]
                items = [x for x in items if x != ""]
                if not items:
                    continue
                if len(items) > LIST_MAX:
                    problems.append((name, "too_many"))
                    continue
                out, code = [], None
                for it in items:
                    v, code = check_value(it, col["kind"], col.get("allowed"), longest)
                    if code:
                        break
                    if v not in out:
                        out.append(v)
                if code:
                    problems.append((name, code))
                    continue
                state["filters"][name] = out
            else:
                if not vals:
                    continue
                if len(vals) > 1 or isinstance(vals[0], Bad):
                    problems.append((name, "bad_value"))
                    continue
                t = trim(vals[0])
                if t == "":
                    continue
                v, code = check_value(t, col["kind"], col.get("allowed"), longest)
                if code:
                    problems.append((name, code))
                    continue
                state["filters"][name] = v

        vals = p.get("sort", [])
        if len(vals) > 1 or (vals and isinstance(vals[0], Bad)):
            problems.append(("sort", "bad_sort"))
        elif vals and trim(vals[0]) != "":
            chosen = self.parse_sort_tokens(trim(vals[0]))
            if chosen is None:
                problems.append(("sort", "bad_sort"))
            elif chosen != self.default_sort:
                state["sort"] = chosen

        vals = p.get("page", [])
        if len(vals) > 1 or (vals and isinstance(vals[0], Bad)):
            problems.append(("page", "bad_page"))
        elif vals and trim(vals[0]) != "":
            t = trim(vals[0])
            if re.fullmatch(r"[0-9]{1,7}", t) and 1 <= int(t) <= PAGE_MAX:
                state["page"] = int(t)
            else:
                problems.append(("page", "bad_page"))

        vals = p.get("per_page", [])
        if len(vals) > 1 or (vals and isinstance(vals[0], Bad)):
            problems.append(("per_page", "bad_per_page"))
        elif vals and trim(vals[0]) != "":
            t = trim(vals[0])
            if not re.fullmatch(r"[0-9]{1,18}", t) or int(t) < 1:
                problems.append(("per_page", "bad_per_page"))
            elif int(t) > self.max_size:
                problems.append(("per_page", "per_page_capped"))
                state["perPage"] = self.max_size
            else:
                state["perPage"] = int(t)
        return {"state": state, "problems": problems}

    # ------------------------------------------------------------------ writing
    def write(self, state: dict) -> str:
        parts = []
        if state["search"]:
            parts.append(encode(self.search_name) + "=" + encode(state["search"]))
        for f in self.filters:
            v = state["filters"].get(f["name"])
            if v is None:
                continue
            n = encode(f["name"])
            if isinstance(v, list):
                if any("," in x for x in v):
                    # repeated, so no item is split; one item gets a blank second parameter, which reading drops
                    parts.extend(n + "=" + encode(x) for x in (v if len(v) > 1 else v + [""]))
                else:
                    parts.append(n + "=" + ",".join(encode(x) for x in v))
            else:
                parts.append(n + "=" + encode(v))
        if state["sort"]:
            parts.append("sort=" + ",".join(("-" if d else "") + c for c, d in state["sort"]))
        if state["page"] != 1:
            parts.append("page=%d" % state["page"])
        if state["perPage"] != self.size:
            parts.append("per_page=%d" % state["perPage"])
        return "&".join(parts)

    # ------------------------------------------------------------------ matching
    @staticmethod
    def empty(v) -> bool:
        return v is None or v == ""

    @staticmethod
    def fold(s: str) -> str:
        s = unicodedata.normalize("NFD", s)
        s = "".join(ch for ch in s if not ("\u0300" <= ch <= "\u036f"))
        return s.lower()

    def same(self, kind, rv, v) -> bool:
        if kind in ("int", "decimal"):
            return Decimal(str(rv)) == Decimal(v)
        if kind == "bool":
            return (rv is True or rv == 1) == (v == "true")
        return rv == v

    def compare_values(self, kind, a, b) -> int:
        if kind in ("int", "decimal"):
            x, y = Decimal(str(a)), Decimal(str(b))
        elif kind == "bool":
            x, y = bool(a), bool(b)
        else:
            x, y = a, b
        return (x > y) - (x < y)

    def matches(self, row, state) -> bool:
        q = state["search"]
        if q:
            fq = self.fold(q)
            if not any(not self.empty(row.get(c)) and fq in self.fold(str(row[c])) for c in self.searchable):
                return False
        for f in self.filters:
            v = state["filters"].get(f["name"])
            if v is None:
                continue
            col = self.cols[f["column"]]
            rv = row.get(col["id"])
            if self.empty(rv):
                return False
            op, kind = f["op"], col["kind"]
            if op == "eq" and not self.same(kind, rv, v):
                return False
            if op == "in" and not any(self.same(kind, rv, x) for x in v):
                return False
            if op in ("gt", "gte", "lt", "lte"):
                c = self.compare_values(kind, rv, v)
                ok = {"gt": c > 0, "gte": c >= 0, "lt": c < 0, "lte": c <= 0}[op]
                if not ok:
                    return False
            if op == "contains" and self.fold(v) not in self.fold(str(rv)):
                return False
            if op == "starts" and not self.fold(str(rv)).startswith(self.fold(v)):
                return False
        return True

    # ------------------------------------------------------------------ sorting
    def text_key(self, s: str):
        s = self.fold(s)
        key = []
        for m in re.finditer(r"[0-9]+|.", s, re.S):
            t = m.group(0)
            if t.isdigit():
                key.append((1, int(t), ""))
            elif t.isspace():
                key.append((0, 0, t))
            elif t.isalpha():
                key.append((2, 0, t))
            else:
                raise ValueError("the reference cannot order the sign %r in a sorted text column" % t)
        return key

    def sort_key_cmp(self, sort):
        import functools

        def cmp(a, b):
            for col, desc in sort:
                kind = self.cols[col]["kind"]
                x, y = a.get(col), b.get(col)
                ex, ey = self.empty(x), self.empty(y)
                if ex and ey:
                    continue
                if ex or ey:
                    return 1 if ex else -1  # empty values last in both directions
                if self.cols[col].get("sortBy") == "allowed":
                    order = self.cols[col]["allowed"]
                    if (x in order) != (y in order):
                        return -1 if x in order else 1  # values that are not in the list come after it in both directions
                    if x in order:
                        if x != y:
                            first = order.index(x) < order.index(y)
                            return -1 if first != desc else 1
                        continue
                if kind == "text":
                    kx, ky = self.text_key(x), self.text_key(y)
                    c = (kx > ky) - (kx < ky)
                else:
                    c = self.compare_values(kind, x, y)
                if c:
                    return -c if desc else c
            return 0

        return functools.cmp_to_key(cmp)

    def full_sort(self, state):
        sort = state["sort"] or self.default_sort
        if not any(c == self.row_id for c, _ in sort):
            sort = sort + [(self.row_id, False)]
        return sort

    # ------------------------------------------------------------------ the view
    def view(self, state) -> dict:
        matching = [r for r in self.rows if self.matches(r, state)]
        matching.sort(key=self.sort_key_cmp(self.full_sort(state)))
        total = len(matching)
        per = state["perPage"]
        pages = max(1, math.ceil(total / per))
        state["page"] = min(state["page"], pages)
        page = state["page"]
        start = (page - 1) * per
        shown = matching[start:start + per]
        return {
            "matching": matching,
            "rows": shown,
            "total": total,
            "page": page,
            "perPage": per,
            "pages": pages,
            "from": start + 1 if shown else 0,
            "to": start + len(shown) if shown else 0,
            "window": window(page, pages),
        }


def window(current: int, pages: int):
    shown = sorted({1, pages, *range(max(1, current - 2), min(pages, current + 2) + 1)})
    out = []
    for i, n in enumerate(shown):
        if i:
            gap = n - shown[i - 1]
            if gap == 2:
                out.append(n - 1)
            elif gap > 2:
                out.append("…")
        out.append(n)
    return out


def csv_text(table: Table, rows, columns, bom=False) -> str:
    def cell(col, v):
        if Table.empty(v):
            s = ""
        elif col["kind"] == "bool":
            s = "true" if v is True or v == 1 else "false"
        else:
            s = str(v)
        if col["kind"] == "text" and s[:1] in ("=", "+", "-", "@", "\t", "\r"):
            s = "'" + s
        if any(ch in s for ch in ',"\r\n'):
            s = '"' + s.replace('"', '""') + '"'
        return s

    lines = [",".join(cell({"kind": "text"}, table.cols[c]["title"]) for c in columns)]
    for r in rows:
        lines.append(",".join(cell(table.cols[c], r.get(c)) for c in columns))
    return ("\ufeff" if bom else "") + "".join(line + "\r\n" for line in lines)
