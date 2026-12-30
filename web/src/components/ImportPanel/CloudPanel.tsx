import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { buildExportPackage } from '../../data/deduplicate';
import { backup, cloud, readCloud } from '../../services/cloud';
import type { StoredImportState } from '../../services/storage';

export function CloudPanel({ records, idOrigins, restore }: StoredImportState & {
  restore: (text: string) => void
}) {
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const active = useRef<string | undefined>(undefined);
  useEffect(() => {
    const subscription = cloud?.auth.onAuthStateChange((_, session) => {
      if (active.current !== session?.user.id) setStatus('');
      active.current = session?.user.id;
      setUser(session?.user ?? null);
    });
    return () => {
      active.current = undefined;
      subscription?.data.subscription.unsubscribe();
    };
  }, []);
  const client = cloud;
  if (!client) return null;

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setStatus('');
    const account = active.current;
    try {
      const message = await action();
      if (account === active.current) setStatus(message);
    } catch (error) {
      if (account === active.current) setStatus(error instanceof Error ? error.message : '连接失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  return <details className="cloud">
    <summary>Supabase 云备份 {user ? '· 已登录' : '· 登录'}</summary>
    {user ? <div className="cloud-actions">
      <span>{user.email} · 退出后本机仍保留导入记录</span>
      <button className="btn btn-primary" disabled={busy || !records.length}
        onClick={() => run(() => backup(user.id, { records, idOrigins }))}>
        备份本机全部 {records.length} 条到此账号
      </button>
      <button className="btn btn-secondary" disabled={busy} onClick={() => run(async () => {
        const saved = await readCloud(user.id);
        if (active.current !== user.id) return '';
        if (!saved.records.length) return '云端还没有记录';
        restore(JSON.stringify(buildExportPackage(saved.records, { idOrigins: saved.idOrigins })));
        return '';
      })}>预览并导入云端记录</button>
      <button className="btn btn-secondary" disabled={busy} onClick={() => run(async () => {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw new Error('退出失败，请重试');
        return '';
      })}>退出账号</button>
    </div> : <form className="cloud-actions" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void run(async () => {
        const { error } = await client.auth.signInWithPassword({
          email: String(form.get('email')).trim(), password: String(form.get('password'))
        });
        if (error) throw new Error('登录失败，请检查网络或 Supabase 用户邮箱和密码');
        return '';
      });
    }}>
      <input required name="email" type="email" autoComplete="username" placeholder="邮箱" aria-label="邮箱" />
      <input required name="password" type="password" autoComplete="current-password" placeholder="密码" aria-label="密码" />
      <button className="btn btn-primary" disabled={busy}>登录云备份</button>
    </form>}
    <div role="status">{busy ? '正在连接云端…' : status}</div>
  </details>;
}
