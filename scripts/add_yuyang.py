"""Merge the YuYang word list (data/yuyang.json) into the public Word Atlas dataset.

YuYang is an extra difficulty level that sits after C2. The script is idempotent:
it drops any previous YuYang entries and appends the list again.

Writes:
  public/atlas/index.json         level list gets "YuYang"; rows appended at the end
  public/atlas/entries/<n>.json   only the chunks touched by the appended rows
  data/word-atlas.json|.csv       developer downloads
Words whose id already exists in the atlas get the id "<id>-yy" and reuse the
existing illustration and UK/US recordings; their sentence recordings are not reused
because the example sentences differ.
Usage: python3 scripts/add_yuyang.py
"""
import csv
import json
import pathlib
import re
import shutil

ROOT = pathlib.Path(__file__).resolve().parents[1]
PUB = ROOT / "public" / "atlas"
DATA = ROOT / "data"
LEVEL = "YuYang"
CHUNK = 100
TOPICS = None


def main():
    idx = json.loads((PUB / "index.json").read_text(encoding="utf8"))
    topic_index = {k: i for i, (k, _) in enumerate(idx["topics"])}
    if LEVEL not in idx["cefr"]:
        idx["cefr"].append(LEVEL)
    lv = idx["cefr"].index(LEVEL)

    # Existing atlas without any earlier YuYang rows.
    rows = [r for r in idx["words"] if r[4] != lv]
    base = len(rows)
    entries = []
    for n in range((len(idx["words"]) + CHUNK - 1) // CHUNK):
        entries += json.loads((PUB / "entries" / f"{n}.json").read_text(encoding="utf8"))
    entries = [e for e in entries if e["cefr"] != LEVEL]
    assert len(entries) == base
    taken = {r[0]: r for r in rows}

    src = json.loads((DATA / "yuyang.json").read_text(encoding="utf8"))
    added_rows, added = [], []
    for s in src:
        eid = s["id"]
        orig = taken.get(eid)
        if orig:
            eid = f"{eid}-yy"
        assert re.fullmatch(r"[a-z0-9-]{1,64}", eid) and eid not in taken, eid
        assert s["topic"] in topic_index, s["topic"]
        assert s["senses"] and s["ex"] and all(x["en"] and x["zh"] for x in s["ex"]), eid
        clean = lambda xs: [x.strip() for x in (xs or []) if x.strip() and x.strip() != "—"]
        m = 0
        if orig:
            for bit, sub, ext in ((1, "img", "webp"), (1, "thumb", "webp"), (2, "audio/uk", "mp3"), (4, "audio/us", "mp3")):
                a = PUB / sub / f"{orig[0]}.{ext}"
                if orig[6] & bit and a.exists():
                    shutil.copyfile(a, PUB / sub / f"{eid}.{ext}")
                    m |= bit
        e = {
            "w": s["w"].strip(), "uk": s["uk"].strip(), "us": s["us"].strip(),
            "senses": [{"pos": x["pos"].strip(), "zh": x["zh"].strip(), "en": x["en"].strip()} for x in s["senses"]][:3],
            "ex": [{"en": x["en"].strip(), "zh": x["zh"].strip()} for x in s["ex"]][:2],
            "col": clean(s.get("col"))[:4], "fam": clean(s.get("fam"))[:4],
            "syn": clean(s.get("syn"))[:3], "ant": clean(s.get("ant"))[:2],
            "tip": (s.get("tip") or "").strip(), "cefr": LEVEL, "topic": s["topic"],
            "note": (s.get("note") or "").strip(), "id": eid, "m": m,
        }
        taken[eid] = None
        s0 = e["senses"][0]
        added.append(e)
        added_rows.append([eid, e["w"], f'{s0["pos"]} {s0["zh"]}'.strip(), e["uk"] or e["us"], lv, topic_index[e["topic"]], m])

    allrows, allentries = rows + added_rows, entries + added
    for n in range(base // CHUNK, (len(allentries) + CHUNK - 1) // CHUNK):
        chunk = allentries[n * CHUNK : (n + 1) * CHUNK]
        (PUB / "entries" / f"{n}.json").write_text(json.dumps(chunk, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    last = (len(allentries) + CHUNK - 1) // CHUNK
    for p in (PUB / "entries").glob("*.json"):
        if int(p.stem) >= last:
            p.unlink()

    idx["words"] = allrows
    idx["count"] = len(allrows)
    idx["examples"] = sum(len(e["ex"]) for e in allentries)
    idx["illustrated"] = sum(1 for r in allrows if r[6] & 1)
    idx["voiced"] = sum(1 for r in allrows if r[6] & 2)
    (PUB / "index.json").write_text(json.dumps(idx, ensure_ascii=False, separators=(",", ":")), encoding="utf8")

    public = [{k: v for k, v in e.items() if k != "m"} for e in allentries]
    (DATA / "word-atlas.json").write_text(json.dumps(public, ensure_ascii=False, indent=1), encoding="utf8")
    with open(DATA / "word-atlas.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "word", "ipa_uk", "ipa_us", "cefr", "topic", "meanings_zh", "definition_en",
                    "example1_en", "example1_zh", "example2_en", "example2_zh", "collocations", "word_family",
                    "synonyms", "antonyms", "tip_zh"])
        for c in public:
            ex = c["ex"] + [{"en": "", "zh": ""}] * (2 - len(c["ex"]))
            w.writerow([c["id"], c["w"], c["uk"], c["us"], c["cefr"], c["topic"],
                        " | ".join(f'{s["pos"]} {s["zh"]}' for s in c["senses"]),
                        " | ".join(s["en"] for s in c["senses"]),
                        ex[0]["en"], ex[0]["zh"], ex[1]["en"], ex[1]["zh"],
                        " ; ".join(c["col"]), " ; ".join(c["fam"]), ", ".join(c["syn"]), ", ".join(c["ant"]), c["tip"]])
    print(f"added {len(added)} {LEVEL} words; atlas now {len(allrows)} words, {sum(1 for e in added if e['m'] & 1)} reuse media")


if __name__ == "__main__":
    main()
