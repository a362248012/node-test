import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog } from './Dialog';
import { ErrorSummary, Field, Tabs, fieldA11y } from './ui';

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        打开对话框
      </button>
      <Dialog
        open={open}
        title="测试对话框"
        description="对话框说明"
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)}>
              取消
            </button>
            <button type="button">确认</button>
          </>
        }
      >
        <label htmlFor="dialog-input">名称</label>
        <input id="dialog-input" />
      </Dialog>
    </div>
  );
}

describe('可访问性交互基线', () => {
  it('对话框具备可访问名称、焦点进入与约束、Esc 关闭并恢复焦点', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);
    const trigger = screen.getByRole('button', { name: '打开对话框' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: '测试对话框' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('对话框说明')).toBeInTheDocument();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    // Tab 焦点约束在对话框内
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('Tabs 支持方向键与 Home/End 切换', async () => {
    const user = userEvent.setup();
    function TabsHarness() {
      const [value, setValue] = useState('a');
      return (
        <Tabs
          ariaLabel="测试页签"
          value={value}
          onChange={setValue}
          items={[
            { key: 'a', label: '第一项' },
            { key: 'b', label: '第二项' },
            { key: 'c', label: '第三项' },
          ]}
        />
      );
    }
    render(<TabsHarness />);
    expect(screen.getByRole('tablist', { name: '测试页签' })).toBeInTheDocument();
    const first = screen.getByRole('tab', { name: '第一项' });
    first.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: '第二项' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: '第三项' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: '第一项' })).toHaveAttribute('aria-selected', 'true');
  });

  it('表单标签、必填、错误与帮助信息通过 aria 属性关联，错误摘要可聚焦', () => {
    function FieldHarness() {
      return (
        <form>
          <Field id="a11y-name" label="名称" required hint="请输入名称" error="名称必填">
            <input
              {...fieldA11y('a11y-name', { required: true, hint: '请输入名称', error: '名称必填' })}
            />
          </Field>
          <ErrorSummary errors={{ 'a11y-name': '名称必填' }} />
        </form>
      );
    }
    render(<FieldHarness />);
    const input = screen.getByLabelText(/名称/);
    expect(input).toBeRequired();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'a11y-name-hint a11y-name-error');
    expect(document.getElementById('a11y-name-hint')).toHaveTextContent('请输入名称');
    expect(document.getElementById('a11y-name-error')).toHaveTextContent('名称必填');
    const summary = document.querySelector('.error-summary') as HTMLElement;
    expect(summary).toHaveAttribute('role', 'alert');
    expect(summary).toHaveFocus();
    expect(summary.querySelector('a')).toHaveAttribute('href', '#a11y-name');
  });
});
