import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tooltips } from './Tooltips';

describe('tooltips', () => {
  it('names a button on hover and goes away on click', async () => {
    render(
      <>
        <button type="button">רענון</button>
        <button type="button" aria-label="מחיקה" />
        <Tooltips />
      </>,
    );
    const user = userEvent.setup();
    await user.hover(screen.getByRole('button', { name: 'רענון' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('רענון');
    await user.click(screen.getByRole('button', { name: 'רענון' }));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    await user.hover(screen.getByRole('button', { name: 'מחיקה' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('מחיקה');
  });

  it('stays quiet on column titles', async () => {
    render(
      <>
        <table>
          <thead>
            <tr>
              <th>
                <button type="button">עיר</button>
              </th>
            </tr>
          </thead>
        </table>
        <Tooltips />
      </>,
    );
    await userEvent.hover(screen.getByRole('button', { name: 'עיר' }));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});
