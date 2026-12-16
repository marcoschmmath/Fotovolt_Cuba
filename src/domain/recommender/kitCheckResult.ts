import type { Recommendation } from './recommend';

export type KitCheckResult =
  | {
      kind: 'passed';
      dailyKwh: number;
      continuousW: number;
      peakW: number;
      blackoutPassed: boolean;
      blackoutRequired: boolean;
    }
  | {
      kind: 'failed';
      reason: string;
      recommendations: Recommendation[];
    }
  | {
      kind: 'error';
      message: string;
    };
