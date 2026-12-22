import { renderChord, mulberry32 } from '../audio/synth';
import { buildTemplate, DIFFICULTIES, type Difficulty } from '../dsp/match';
import { analyzeSamples } from '../dsp/offline';
import { ALL_CHORDS, CHORDS_BY_NAME } from '../music/chords';

export interface Clip {
  name: string;
  /** Hợp âm thật sự được đánh (lấy từ tên file). */
  label: string;
  /** Kiểu đánh, ví dụ "dung", "cam5", "saiphim1". */
  kind: string;
  samples: Float32Array;
  sampleRate: number;
}

export interface ClipResult {
  clip: Clip;
  /** App có chấm đúng khi mục tiêu là hợp âm thật không. */
  accepted: boolean;
  /** Hợp âm app nghe thấy nhiều nhất. */
  heard: string | null;
}

export interface Summary {
  difficulty: Difficulty;
  results: ClipResult[];
  /** Tỉ lệ nhận đúng trên các bản đánh đúng. */
  acceptRate: number;
  /** Ma trận nhầm lẫn: hàng là hợp âm đánh, cột là hợp âm app nghe. */
  confusion: Map<string, Map<string, number>>;
}

/** Đọc tên file theo mẫu hopam_kieu_so.wav, ví dụ Am_dung_03.wav. */
export function parseClipName(file: string): { label: string; kind: string } | null {
  const base = file.replace(/\.[^.]+$/, '');
  const parts = base.split('_');
  if (parts.length < 2 || !CHORDS_BY_NAME.has(parts[0])) return null;
  return { label: parts[0], kind: parts[1] };
}

const templates = ALL_CHORDS.map(buildTemplate);

export function evaluate(clips: Clip[], difficulty: Difficulty = DIFFICULTIES[1]): Summary {
  const results: ClipResult[] = clips.map((clip) => {
    const r = analyzeSamples(clip.samples, clip.label, { sampleRate: clip.sampleRate, templates, difficulty });
    return { clip, accepted: r.success, heard: r.topVote };
  });
  const confusion = new Map<string, Map<string, number>>();
  for (const r of results) {
    const row = confusion.get(r.clip.label) ?? new Map<string, number>();
    const h = r.heard ?? '(không rõ)';
    row.set(h, (row.get(h) ?? 0) + 1);
    confusion.set(r.clip.label, row);
  }
  const correct = results.filter((r) => r.clip.kind === 'dung');
  const acceptRate = correct.length ? correct.filter((r) => r.accepted).length / correct.length : 0;
  return { difficulty, results, acceptRate, confusion };
}

/** Bộ bản tổng hợp của toàn bộ thư viện hợp âm, dùng làm bài kiểm tra tự động. */
export function syntheticClips(sampleRate = 48000, seed = 1): Clip[] {
  const rand = mulberry32(seed);
  return ALL_CHORDS.map((ch) => ({
    name: `${ch.name}_dung_tonghop`,
    label: ch.name,
    kind: 'dung',
    samples: renderChord(ch, sampleRate, { seconds: 2, rand }),
    sampleRate,
  }));
}
