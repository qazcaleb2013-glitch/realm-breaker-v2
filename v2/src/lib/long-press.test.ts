import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLongPressController, DEFAULT_LONG_PRESS_MS } from "@/lib/long-press";

function makeTarget(matchedSelector?: string) {
  return {
    closest: (selector: string) => {
      if (!matchedSelector) return null;
      return selector.includes(matchedSelector) ? {} : null;
    },
  };
}

describe("createLongPressController 長按手勢與捲動取消", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("按住達 400ms 觸發長按並呼叫震動回饋", () => {
    const onLongPress = vi.fn();
    const vibrate = vi.fn();
    const states: boolean[] = [];

    const ctrl = createLongPressController({
      onLongPress,
      vibrate,
      onPressingChange: (p) => states.push(p),
    });

    ctrl.onPointerDown({ pointerId: 1, button: 0, clientX: 120, clientY: 200, target: makeTarget() });
    expect(ctrl.isPressing()).toBe(true);

    vi.advanceTimersByTime(DEFAULT_LONG_PRESS_MS - 1);
    expect(onLongPress).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(15);
    expect(ctrl.isPressing()).toBe(false);
    expect(states).toEqual([true, false]);
  });

  it("提前放開時取消長按，不影響原本點擊", () => {
    const onLongPress = vi.fn();
    const ctrl = createLongPressController({ onLongPress, vibrate: vi.fn() });

    ctrl.onPointerDown({ pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    vi.advanceTimersByTime(250);
    ctrl.onPointerUp();
    vi.advanceTimersByTime(500);

    expect(onLongPress).not.toHaveBeenCalled();
    const preventDefault = vi.fn();
    expect(ctrl.onClickCapture({ preventDefault })).toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("捲動拖曳位移超過容許距離時取消長按；微小抖動不取消", () => {
    const onLongPress = vi.fn();
    const ctrl = createLongPressController({ onLongPress, vibrate: vi.fn() });

    // 位移超過 10px：取消
    ctrl.onPointerDown({ pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    ctrl.onPointerMove({ pointerId: 1, clientX: 100, clientY: 118 });
    vi.advanceTimersByTime(500);
    expect(onLongPress).not.toHaveBeenCalled();

    // 位移在 10px 以內：正常觸發
    ctrl.onPointerDown({ pointerId: 2, button: 0, clientX: 100, clientY: 100 });
    ctrl.onPointerMove({ pointerId: 2, clientX: 104, clientY: 104 });
    vi.advanceTimersByTime(400);
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it("pointercancel、pointerleave、scroll 都會立即取消長按", () => {
    const onLongPress = vi.fn();
    const ctrl = createLongPressController({ onLongPress, vibrate: vi.fn() });

    ctrl.onPointerDown({ pointerId: 1, button: 0, clientX: 50, clientY: 50 });
    ctrl.onPointerCancel();
    vi.advanceTimersByTime(450);

    ctrl.onPointerDown({ pointerId: 2, button: 0, clientX: 50, clientY: 50 });
    ctrl.onPointerLeave();
    vi.advanceTimersByTime(450);

    ctrl.onPointerDown({ pointerId: 3, button: 0, clientX: 50, clientY: 50 });
    ctrl.onScroll();
    vi.advanceTimersByTime(450);

    expect(onLongPress).not.toHaveBeenCalled();
    expect(ctrl.isPressing()).toBe(false);
  });

  it("長按觸發後吞掉緊接的 click 與 contextmenu，避免誤觸原點擊或系統選單", () => {
    let clock = 1000;
    const onLongPress = vi.fn();
    const ctrl = createLongPressController({
      onLongPress,
      vibrate: vi.fn(),
      now: () => clock,
    });

    ctrl.onPointerDown({ pointerId: 1, button: 0, clientX: 80, clientY: 80 });
    // 按住期間抑制系統長按選單
    const ctxDuring = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    expect(ctrl.onContextMenu(ctxDuring)).toBe(true);
    expect(ctxDuring.preventDefault).toHaveBeenCalledTimes(1);

    clock = 1400;
    vi.advanceTimersByTime(400);
    expect(onLongPress).toHaveBeenCalledTimes(1);

    // 放開後緊接的 click 應被吞掉
    clock = 1450;
    const clickEv = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    expect(ctrl.onClickCapture(clickEv)).toBe(true);
    expect(clickEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(clickEv.stopPropagation).toHaveBeenCalledTimes(1);

    // 之後的一般點擊恢復正常
    clock = 2100;
    const laterClick = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    expect(ctrl.onClickCapture(laterClick)).toBe(false);
    expect(laterClick.preventDefault).not.toHaveBeenCalled();
  });

  it("內部按鈕與輸入框不觸發長按，保留原本點擊與編輯行為", () => {
    const onLongPress = vi.fn();
    const ctrl = createLongPressController({ onLongPress, vibrate: vi.fn() });

    for (const sel of ["button", "input", "select", "textarea", "a", '[data-no-long-press="true"]']) {
      ctrl.onPointerDown({
        pointerId: 1,
        button: 0,
        clientX: 40,
        clientY: 40,
        target: makeTarget(sel),
      });
      vi.advanceTimersByTime(450);
    }

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("disabled 為 true 或右鍵按下時不啟動長按", () => {
    const onLongPress = vi.fn();
    const disabledCtrl = createLongPressController({ onLongPress, disabled: true, vibrate: vi.fn() });
    disabledCtrl.onPointerDown({ pointerId: 1, button: 0, clientX: 10, clientY: 10 });
    vi.advanceTimersByTime(500);
    expect(onLongPress).not.toHaveBeenCalled();

    const rightClickCtrl = createLongPressController({ onLongPress, vibrate: vi.fn() });
    rightClickCtrl.onPointerDown({ pointerId: 2, button: 2, clientX: 10, clientY: 10 });
    vi.advanceTimersByTime(500);
    expect(onLongPress).not.toHaveBeenCalled();
  });
});
