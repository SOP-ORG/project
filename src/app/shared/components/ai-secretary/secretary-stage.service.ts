import { Injectable, signal } from '@angular/core';

export type DockEdge = 'bottom' | 'left' | 'right';
export type CueKind = 'hello' | 'grip' | 'hurt' | 'peek' | 'fly' | 'giggle' | 'spin' | 'pull';

export interface Cue {
  kind: CueKind;
  at: number;
  ms: number;
}

/**
 * حالة «المسرح» المشتركة بين طبقة السحب (التي تحرّك اللوحة) والشخصية 3D (التي تمثّل):
 * على أي حافة هي الآن، وأي إشارة تمثيلية تعمل (تسليم، تمسّك بالحافة، ألم).
 */
@Injectable({ providedIn: 'root' })
export class SecretaryStageService {
  readonly centerRequest = signal(0);
  readonly hideRequest = signal(0);
  /** الحافة التي تطلّ منها برأسها، أو null إن كانت ظاهرة بالكامل. */
  readonly edge = signal<DockEdge | null>(null);
  readonly cue = signal<Cue | null>(null);
  /** سرعة السحب الحالية (بكسل/ملّي ثانية) لتتأثر الشخصية بالقصور الذاتي؛ تخبو وحدها. */
  readonly drag = { vx: 0, vy: 0, at: 0 };

  play(kind: CueKind, ms: number): void {
    this.cue.set({ kind, at: performance.now(), ms });
  }

  /** زاوية دوران الشخصية بالراديان (الرأس يتجه نحو داخل الشاشة). */
  angle(): number {
    const e = this.edge();
    return e === 'right' ? -Math.PI / 2 : e === 'left' ? Math.PI / 2 : 0;
  }
}
