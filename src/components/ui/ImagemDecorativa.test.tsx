import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { ImagemDecorativa } from './ImagemDecorativa';

describe('ImagemDecorativa', () => {
  it('baixa por último, sem texto alternativo, e só aparece depois de carregar', () => {
    const { container } = render(<ImagemDecorativa src="/enfeite.webp" className="w-full" />);
    const img = container.querySelector('img')!;
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('fetchpriority', 'low');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveClass('img-decorativa', 'w-full');
    expect(img).not.toHaveClass('pronta');

    fireEvent.load(img);
    expect(img).toHaveClass('pronta');
  });

  it('repassa o onLoad de quem usa', () => {
    const onLoad = vi.fn();
    const { container } = render(<ImagemDecorativa src="/enfeite.webp" onLoad={onLoad} />);
    fireEvent.load(container.querySelector('img')!);
    expect(onLoad).toHaveBeenCalledTimes(1);
  });
});
