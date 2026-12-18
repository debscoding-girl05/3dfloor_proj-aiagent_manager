import { computed, Injectable, signal } from '@angular/core';
import { readProjects, type StudioProject } from './studio-source';

/** Studio mode's projects (one per floor), as the database last reported them. */
@Injectable({ providedIn: 'root' })
export class StudioProjects {
  private readonly state = signal<readonly StudioProject[]>(readProjects([]));

  /** The projects, lowest floor first. */
  readonly projects = this.state.asReadonly();

  /** Each project by its floor. */
  readonly byFloor = computed(() => new Map(this.state().map((p) => [p.floor, p])));

  /**
   * Replaces the projects.
   *
   * @param projects - The projects from the database.
   */
  set(projects: readonly StudioProject[]): void {
    this.state.set(projects);
  }
}
