#!/usr/bin/env python3
"""指定した見出し(entry_id)の修正が及ぶ範囲を一覧にする。

krm_main / krm_notes / krm_wakun / krm_headword_chars / krm_pronunciations の
該当行と、見出し字を含む列を列挙する。さらに、KRM の外にある派生ファイル
（DHSJR など）と突き合わせるためのキー（資料内漢字番号、wakun_id など）を出す。
このスクリプトはデータを一切変更しない（読み取り専用）。

使い方:
    python3 scripts/impact_check.py F00866
    python3 scripts/impact_check.py F00866_05      # definition_seq_id / wakun_id も可（entry_id に読み替える）
    python3 scripts/impact_check.py F00866 --chars 循,脩   # 探す字を明示する

注意:
    - 拾えるのは「見出し字を含む列」までで、内容の判断（反切、引用、字義など）は人が行う。
    - 見出しが IDS の場合、構成字が多くなり、結果が多くなることがある（--chars で絞る）。
"""
import argparse
import csv
import re
import sys
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
ID_RE = re.compile(r"^(F\d{5}[a-z]?)(?:_|$)")
SKIP_CHARS = set("／（）()〇■ー　 ")

# 主キーに使わない・字を探しても意味の薄い列
SKIP_COLS = {
    "kazama_location", "tenri_location", "kazama_location_id", "tenri_location_id",
    "volume_name", "radical_name", "volume_radical_index", "img_file_name",
    "japan_knowledge_id", "material_id", "material_name", "material_location",
}


def load(name):
    path = REPO_ROOT / name
    with open(path, encoding="utf-8", newline="") as f:
        lines = [ln for ln in f if not ln.startswith("#")]
    return list(csv.DictReader(lines, delimiter="\t"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("id", help="entry_id（例: F00866）。definition_seq_id / wakun_id でも可")
    ap.add_argument("--chars", help="探す字をカンマ区切りで明示する（既定: 見出し hanzi_entry の各字）")
    args = ap.parse_args()

    m = ID_RE.match(args.id)
    if not m:
        sys.exit(f"ID の形式が不正です: {args.id}")
    eid = m.group(1)

    main_rows = [r for r in load("krm_main.tsv") if r["entry_id"] == eid]
    if not main_rows:
        sys.exit(f"krm_main に {eid} がありません")
    head = main_rows[0]["hanzi_entry"]
    chars = [c.strip() for c in args.chars.split(",")] if args.chars else \
        sorted({c for c in head if c not in SKIP_CHARS})

    print(f"=== {eid}  見出し: {head}  original_entry: {main_rows[0]['original_entry']}")
    print(f"    探す字: {' '.join(chars)}\n")

    def hits(row):
        return [col for col, v in row.items() if col not in SKIP_COLS and v and any(c in v for c in chars)]

    def report(title, rows, idcol):
        print(f"--- {title}: {len(rows)} 行")
        by_col = defaultdict(list)
        for r in rows:
            for col in hits(r):
                by_col[col].append(r[idcol])
        for col, ids in by_col.items():
            sample = ", ".join(ids[:8]) + (" ..." if len(ids) > 8 else "")
            print(f"    {col}: {len(ids)} 行  [{sample}]")
        if not by_col:
            print("    （見出し字を含む列なし）")

    report("krm_main", main_rows, "entry_id")
    notes = [r for r in load("krm_notes.tsv") if r["entry_id"] == eid]
    report("krm_notes", notes, "definition_seq_id")
    seqs = {r["definition_seq_id"] for r in notes}
    wakun = [r for r in load("krm_wakun.tsv") if r["definition_seq_id"] in seqs]
    report("krm_wakun", wakun, "wakun_id")
    hc = [r for r in load("krm_headword_chars.tsv") if r["entry_id"] == eid]
    report("krm_headword_chars", hc, "hanzi_id")
    pron = [r for r in load("krm_pronunciations.tsv") if r["definition_seq_id"] in seqs]
    report("krm_pronunciations", pron, "pronunciation_id")

    # 同じ見出し字を持つほかの見出し（同字の別項目に影響が及ぶか確認するため）
    same = [r["entry_id"] for r in load("krm_main.tsv")
            if r["entry_id"] != eid and r["hanzi_entry"] == head]
    print(f"\n--- 同じ hanzi_entry を持つほかの見出し: {len(same)} 件  {', '.join(same[:10])}")

    # 外部の派生ファイルと突き合わせるキー
    print("\n--- 外部の派生ファイルと突き合わせるキー（ファイルの場所は環境ごとに確認すること）")
    idx = sorted({r["material_character_index"] for r in pron if r["material_character_index"]}, key=int)
    locs = sorted({r["material_location"] for r in pron if r["material_location"]})
    print(f"    DHSJR（30-048-02）: 資料内漢字番号 = {', '.join(idx) or '（なし）'} / 出現位置 = {', '.join(locs) or '（なし）'}")
    print(f"    wakun_id を鍵とする解析 overlay・xlsx: {', '.join(r['wakun_id'] for r in wakun) or '（和訓なし）'}")
    print("\n--- 人の判断が必要な点（機械的には直せない）")
    print("    wakun_standard_hanzi / variant_hanzi_for_wakun / remarks の引用・反切・字義、")
    print("    音注の反切（krm_notes.remarks）が、新しい見出し字に合うか。")
    print("\n--- 後始末: finalize_krm_edit.py → validate_integrity.py → DB再生成（krm.db と webapp の setup-db）")


if __name__ == "__main__":
    main()
