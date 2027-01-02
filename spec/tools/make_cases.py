# SPDX-License-Identifier: MIT
"""Writes spec/cases/*.json: the inputs below, with the answers worked out by reference.py.

    python3 -I spec/tools/make_cases.py           write the cases
    python3 -I spec/tools/make_cases.py --check   exit 1 when a written file differs (CI)

The inputs (id, query, steps, tags) are the hand-written part; every "expect" is computed. A case whose answer the reference cannot
work out (formatted text, for example) does not belong here but in an implementation's own tests.
"""
from __future__ import annotations

import copy
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reference  # noqa: E402

SPEC = pathlib.Path(__file__).resolve().parent.parent
TABLE = json.loads((SPEC / "tables" / "people.table.json").read_text(encoding="utf-8"))
ROWS = json.loads((SPEC / "data" / "people.json").read_text(encoding="utf-8"))

M = ["memory-only"]
A = ["accents"]
C = ["collation"]

# ---------------------------------------------------------------------------------------------------------------------- the inputs
READ = [
    ("empty-query", "", []),
    ("unknown-names-ignored", "colour=red&x=1&sorted=name", []),
    ("pg-names-ignored", "pg_v=2&pg_anything=x", []),
    ("empty-pieces-ignored", "&&team=dev&&", []),
    ("name-without-equals-is-blank", "team", []),
    ("blank-filter-not-reported", "team=&status=%20%20", []),
    ("plus-is-space", "q=ann+lee", []),
    ("percent-space", "q=ann%20lee", []),
    ("trim-ascii-spaces", "team=%20%09dev%0A", []),
    ("trim-keeps-inner-space", "q=%20ann%20lee%20", []),
    ("bad-percent-in-value", "team=%zz", []),
    ("bad-percent-cut-short", "team=de%2", []),
    ("bad-utf8-in-value", "q=%C3%28", []),
    ("bad-utf8-surrogate", "q=%ED%A0%80", []),
    ("bad-utf8-overlong", "q=%C0%AF", []),
    ("bad-nul-in-search", "q=an%00n", []),
    ("bad-nul-in-eq-filter", "team=dev%00", []),
    ("bad-nul-in-list", "city=Paris,Lis%00bon", []),
    ("bad-nul-in-sort", "sort=name%00", []),
    ("nul-in-name-ignored", "team%00=dev", []),
    ("bad-percent-in-name-ignored", "te%zzam=dev&team=ops", []),
    ("encoded-name-is-read", "te%61m=ops", []),
    ("repeated-eq-filter-is-bad", "team=dev&team=ops", []),
    ("repeated-search-is-bad", "q=ann&q=lee", []),
    ("repeated-sort-is-bad", "sort=name&sort=age", []),
    ("repeated-page-is-bad", "page=2&page=3", []),
    ("repeated-per-page-is-bad", "per_page=5&per_page=6", []),
    ("text-not-allowed", "team=marketing", []),
    ("text-allowed-is-case-sensitive", "team=Dev", []),
    ("text-200-chars-ok-when-no-list", "city=" + "a" * 200, []),
    ("text-201-chars-too-long", "city=" + "a" * 201, []),
    ("text-length-counts-characters", "city=" + "%C3%A9" * 200, []),
    ("contains-101-chars-too-long", "note=" + "x" * 101, []),
    ("int-ok", "age=30", []),
    ("int-leading-zeros-normalised", "age=030", []),
    ("int-minus-zero", "age=-0", []),
    ("int-plus-sign-bad", "age=%2B30", []),
    ("int-decimal-bad", "age=30.0", []),
    ("int-19-digits-bad", "older=1234567890123456789", []),
    ("int-18-digits-ok", "younger=999999999999999999", []),
    ("int-arabic-indic-digits-bad", "age=%D9%A3%D9%A0", []),
    ("decimal-ok", "score=-12.5", []),
    ("decimal-trailing-zeros-normalised", "score=-12.500", []),
    ("decimal-7-places-bad", "score=1.1234567", []),
    ("decimal-no-digits-before-dot-bad", "score=.5", []),
    ("decimal-dot-at-end-bad", "score=5.", []),
    ("decimal-exponent-bad", "score=1e3", []),
    ("date-ok", "joined=2028-02-29", []),
    ("date-not-leap-bad", "joined=2026-02-29", []),
    ("date-month-13-bad", "from=2026-13-01", []),
    ("date-year-0000-bad", "from=0000-01-01", []),
    ("date-short-form-bad", "from=2026-1-5", []),
    ("bool-words", "remote=YES", []),
    ("bool-zero", "remote=0", []),
    ("bool-bad", "remote=maybe", []),
]

