import type { Source } from './sources';

export interface Entry {
  entry_id: string;
  hanzi_id: string;
  kazama_location: string;
  tenri_location: string;
  volume_name: string;
  radical_name: string;
  volume_radical_index: string;
  hanzi_entry: string;
  original_entry: string;
  definition: string;
  source_id: 'KRM'; // Entry is always KRM
}

export interface Note {
  definition_seq_id: string;
  definition_elements: string;
  definition_type_code: number;
  definition_type_name: string;
  remarks: string | null;
}

export interface Wakun {
  wakun_id: string;
  wakun_elements: string;
  wakun_form: string;
  wakun_standard_hanzi: string;
  wakun_variant_in_hanzi: string;
  japan_knowledge_id: string;
}

export interface SearchResult {
  entry_id: string;
  hanzi_entry: string;
  volume_name: string;
  radical_name: string;
  definition_snippet: string;
  kazama_location?: string | null; // KRM のみ: 風間書房本の所在（原本に戻るための位置）
  source_id: Source;
  entry_type?: string | null; // KTB の Entry_type（結果一覧のバッジ用）
  also_in?: Source[];         // KRM 結果のみ: 同じ見出し字を持つ他の辞書
  remarks_only?: boolean; // 編者注（remarks）だけにヒットした（remarks 検索オン時のみ）
}

export interface SearchResponse {
  results: SearchResult[];
  total_count: number;
}

export interface EntryDetail extends Entry {
  notes: Note[];
  wakunList: Wakun[];
  ndl_url: string | null;
  crossRefs: CrossRef[];
}

// ===== TSJ-specific types =====

export interface TsjDefinition {
  TSJ2ID: string;
  Entry_word: string | null;
  SJ_def: string | null;
  SJ_remarks: string | null;
  ZhangLei_page: string | null;
}

export interface TsjWakun {
  tsj_id: string;
  sj_w_id: string;
  entry_text: string | null;
  entry_type: string | null;
  def_manyogana: string | null;
  reading_kana_kanji: string | null;
  reading_historical_kana: string | null;
  nikkoku_id: string | null;
}

export interface TsjEntryDetail {
  source_id: 'TSJ';
  entry_id: string;         // SJID
  hanzi_entry: string;      // Entry
  volume_name: string;      // SJ_vol_radical
  radical_name: string;     // SJ_radical
  SJ2ID: string;
  SJ_Rinsen: string | null;
  Entry_original: string | null;
  definitions: TsjDefinition[];
  wakunList: TsjWakun[];
  ndl_url: string | null;
  nijl_url: string | null;
  crossRefs: CrossRef[];
}

// ===== KTB / SYP types =====

// 同じ見出し字（異体字を含む）を持つ他辞書の項目
export interface CrossRef {
  source_id: Source;
  entry_id: string;
  hanzi_entry: string;
  variant: boolean;         // true: 異体字グループ経由で一致（見出し字が異なる）
  entry_type?: string | null;
  snippet: string;
}

export interface KtbEntryDetail {
  source_id: 'KTB';
  entry_id: string;         // TBID
  hanzi_entry: string;
  volume_name: string;      // TB_vol_radical
  radical_name: string;     // TB_radical
  entry_type: string | null;
  entry_diff: string | null;
  definition: string | null;
  remarks: string | null;
  syp: { entry_id: string; hanzi_entry: string; snippet: string } | null; // SYID で結ぶ宋本玉篇の項目
  Lv_page: string | null;
  Zang_page: string | null;
  crossRefs: CrossRef[];
}

export interface SypEntryDetail {
  source_id: 'SYP';
  entry_id: string;         // SYID
  hanzi_entry: string;
  volume_name: string;      // SY_vol_radical
  radical_name: string;     // SY_radical
  Entry_original: string | null;
  definition: string | null;
  remarks: string | null;
  KSY_diff: string | null;
  Zang_page: string | null;
  ktb: { entry_id: string; hanzi_entry: string; entry_type: string | null }[]; // この SYID を持つ KTB 項目
  crossRefs: CrossRef[];
}
