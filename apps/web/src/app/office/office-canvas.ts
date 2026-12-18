import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ConfigStore } from '../core/config-store';
import { OfficeStore } from '../core/office-store';
import { STRINGS } from '../core/strings';
import { lowPowerDevice, webglRenderer } from '../core/webgl';
import type { OfficeScene, ViewMode } from '../scene/render/office-scene';
import type { StudioFloor } from '../scene/render/studio-dressing';
import type { WalkInput } from '../scene/walk';
import { STUDIO_CAST } from '../scene/character';

/** Loading, drawing, or failed (the page then shows the list view). */
export type SceneState = 'loading' | 'ready' | 'failed';

/**
 * The 3D office (W1–W4, W8–W10). Wraps the framework-agnostic scene: it loads
 * the Three.js code on demand, so the overlay renders first, and feeds the scene
 * the store's view. The scene runs its own render loop, outside Angular.
 */
@Component({
  selector: 'hf-office-canvas',
  template: `
    <div #stage class="absolute inset-0"></div>
    <div
      #labels
      class="hf-labels pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    ></div>
    @if (state() === 'loading') {
      <p class="hf-loading absolute inset-0 grid place-items-center font-mono text-sm">
        {{ strings.loading }}
      </p>
    }
    @if (showHint()) {
      <p
        class="pointer-events-none hf-glass absolute start-6 bottom-6 hidden px-3 py-1.5 font-mono text-xs text-foreground sm:block"
      >
        {{ strings.hint }}
      </p>
    }
  `,
  host: {
    class: 'hf-stage relative isolate block overflow-hidden',
    '[attr.data-state]': 'state()',
  },
})
export class OfficeCanvas {
  /** Whether to show the camera hint. */
  readonly showHint = input(true);

  /** Studio mode: the daylight building, titled. */
  readonly studio = input<string | undefined>(undefined);

  /** Studio mode: the floors' numbers, projects and colours. */
  readonly floors = input<readonly StudioFloor[]>([]);

  /** The floor shown with the building cut away above it, or all floors. */
  readonly focusFloor = input<number | undefined>(undefined);

  /** Orbit the model, or walk a floor in first person. */
  readonly viewMode = input<ViewMode>('orbit');

  /** Emitted when the 3D office can't be drawn. */
  readonly failed = output();

  protected readonly strings = STRINGS.scene;
  protected readonly state = signal<SceneState>('loading');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly labels = viewChild.required<ElementRef<HTMLElement>>('labels');
  private readonly store = inject(OfficeStore);
  private readonly configStore = inject(ConfigStore);
  private readonly scene = signal<OfficeScene | undefined>(undefined);
  private destroyed = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.scene()?.dispose();
    });
    afterNextRender(() => {
      void this.start();
    });
    effect(() => {
      const scene = this.scene();
      const config = this.configStore.config();
      const view = this.store.view();
      if (scene !== undefined && config !== undefined) scene.update(view, config);
    });
    effect(() => {
      this.scene()?.setFloors(this.floors());
    });
    effect(() => {
      const scene = this.scene();
      const floor = this.focusFloor();
      const mode = this.viewMode();
      if (scene === undefined) return;
      scene.setViewMode(mode);
      scene.focus(floor);
    });
  }

  /**
   * Presses or releases a walk control from the on-screen pad.
   *
   * @param direction - Which way.
   * @param held - Whether it is held.
   */
  walk(direction: keyof WalkInput, held: boolean): void {
    this.scene()?.setWalkInput(direction, held);
  }

  private async start(): Promise<void> {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    try {
      const { createOfficeScene } = await import('../scene/render/office-scene');
      const scene = await createOfficeScene({
        stage: this.stage().nativeElement,
        labels: this.labels().nativeElement,
        baseUrl: document.baseURI,
        reducedMotion: motion.matches,
        lowPower: lowPowerDevice((query) => window.matchMedia(query), webglRenderer()),
        ...(this.studio() === undefined
          ? {}
          : { studio: { title: this.studio() ?? '' }, cast: STUDIO_CAST }),
        onPick: (key) => {
          this.store.selected.set(key);
        },
      });
      if (this.destroyed) {
        scene.dispose();
        return;
      }
      motion.addEventListener('change', (event) => {
        scene.setReducedMotion(event.matches);
      });
      this.scene.set(scene);
      this.state.set('ready');
    } catch (error) {
      console.error(error);
      this.state.set('failed');
      this.failed.emit();
    }
  }
}