FILTER = [
    ("eq-text", "team=ops", []),
    ("eq-text-and-eq-bool", "team=dev&remote=true", []),
    ("eq-bool-false", "remote=off&sort=id", []),
    ("eq-int", "age=29&sort=id", []),
    ("eq-int-no-match", "age=99", []),
    ("eq-decimal-exact-not-float", "score=1250000", []),
    ("eq-decimal-trailing-zeros", "score=2.50", []),
    ("eq-decimal-tiny", "score=-0.000001", []),
    ("eq-decimal-18-digits", "score=123456789012345678.123456", []),
    ("eq-date", "joined=2026-01-15", []),
    ("in-text-comma-list", "status=away,new&sort=id", []),
    ("in-text-repeated", "status=away&status=new&sort=id", []),
    ("in-repeated-values-are-not-split", "status=away,new&status=left&sort=id", []),
    ("in-blank-items-dropped", "status=,away,,%20,new,", []),
    ("in-duplicates-dropped", "status=new,new,away,new", []),
    ("in-one-bad-value-drops-the-list", "status=open,away&sort=name&per_page=5", C),
    ("in-int", "ids=3,7,40,99", []),
    ("in-int-bad", "ids=3,seven", []),
    ("in-50-values-ok", "ids=" + ",".join(str(i) for i in range(1, 51)), []),
    ("in-51-values-too-many", "ids=" + ",".join(str(i) for i in range(1, 52)), []),
    ("in-value-with-comma-repeated", "city=Washington%2C%20D.C.&city=Solo&sort=id", []),
    ("in-value-with-comma-split-when-listed", "city=Washington,%20D.C.", []),
    ("in-one-value-with-comma-and-a-blank", "city=Washington%2C%20D.C.&city=", []),
    ("in-repeated-blank-values-dropped", "status=&status=new&status=%20", []),
    ("gt-int", "older=50", []),
    ("gte-int", "min_age=50", []),
    ("lt-int", "younger=24", []),
    ("lte-int", "max_age=24&sort=id", []),
    ("range-int", "min_age=30&max_age=31&sort=id", []),
    ("gte-decimal-negative", "min_score=-1&sort=score", []),
    ("lt-decimal-huge", "score_under=-999999999999999999&sort=id", []),
    ("lt-decimal-negative", "score_under=-0.000001&sort=score", []),
    ("date-range", "from=2026-01-01&to=2026-03-01&sort=joined,id", []),
    ("date-to-includes-the-day", "to=2022-12-31", []),
    ("empty-values-never-match", "max_age=200&sort=id", []),
    ("contains-ignores-capitals", "note=ITEM", []),
    ("contains-percent-is-plain", "note=%25", []),
    ("contains-underscore-is-plain", "note=_&sort=id", []),
    ("contains-bang-is-plain", "note=!&sort=id", []),
    ("contains-all-three-signs", "note=%25_!", []),
    ("contains-comma", "note=a%2Cb", []),
    ("starts", "name_starts=el&sort=id", A),
    ("starts-ascii", "name_starts=AN&sort=id", []),
    ("starts-not-contains", "name_starts=lee", []),
    ("filters-combine-with-and", "team=sales&status=active&min_age=31", []),
]

SEARCH = [
    ("search-name", "q=lestari", []),
    ("search-email", "q=example.com&per_page=25", []),
    ("search-note", "q=owner&sort=id", []),
    ("search-whole-text-one-piece", "q=ann%20lee", []),
    ("search-words-not-split", "q=lee%20ann", []),
    ("search-ignores-capitals-ascii", "q=WIRAWAN", []),
    ("search-accents-ignored", "q=elodie&sort=id", A),
    ("search-accent-in-query", "q=andr%C3%A9&sort=id", A),
    ("search-percent-plain", "q=50%25", []),
    ("search-underscore-plain", "q=a_b", []),
    ("search-and-filter", "q=jakarta&team=sales", []),
    ("search-100-chars-ok", "q=" + "z" * 100, []),
    ("search-101-chars-too-long", "q=" + "z" * 101, []),
]

