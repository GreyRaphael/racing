export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
  resetPressed: boolean;
  pausePressed: boolean;
  mutePressed: boolean;
  useItemPressed?: boolean;
}

export class InputSystem {
  readonly state: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    drift: false,
    resetPressed: false,
    pausePressed: false,
    mutePressed: false,
    useItemPressed: false,
  };
  private readonly heldKeys = new Set<string>();
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const key = this.normalizeKey(event);
    if (['w', 'a', 's', 'd', 'e', 'r', 'p', 'm', 'escape', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      event.preventDefault();
    }
    if (!event.repeat) {
      if (key === 'r') this.state.resetPressed = true;
      if (key === 'escape' || key === 'p') this.state.pausePressed = true;
      if (key === 'm') this.state.mutePressed = true;
      if (key === 'e' || key === 'shift') this.state.useItemPressed = true;
    }
    this.heldKeys.add(key);
    this.sync();
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.heldKeys.delete(this.normalizeKey(event));
    this.sync();
  };

  private readonly onBlur = (): void => {
    this.heldKeys.clear();
    this.sync();
  };

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.heldKeys.clear();
  }

  consumeReset(): boolean {
    const pressed = this.state.resetPressed;
    this.state.resetPressed = false;
    return pressed;
  }

  consumePause(): boolean {
    const pressed = this.state.pausePressed;
    this.state.pausePressed = false;
    return pressed;
  }

  consumeMute(): boolean {
    const pressed = this.state.mutePressed;
    this.state.mutePressed = false;
    return pressed;
  }

  consumeUseItem(): boolean {
    const pressed = Boolean(this.state.useItemPressed);
    this.state.useItemPressed = false;
    return pressed;
  }

  private normalizeKey(event: KeyboardEvent): string {
    const key = event.key.toLowerCase();
    return event.code.toLowerCase() === 'space' || key === 'space' || key === 'spacebar' ? ' ' : key;
  }

  private sync(): void {
    this.state.throttle = this.heldKeys.has('w') || this.heldKeys.has('arrowup');
    this.state.brake = this.heldKeys.has('s') || this.heldKeys.has('arrowdown');
    this.state.left = this.heldKeys.has('a') || this.heldKeys.has('arrowleft');
    this.state.right = this.heldKeys.has('d') || this.heldKeys.has('arrowright');
    this.state.drift = this.heldKeys.has(' ');
  }
}
