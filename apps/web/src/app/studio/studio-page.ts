import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { OfficeStore } from '../core/office-store';
import { StudioProjects } from '../core/studio-projects';
import { studioFloors } from '../core/studio-source';
import { OfficeCanvas } from '../office/office-canvas';
import { RobotCard } from '../overlay/robot-card';
import type { ViewMode } from '../scene/render/office-scene';
import type { WalkInput } from '../scene/walk';

/** The title on the roof and in the header. */
export const STUDIO_TITLE = "Deb's Agent Studio";

const PAD: readonly { dir: keyof WalkInput; label: string; area: string }[] = [
  { dir: 'forward', label: 'Forward', area: 'up' },
  { dir: 'left', label: 'Left', area: 'left' },
  { dir: 'back', label: 'Back', area: 'down' },
  { dir: 'right', label: 'Right', area: 'right' },
];

/**
 * Studio mode's page: the building full screen, with a few quiet controls on
 * top. An elevator rail picks a floor (cutting away the ones above), a switch
 * moves between the overview and walking a floor in first person, and an
 * agent's card opens when one is tapped. Everything else is left to the scene.
 */
@Component({
  selector: 'hf-studio-page',
  imports: [OfficeCanvas, RobotCard],
  template: `
    <main class="hf-studio" [class.hf-s-overview]="focus() === undefined">
      <hf-office-canvas
        class="hf-studio-stage"
        [showHint]="false"
        [studio]="title"
        [floors]="floors()"
        [focusFloor]="focus()"
        [viewMode]="view()"
      />

      <header class="hf-s-brand">
        <span class="hf-s-dot" [attr.data-state]="connection()" aria-hidden="true"></span>
        <h1>{{ title }}</h1>
        <p>
          <strong>{{ working() }}</strong> working <span aria-hidden="true">·</span>
          {{ total() }} agents
        </p>
      </header>

      <nav class="hf-s-elevator" aria-label="Floors">
        @for (f of floorsDown(); track f.floor) {
          <button
            type="button"
            [attr.aria-pressed]="focus() === f.floor"
            [attr.aria-label]="'Floor ' + f.floor + ', ' + f.name"
            [style.--hf-c]="f.color"
            (click)="pick(f.floor)"
          >
            <span class="hf-s-num">{{ f.floor }}</span>
            <span class="hf-s-name">{{ f.name }}</span>
          </button>
        }
        <button
          type="button"
          class="hf-s-all"
          [attr.aria-pressed]="focus() === undefined"
          aria-label="Whole building"
          [disabled]="view() === 'walk'"
          (click)="pick(undefined)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 21V5l7-3 7 3v16M9 9h1m4 0h1M9 13h1m4 0h1M9 17h1m4 0h1" />
          </svg>
        </button>
      </nav>

      <div class="hf-s-modes" role="group" aria-label="View">
        <button type="button" [attr.aria-pressed]="view() === 'orbit'" (click)="setView('orbit')">
          Overview
        </button>
        <button type="button" [attr.aria-pressed]="view() === 'walk'" (click)="setView('walk')">
          Walk
        </button>
      </div>

      @if (view() === 'walk') {
        <div class="hf-s-pad" role="group" aria-label="Move">
          @for (b of pad; track b.dir) {
            <button
              type="button"
              [attr.aria-label]="b.label"
              [style.grid-area]="b.area"
              (pointerdown)="move(b.dir, true)"
              (pointerup)="move(b.dir, false)"
              (pointerleave)="move(b.dir, false)"
              (pointercancel)="move(b.dir, false)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
            </button>
          }
        </div>
        <p class="hf-s-hint">Arrows or WASD to move · drag to look</p>
      }

      @if (project(); as p) {
        @if (cardOpen()) {
          <section class="hf-s-project" [style.--hf-c]="p.color" aria-live="polite">
            <header>
              <span class="hf-s-num">{{ p.floor }}</span>
              <h2>{{ p.name }}</h2>
              @if (p.status; as status) {
                <span class="hf-s-status" [attr.data-status]="status">{{ status }}</span>
              }
              <button
                #cardToggle
                type="button"
                class="hf-s-close"
                aria-label="Close project card"
                (click)="showCard(false)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </header>
            @if (p.summary; as summary) {
              <p>{{ summary }}</p>
            }
            @if (p.next; as next) {
              <p class="hf-s-next"><span>Next</span> {{ next }}</p>
            }
            <p class="hf-s-teams">{{ p.teams.join(' · ') }}</p>
            @if (p.links?.length) {
              <nav aria-label="Project links">
                @for (link of p.links; track link.url) {
                  <a [href]="link.url" target="_blank" rel="noopener noreferrer">{{
                    link.label
                  }}</a>
                }
              </nav>
            }
          </section>
        } @else {
          <button
            #cardToggle
            type="button"
            class="hf-s-reopen"
            [style.--hf-c]="p.color"
            [attr.aria-label]="'Show project card, ' + p.name"
            (click)="showCard(true)"
          >
            <span class="hf-s-num">{{ p.floor }}</span>
            Info
          </button>
        }
      }

      @if (selected(); as robot) {
        <div class="hf-s-card"><hf-robot-card [robot]="robot" /></div>
      }
    </main>
  `,
})
export class StudioPage {
  private readonly store = inject(OfficeStore);
  private readonly projects = inject(StudioProjects);
  private readonly injector = inject(Injector);
  private readonly canvas = viewChild(OfficeCanvas);
  private readonly cardToggle = viewChild<ElementRef<HTMLButtonElement>>('cardToggle');

  protected readonly title = STUDIO_TITLE;
  protected readonly pad = PAD;
  protected readonly focus = signal<number | undefined>(undefined);
  protected readonly view = signal<ViewMode>('orbit');
  /** Whether the project card is open. Once closed, it stays closed on every floor. */
  protected readonly cardOpen = signal(true);
  protected readonly connection = this.store.connection;
  protected readonly selected = this.store.selectedRobot;
  /** The project on the floor in view, for its card. */
  protected readonly project = computed(() => {
    const floor = this.focus();
    return floor === undefined ? undefined : this.projects.byFloor().get(floor);
  });
  protected readonly floors = computed(() => studioFloors(this.store.view().rooms));
  protected readonly floorsDown = computed(() => [...this.floors()].reverse());
  protected readonly total = computed(() => this.store.view().robots.length);
  protected readonly working = computed(
    () => this.store.view().robots.filter((r) => r.status === 'working').length,
  );

  /**
   * Shows one floor, or the whole building.
   *
   * @param floor - The floor, or `undefined` for all.
   */
  protected pick(floor: number | undefined): void {
    this.focus.set(this.focus() === floor && floor !== undefined ? undefined : floor);
    if (this.view() === 'walk' && this.focus() === undefined) this.focus.set(floor ?? 0);
  }

  /**
   * Switches between the overview and walking. Walking needs a floor: the one
   * shown, or the ground floor.
   *
   * @param mode - The view mode.
   */
  protected setView(mode: ViewMode): void {
    if (mode === 'walk' && this.focus() === undefined) this.focus.set(0);
    this.view.set(mode);
  }

  /**
   * Opens the project card, or folds it into a small button so it stops hiding
   * the building. Focus follows to the button that undoes it.
   *
   * @param open - Whether to show the card.
   */
  protected showCard(open: boolean): void {
    this.cardOpen.set(open);
    afterNextRender(() => this.cardToggle()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  /**
   * Holds or releases a movement button.
   *
   * @param dir - Which way.
   * @param held - Whether it is held.
   */
  protected move(dir: keyof WalkInput, held: boolean): void {
    this.canvas()?.walk(dir, held);
  }
}