SORT = [
    ("default-sort-newest-first", "", []),
    ("default-sort-written-is-dropped", "sort=-joined", []),
    ("sort-int-asc", "sort=age", []),
    ("sort-int-desc-empty-last", "sort=-age&page=4", []),
    ("sort-int-asc-empty-last", "sort=age&page=4", []),
    ("sort-decimal-exact", "sort=score&per_page=25", []),
    ("sort-decimal-desc", "sort=-score", []),
    ("sort-date-asc-empty-last", "sort=joined&page=4", []),
    ("sort-bool", "sort=remote,id&per_page=25", []),
    ("sort-ties-by-row-id", "sort=age&min_age=30&max_age=30", []),
    ("sort-ties-by-row-id-desc", "sort=-age&min_age=30&max_age=30", []),
    ("sort-two-columns", "sort=team,-age", []),
    ("sort-three-columns", "sort=team,status,-score&per_page=25", []),
    ("sort-four-columns-bad", "sort=team,status,age,score", []),
    ("sort-by-row-id-desc", "sort=-id", []),
    ("sort-unknown-column-bad", "sort=email", []),
    ("sort-not-sortable-bad", "sort=note", []),
    ("sort-plus-sign-bad", "sort=%2Bage", []),
    ("sort-capitals-bad", "sort=AGE", []),
    ("sort-space-after-comma-bad", "sort=team,%20age", []),
    ("sort-empty-token-bad", "sort=team,,age", []),
    ("sort-duplicate-bad", "sort=age,-age", []),
    ("sort-by-allowed", "sort=team&per_page=25", []),
    ("sort-by-allowed-desc-empty-last", "sort=-team&per_page=25&page=2", []),
    ("sort-by-allowed-then-another", "sort=-team,age&per_page=25", []),
    ("sort-text-collation", "sort=name", C),
    ("sort-text-accents-tie", "sort=name&name_starts=an", A + C),
    ("sort-natural-order", "sort=desk", M),
    ("sort-natural-order-desc", "sort=-desk&per_page=5", M),
]

PAGING = [
    ("page-2", "sort=id&page=2", []),
    ("page-last", "sort=id&page=4", []),
    ("page-past-the-end-moves-to-last", "sort=id&page=9", []),
    ("page-past-the-end-with-filter", "team=dev&page=3&sort=id", []),
    ("page-zero-bad", "page=0", []),
    ("page-negative-bad", "page=-1", []),
    ("page-word-bad", "page=two", []),
    ("page-1000000-ok", "page=1000000&sort=id", []),
    ("page-1000001-bad", "page=1000001", []),
    ("page-leading-zeros", "page=002&sort=id", []),
    ("per-page-5", "per_page=5&sort=id&page=3", []),
    ("per-page-max", "per_page=25&sort=id&page=2", []),
    ("per-page-capped", "per_page=26&sort=id", []),
    ("per-page-huge-capped", "per_page=999999999999999999&sort=id", []),
    ("per-page-zero-bad", "per_page=0", []),
    ("per-page-word-bad", "per_page=all", []),
    ("per-page-default-dropped", "per_page=10", []),
    ("no-rows", "team=dev&status=new&min_age=99", []),
    ("window-middle", "per_page=1&page=20&sort=id", []),
    ("window-gap-of-one-shows-the-page", "per_page=1&page=5&sort=id", []),
    ("window-near-end", "per_page=1&page=36&sort=id", []),
    ("window-one-page", "team=ops&per_page=25", []),
]

ROUNDTRIP = [
    ("rt-order-is-fixed", "per_page=5&sort=age&remote=1&q=a&team=dev", []),
    ("rt-unicode-encoded", "q=caf%C3%A9", A),
    ("rt-space-written-as-percent-20", "q=item+1", []),
    ("rt-plus-sign-in-value", "q=%2B62", []),
    ("rt-reserved-signs-encoded", "q=a%26b%3Dc%3Fd%23", []),
    ("rt-unreserved-left-as-is", "q=a-b_c.d~e", []),
    ("rt-list-without-commas", "status=new,away", []),
    ("rt-list-value-with-comma-repeated", "city=Washington%2C%20D.C.&city=Paris", []),
    ("rt-one-value-with-comma-gets-a-blank", "city=Washington%2C%20D.C.&city=", []),
    ("rt-bool-normalised", "remote=on", []),
    ("rt-decimal-normalised", "score=007.100", []),
    ("rt-everything", "q=%20sari%20&status=active&team=sales&ids=1,15,37&min_age=30&score=1250000.00&from=2026-01-01&remote=no&note=w&sort=-score,id&page=1&per_page=3", []),
]

