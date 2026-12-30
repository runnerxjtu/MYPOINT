import { createClient } from '@supabase/supabase-js';
import { recordsContentEquals } from '../data/deduplicate';
import type { WaypointRecord } from '../data/schema';
import type { StoredImportState } from './storage';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloud = url && key ? createClient(url, key, {
  auth: { detectSessionInUrl: false }
}) : null;

export async function readCloud(userId: string): Promise<StoredImportState> {
  if (!cloud) throw new Error('云端尚未配置');
  const records: WaypointRecord[] = [];
  const idOrigins: Record<string, string> = Object.create(null);
  let cursor: string | undefined;
  for (;;) {
    let query = cloud.from('waypoint_records').select('record_id, payload, origin')
      .eq('user_id', userId).order('record_id').limit(500);
    if (cursor !== undefined) query = query.gt('record_id', cursor);
    const { data, error } = await query;
    if (error) throw new Error('读取失败，请检查网络、登录状态和数据表权限。');
    if (!data.length) break;
    for (const row of data) {
      records.push(row.payload);
      idOrigins[row.record_id] = row.origin;
    }
    cursor = data[data.length - 1].record_id;
  }
  return { records, idOrigins };
}

export async function backup(userId: string, state: StoredImportState) {
  if (!cloud) throw new Error('云端尚未配置');
  for (let i = 0; i < state.records.length; i += 250) {
    const rows = state.records.slice(i, i + 250).map(record => ({
      user_id: userId, record_id: record.id, payload: record,
      origin: state.idOrigins[record.id] ?? 'imported_file'
    }));
    const { error } = await cloud.from('waypoint_records')
      .upsert(rows, { onConflict: 'user_id,record_id', ignoreDuplicates: true });
    if (error) throw new Error('备份未完成，请保留本地记录，检查登录和表权限后重试。');
  }
  const saved = await readCloud(userId);
  const byId = new Map(saved.records.map(record => [record.id, record]));
  const verified = state.records.filter(record => {
    const remote = byId.get(record.id);
    return remote && recordsContentEquals(record, remote);
  }).length;
  if (verified !== state.records.length) {
    throw new Error('有 ' + (state.records.length - verified) + ' 条缺失或内容冲突，请保留本地备份并核对。');
  }
  return '已核对云端备份，共 ' + verified + ' 条。';
}
