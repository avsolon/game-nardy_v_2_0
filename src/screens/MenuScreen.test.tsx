// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SprintHUD from '../components/SprintHUD';
import { SprintBackgammonMode } from '../game/sprint';
import GameScreen from './GameScreen';
import MenuScreen from './MenuScreen';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(cleanup);

describe('variant selection in the main menu', () => {
  const props = () => ({
    onPlay: vi.fn(), onOnline: vi.fn(), onShop: vi.fn(), onSettings: vi.fn(), onRules: vi.fn(),
  });

  it('defaults to long nardy, then switches both local play actions to sprint', () => {
    const handlers = props();
    render(<MenuScreen {...handlers} />);

    const long = screen.getByRole('button', { name: /Длинные нарды/i });
    const sprint = screen.getByRole('button', { name: /Спринт-нарды/i });
    expect(long.getAttribute('aria-pressed')).toBe('true');
    expect(sprint.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(sprint);
    expect(long.getAttribute('aria-pressed')).toBe('false');
    expect(sprint.getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('button', { name: /Онлайн/i }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Два игрока/i }));
    expect(handlers.onPlay).toHaveBeenCalledWith(expect.objectContaining({ mode: 'hotseat', variant: 'sprint' }));
    fireEvent.click(screen.getByRole('button', { name: /Игра с компьютером/i }));
    expect(screen.getByRole('heading', { name: 'Спринт-нарды' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Начать' }));
    expect(handlers.onPlay).toHaveBeenCalledWith(expect.objectContaining({ mode: 'ai', variant: 'sprint' }));
  });
});

describe('sprint HUD', () => {
  it('shows both clocks and updates the match score', () => {
    let now = 0;
    const mode = new SprintBackgammonMode({}, () => now, false);
    try {
      render(<SprintHUD mode={mode} />);
      expect(screen.getAllByText('08:00')).toHaveLength(2);
      expect(screen.getByText('0 : 0')).toBeTruthy();
      act(() => {
        mode.timer.startTurn('white');
        now = 1000;
        mode.timer.update();
      });
      expect(screen.getByText('07:59')).toBeTruthy();
      act(() => {
        mode.finishGame('white', 'cox');
      });
      expect(screen.getByText('3 : 0')).toBeTruthy();
    } finally {
      mode.dispose();
    }
  });

  it('mounts the full sprint board with compact clocks and a break control', () => {
    class ResizeObserverMock {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    const mode = new SprintBackgammonMode({}, undefined, false);
    try {
      render(
        <GameScreen
          config={{ mode: 'hotseat', variant: 'sprint', humanColor: 'white', difficulty: 'normal', sprint: mode }}
          portrait={false}
          onExit={vi.fn()}
          onRestart={vi.fn()}
        />,
      );
      expect(screen.getAllByText('08:00')).toHaveLength(2);
      expect(screen.getByText('0 : 0')).toBeTruthy();
      expect((screen.getByRole('button', { name: 'Перерыв' }) as HTMLButtonElement).disabled).toBe(true);
    } finally {
      cleanup();
      mode.dispose();
      vi.unstubAllGlobals();
    }
  });

  it('keeps long and short games free of the sprint HUD', () => {
    class ResizeObserverMock {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    try {
      for (const variant of ['long', 'short'] as const) {
        render(
          <GameScreen
            config={{ mode: 'hotseat', variant, humanColor: 'white', difficulty: 'normal' }}
            portrait={false}
            onExit={vi.fn()}
            onRestart={vi.fn()}
          />,
        );
        expect(screen.queryByText('0 : 0')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Перерыв' })).toBeNull();
        cleanup();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});