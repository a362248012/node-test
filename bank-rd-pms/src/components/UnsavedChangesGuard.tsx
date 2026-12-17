import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { ConfirmDialog } from './Dialog';
import { useUnsavedRegistration } from '../hooks/useUnsavedChanges';

/**
 * 未保存表单保护：注册全局脏状态、路由离开拦截与浏览器关闭提示。
 * 仅在数据路由（HashRouter/MemoryRouter 等）下使用。
 */
export function UnsavedChangesGuard({
  dirty,
  description = '当前表单有未保存的修改，离开后这些修改将丢失。',
}: {
  dirty: boolean;
  description?: string;
}) {
  useUnsavedRegistration(dirty);
  const blocker = useBlocker(dirty);

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  if (blocker.state === 'blocked') {
    return (
      <ConfirmDialog
        open
        title="放弃未保存的修改？"
        danger
        confirmLabel="放弃修改并离开"
        cancelLabel="继续编辑"
        auditNote={null}
        onConfirm={() => blocker.proceed()}
        onCancel={() => blocker.reset()}
      >
        <p>{description}</p>
      </ConfirmDialog>
    );
  }
  return null;
}
