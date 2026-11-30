import * as fs from 'fs';
import * as path from 'path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/**
 * Writes results/results.csv: one row per test with the test case ID, merchant and a
 * tracker-style result (Pass / Fail / Not run / Manual check), ready to paste into the QA sheet.
 */
class CsvReporter implements Reporter {
  private rows: string[][] = [];
  private outputFile: string;

  constructor(options: { outputFile?: string } = {}) {
    this.outputFile = options.outputFile || 'results/results.csv';
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (test.parent.project()?.name === 'setup') return;
    const id = (test.title.match(/^([A-Z]+(?:-[A-Z]+)?-\d+[A-Z]?(?: \(app\))?)/) || [])[1] || '';
    const titlePath = test.titlePath();
    const merchant = (titlePath.find((t) => t.startsWith('@ ')) || '').replace(/^@ /, '');
    const manual = test.annotations.find((a) => a.type === 'manual');
    const skip = test.annotations.find((a) => a.type === 'skip' || a.type === 'fixme');
    let status: string;
    if (result.status === 'passed') status = 'Pass';
    else if (result.status === 'skipped') status = manual ? 'Manual check' : 'Not run';
    else if (result.status === 'interrupted') status = 'Not run';
    else status = 'Fail';
    const notes = test.annotations.filter((a) => a.type === 'note').map((a) => a.description).join(' | ');
    const why =
      status === 'Fail'
        ? (result.error?.message || '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 3).join(' ')
        : status !== 'Pass'
          ? (manual?.description || skip?.description || '')
          : '';
    this.rows.push([
      id,
      merchant || 'Primary merchant',
      test.title.replace(id, '').trim(),
      status,
      [notes, why].filter(Boolean).join(' | '),
      (result.duration / 1000).toFixed(1),
      new Date(result.startTime).toISOString(),
    ]);
  }

  onEnd(_result: FullResult) {
    if (!this.rows.length) return;
    const header = ['Test case ID', 'Merchant', 'Scenario', 'Result', 'Notes', 'Duration (s)', 'Run at (UTC)'];
    const esc = (v: string) => '"' + String(v).replace(/"/g, '""') + '"';
    fs.mkdirSync(path.dirname(this.outputFile), { recursive: true });
    fs.writeFileSync(this.outputFile, '﻿' + [header, ...this.rows].map((r) => r.map(esc).join(',')).join('\n'), 'utf8');
    const count = (s: string) => this.rows.filter((r) => r[3] === s).length;
    // eslint-disable-next-line no-console
    console.log(
      `\nSlice360 results: ${count('Pass')} Pass · ${count('Fail')} Fail · ${count('Not run')} Not run · ${count('Manual check')} Manual check  →  ${this.outputFile}`,
    );
  }

  printsToStdio() {
    return false;
  }
}

export default CsvReporter;