# steps: [call, *args]; the table starts from the case's query
SELECTION = [
    ("sel-pick-two", "sort=id", [["select", ["1", "2"]]]),
    ("sel-survives-sort-and-paging", "sort=id", [["select", ["1", "15"]], ["sortBy", "age"], ["goToPage", 2]]),
    ("sel-page", "sort=id", [["selectPage"]]),
    ("sel-page-then-unselect-one", "sort=id", [["selectPage"], ["unselect", ["3"]]]),
    ("sel-other-page-is-none", "sort=id", [["selectPage"], ["goToPage", 2]]),
    ("sel-all-matching", "team=dev", [["selectAllMatching"]]),
    ("sel-all-matching-except", "team=dev&sort=id", [["selectAllMatching"], ["unselect", ["3", "4"]]]),
    ("sel-all-matching-off-on-filter", "sort=id", [["select", ["2"]], ["selectAllMatching"], ["setFilter", "team", "dev"]]),
    ("sel-all-matching-off-on-search", "sort=id", [["selectAllMatching"], ["unselect", ["1"]], ["setSearch", "a"]]),
    ("sel-all-matching-kept-on-sort", "sort=id", [["selectAllMatching"], ["unselect", ["1"]], ["sortBy", "age"], ["goToPage", 3]]),
    ("sel-clear", "sort=id", [["selectAllMatching"], ["clearSelection"]]),
    ("sel-reselect-after-except", "sort=id", [["selectAllMatching"], ["unselect", ["1"]], ["select", ["1"]]]),
]

CSV = [
    ("csv-page", "sort=id&per_page=3", [["exportCsv", {"rows": "page"}]]),
    ("csv-matching", "team=ops&sort=id", [["exportCsv", {"rows": "matching"}]]),
    ("csv-formula-guard", "ids=8,9,10,11,17,38&sort=id", [["exportCsv", {"rows": "matching"}]]),
    ("csv-quotes-commas-lines", "ids=5,16,22,23,29&sort=id", [["exportCsv", {"rows": "matching"}]]),
    ("csv-negative-numbers-not-guarded", "ids=2,20&sort=id", [["exportCsv", {"rows": "matching"}]]),
    ("csv-empty-values", "ids=14,18,40&sort=id", [["exportCsv", {"rows": "matching"}]]),
    ("csv-bom", "ids=1&sort=id", [["exportCsv", {"rows": "page", "bom": True}]]),
    ("csv-hidden-column-left-out", "ids=1,2&sort=id", [["setColumnHidden", "email", True], ["setColumnHidden", "note", True], ["exportCsv", {"rows": "matching"}]]),
    ("csv-moved-column", "ids=1,2&sort=id", [["moveColumn", "note", 0], ["exportCsv", {"rows": "matching"}]]),
    ("csv-no-rows", "team=dev&min_age=99", [["exportCsv", {"rows": "matching"}]]),
    ("csv-sorted-like-the-table", "ids=3,4,7&sort=-score", [["exportCsv", {"rows": "matching"}]]),
]


