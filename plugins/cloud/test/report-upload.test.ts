import { describe, expect, it } from 'vitest';
import type { FeedbackReport } from '@iauti/platform';
import { ReportUploadFactory } from '../src';

describe('ReportUploadFactory', () => {
  const report = { id: 'r1' } as FeedbackReport;

  it('adds the install id only when the runtime knows it', () => {
    expect(ReportUploadFactory.of(report, 'install-1')).toEqual({ report, installId: 'install-1' });
    expect(ReportUploadFactory.of(report)).toEqual({ report });
    expect(ReportUploadFactory.of(report, '')).toEqual({ report });
  });
});
