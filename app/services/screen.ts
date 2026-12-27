import { registerDestructor } from "@ember/destroyable";
import Service from "@ember/service";

/** Long enough to think about a hard part, and short enough to let the screen sleep after practice */
const STAY_ON_MS = 10 * 60 * 1000;

/**
 * Keeps the screen on while the user practices.
 *
 * The keys of a MIDI controller are no input for the operating system,
 * so without this the screen dims in the middle of a song.
 */
export default class ScreenService extends Service {
  #lock: WakeLockSentinel | undefined;
  #isRequesting = false;
  /** Runs while the screen has to stay on */
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(...args: ConstructorParameters<typeof Service>) {
    super(...args);

    const update = () => void this.#request();

    document.addEventListener("visibilitychange", update);

    registerDestructor(this, () => {
      document.removeEventListener("visibilitychange", update);
      this.#letSleep();
    });
  }

  /** Call this for each sign that the user practices. The screen stays on for some time after the last one. */
  keepOn() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(this.#letSleep, STAY_ON_MS);
    void this.#request();
  }

  #letSleep = () => {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    void this.#lock?.release();
    this.#lock = undefined;
  };

  /** The browser takes the lock away when the tab is hidden, so this also runs when the tab is back */
  async #request() {
    const hasLock = this.#lock?.released === false;

    if (this.#timer === undefined || hasLock || this.#isRequesting) return;
    if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;

    this.#isRequesting = true;

    try {
      const lock = await navigator.wakeLock.request("screen");

      // the time can be over before the browser answers
      if (this.#timer === undefined) void lock.release();
      else this.#lock = lock;
    } catch {
      // the browser can say no, for example when the battery is low
    } finally {
      this.#isRequesting = false;
    }
  }
}

declare module "@ember/service" {
  interface Registry {
    screen: ScreenService;
  }
}