# What a server is sent when a cell is changed: { id, changes }, as an object or as its JSON text.
EDIT = [
    ("text-trimmed", {"id": 1, "changes": {"name": "  Ann Lee  "}}),
    ("several-columns-in-definition-order", {"id": "2", "changes": {"score": "2.50", "age": "030", "name": "Bo"}}),
    ("numbers-from-json", {"id": 3, "changes": {"age": 41, "score": 12.5}}),
    ("int-with-a-fraction", {"id": 3, "changes": {"age": 1.5}}),
    ("int-with-an-exponent", {"id": 3, "changes": {"age": "1e3"}}),
    ("int-of-18-digits", {"id": 3, "changes": {"age": "-999999999999999999"}}),
    ("decimal-too-precise", {"id": 4, "changes": {"score": "1.1234567"}}),
    ("decimal-comma", {"id": 4, "changes": {"score": "1,5"}}),
    ("date-that-exists", {"id": 5, "changes": {"joined": "2028-02-29"}}),
    ("date-that-does-not", {"id": 5, "changes": {"joined": "2027-02-29"}}),
    ("bool-word", {"id": 6, "changes": {"remote": "YES"}}),
    ("bool-false", {"id": 6, "changes": {"remote": False}}),
    ("bool-bad-word", {"id": 6, "changes": {"remote": "maybe"}}),
    ("bool-as-a-number", {"id": 6, "changes": {"remote": 1}}),
    ("allowed-value", {"id": 7, "changes": {"team": "sales"}}),
    ("allowed-exact-capitals", {"id": 7, "changes": {"team": "Sales"}}),
    ("empty-clears", {"id": 8, "changes": {"email": "", "note": None, "age": "  "}}),
    ("required-cannot-be-empty", {"id": 8, "changes": {"name": " ", "status": None}}),
    ("not-editable", {"id": 9, "changes": {"city": "Bogor", "id": "10", "nope": "x"}}),
    ("problems-in-definition-order", {"id": 9, "changes": {"nope": 1, "age": "x", "team": "zz", "name": ""}}),
    ("text-with-a-nul", {"id": 10, "changes": {"name": "a\u0000b"}}),
    ("text-given-a-number", {"id": 10, "changes": {"name": 5}}),
    ("object-as-a-value", {"id": 10, "changes": {"name": {"a": 1}}}),
    ("list-as-a-value", {"id": 10, "changes": {"age": [1]}}),
    ("text-too-long", {"id": 11, "changes": {"note": "a" * 10001}}),
    ("row-id-in-normal-form", {"id": "007", "changes": {"age": "5"}}),
    ("row-id-not-a-number", {"id": "seven", "changes": {"age": "5"}}),
    ("row-id-missing", {"changes": {"age": "5"}}),
    ("row-id-with-a-fraction", {"id": 1.5, "changes": {"age": "5"}}),
    ("body-as-json-text", '{"id": 12, "changes": {"age": 30}}'),
    ("body-not-json", "id=12&age=30"),
    ("body-a-list", [1, 2]),
    ("body-without-changes", {"id": 12}),
    ("changes-empty", {"id": 12, "changes": {}}),
    ("changes-a-list", {"id": 12, "changes": ["age"]}),
]


# ---------------------------------------------------------------------------------------------------------------------- the answers
def edit_case(cid: str, body) -> dict:
    r = reference.read_edit(TABLE, body)
    expect = {"id": r["id"], "changes": r["changes"], "problems": r["problems"]}
    return {"id": "edit." + cid, "body": body, "expect": expect, "tags": []}


def query_case(group: str, cid: str, query: str, tags: list[str]) -> dict:
    t = reference.Table(TABLE, ROWS)
    r = t.read(query)
    v = t.view(r["state"])
    return {
        "id": group + "." + cid,
        "query": query,
        "expect": {
            "ids": [row["id"] for row in v["rows"]],
            "total": v["total"],
            "page": v["page"],
            "perPage": v["perPage"],
            "pages": v["pages"],
            "from": v["from"],
            "to": v["to"],
            "window": v["window"],
            "ignored": [{"param": p, "code": c} for p, c in r["problems"]],
            "query": t.write(r["state"]),
        },
        "tags": tags,
    }


