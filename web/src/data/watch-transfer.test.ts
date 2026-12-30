import { describe, expect, it } from 'vitest';
import { WatchTransfer } from './watch-transfer';
import { planImportFromText } from './deduplicate';

// Captured from the Lite Wearable exportFrame implementation.
const first = 'WP1|12345678|0|3|43398|[["wp-0",0,[2,30,120,1798536600000,1798536600,null,null,1,1]],["wp-1",0,[2,31,120,1798536601000,1798536601,null,null,1,1]]]';
const last = 'WP1|12345678|2|3|12319|[["wp-2",0,[2,32,120,1798536602000,1798536602,null,null,1,1]]]';

describe('WP1 watch transfer', () => {
  it('waits for missing pages and restores record order, ID provenance and raw time', () => {
    const transfer = new WatchTransfer();
    transfer.accept(last);
    transfer.accept(last);
    expect(transfer.count).toBe(1);
    expect(() => transfer.toJSONText()).toThrow('尚未收齐');
    transfer.accept(first);
    const result = planImportFromText(transfer.toJSONText(), 'watch', []);
    if (!result.ok) throw new Error(result.report.fatalError);
    expect(result.plan.mergedRecords.map(row => row.id)).toEqual(['wp-0', 'wp-1', 'wp-2']);
    expect(result.plan.mergedRecords[2].timestamp_raw).toBe(1798536602);
    expect(result.plan.mergedIdOrigins['wp-0']).toBe('id_key');
  });

  it('rejects another batch or a changed payload without losing received rows', () => {
    const transfer = new WatchTransfer();
    transfer.accept(last);
    expect(() => transfer.accept(first.replace('12345678|0|3|43398', '87654321|0|3|43314'))).toThrow('批次不同');
    expect(() => transfer.accept(first.replace('120', '122'))).toThrow('校验失败');
    expect(transfer.count).toBe(1);
    transfer.accept(first);
    expect(transfer.count).toBe(3);
  });
});

it('restores ten 7-decimal fixes and millisecond timestamps from one WP2 page', () => {
  const transfer = new WatchTransfer();
  const page = 'WP2|12345678|0|10|39641|J7RPaYDgl7MNgML+ogKO7q7ACBA3cpB/2gSiBdKOAoyKAxA33waR2gTECtKOAoyKAxA3cIjz3AQW0o4CjIoDEDffi1DaBLgF0o4CjIoDEDelcHPaBNoK0o4CjIoDEDfJMZjcBCzSjgKMigMQN28br9oEzgXSjgKMigMQN7qKO9oE8ArSjgKMigMQN9ae+dwEQtKOAoyKAxA';
  transfer.accept(page);
  transfer.accept(page);
  expect(transfer.count).toBe(10);
  const rows = JSON.parse(transfer.toJSONText()).records;
  for (let i = 0; i < 10; i++) {
    const ms = 1798502400000 + i * 301337;
    expect(rows[i]).toMatchObject({
      latitude: (305123456 + i * 17321) / 1e7,
      longitude: (1141234567 + i * 25222) / 1e7,
      timestamp_raw: ms, recorded_at: new Date(ms).toISOString(),
      accuracy_m: 8, altitude_m: null
    });
  }
});