class Sim:
    """The table as the steps change it, with the selection and the column layout."""

    def __init__(self, query: str):
        self.t = reference.Table(TABLE, ROWS)
        self.state = self.t.read(query)["state"]
        self.picked: list[str] = []
        self.all = False
        self.exceptions: list[str] = []
        self.columns = [c["id"] for c in TABLE["columns"] if not c.get("hidden")]
        self.order = [c["id"] for c in TABLE["columns"]]
        self.hidden: set[str] = set()
        self.csv = None

    def view(self):
        return self.t.view(self.state)

    def visible(self):
        return [c for c in self.order if c not in self.hidden]

    def selected(self, rid: str) -> bool:
        return (rid not in self.exceptions) if self.all else (rid in self.picked)

    def run(self, step):
        name, args = step[0], step[1:]
        if name == "select":
            for rid in args[0]:
                if self.all:
                    if rid in self.exceptions:
                        self.exceptions.remove(rid)
                if rid not in self.picked:
                    self.picked.append(rid)
        elif name == "unselect":
            for rid in args[0]:
                if self.all and rid not in self.exceptions:
                    self.exceptions.append(rid)
                if rid in self.picked:
                    self.picked.remove(rid)
        elif name == "selectPage":
            self.run(["select", [str(r["id"]) for r in self.view()["rows"]]])
        elif name == "selectAllMatching":
            self.all, self.exceptions = True, []
        elif name == "clearSelection":
            self.all, self.exceptions, self.picked = False, [], []
        elif name == "goToPage":
            self.state["page"] = args[0]
        elif name == "sortBy":  # a column that is not sorted yet: ascending, back to page 1
            self.state["sort"] = [(args[0], False)]
            self.state["page"] = 1
        elif name == "setFilter":
            f = next(f for f in TABLE["filters"] if f["name"] == args[0])
            assert f["op"] != "in"
            self.state["filters"][args[0]] = args[1]
            self.state["page"] = 1
            self.all, self.exceptions = False, []
        elif name == "setSearch":
            self.state["search"] = args[0]
            self.state["page"] = 1
            self.all, self.exceptions = False, []
        elif name == "setColumnHidden":
            (self.hidden.add if args[1] else self.hidden.discard)(args[0])
        elif name == "moveColumn":
            self.order.remove(args[0])
            self.order.insert(args[1], args[0])
        elif name == "exportCsv":
            opts = args[0]
            v = self.view()
            rows = v["rows"] if opts["rows"] == "page" else v["matching"]
            self.csv = reference.csv_text(self.t, rows, self.visible(), bom=opts.get("bom", False))
        else:
            raise ValueError(name)

    def selection(self):
        v = self.view()
        ids = [str(r["id"]) for r in v["rows"]]
        on = [i for i in ids if self.selected(i)]
        count = (v["total"] - len(self.exceptions)) if self.all else len(self.picked)
        return {
            "count": count,
            "page": "none" if not on else ("all" if len(on) == len(ids) else "some"),
            "allMatching": self.all,
            "selectedOnPage": [int(i) for i in on],
        }


def steps_case(group: str, cid: str, query: str, steps, kind: str) -> dict:
    s = Sim(query)
    for step in steps:
        s.run(step)
    v = s.view()
    expect = {"ids": [r["id"] for r in v["rows"]], "total": v["total"], "page": v["page"]}
    if kind == "selection":
        expect["selection"] = s.selection()
    else:
        expect["csv"] = s.csv
    return {"id": group + "." + cid, "query": query, "steps": steps, "expect": expect, "tags": ["memory-only"]}


def build() -> dict[str, list]:
    files = {
        "read": [query_case("read", *c) for c in READ],
        "filter": [query_case("filter", *c) for c in FILTER],
        "search": [query_case("search", *c) for c in SEARCH],
        "sort": [query_case("sort", *c) for c in SORT],
        "paging": [query_case("paging", *c) for c in PAGING],
        "roundtrip": [query_case("roundtrip", *c) for c in ROUNDTRIP],
        "selection": [steps_case("selection", c[0], c[1], c[2], "selection") for c in SELECTION],
        "csv": [steps_case("csv", c[0], c[1], c[2], "csv") for c in CSV],
        "edit": [edit_case(*c) for c in EDIT],
    }
    seen = set()
    for cases in files.values():
        for c in cases:
            assert c["id"] not in seen, c["id"]
            seen.add(c["id"])
    return files


def main() -> int:
    check = "--check" in sys.argv
    differ = []
    total = 0
    for name, cases in build().items():
        text = json.dumps({"v": 1, "table": "tables/people.table.json", "data": "data/people.json", "cases": cases},
                          ensure_ascii=False, indent=2) + "\n"
        path = SPEC / "cases" / (name + ".json")
        total += len(cases)
        if check:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                differ.append(path.name)
        else:
            path.write_text(text, encoding="utf-8", newline="\n")
    if check and differ:
        print("cases differ from the reference: " + ", ".join(differ))
        return 1
    print(("checked " if check else "wrote ") + str(total) + " cases")
    return 0


if __name__ == "__main__":
    sys.exit(main())
