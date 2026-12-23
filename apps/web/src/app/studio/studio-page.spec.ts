import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StudioProjects } from '../core/studio-projects';
import { readProjects } from '../core/studio-source';
import { OfficeCanvas } from '../office/office-canvas';
import { StudioPage } from './studio-page';

/** Stands in for the 3D scene, which needs WebGL. */
@Component({ selector: 'hf-office-canvas', template: '' })
class CanvasStub {
  readonly showHint = input<boolean>();
  readonly studio = input<string>();
  readonly floors = input<unknown>();
  readonly focusFloor = input<number>();
  readonly viewMode = input<string>();
}

describe('StudioPage project card', () => {
  async function setup() {
    TestBed.overrideComponent(StudioPage, {
      remove: { imports: [OfficeCanvas] },
      add: { imports: [CanvasStub] },
    });
    TestBed.inject(StudioProjects).set(
      readProjects([
        { id: 'hq', data: { name: 'HQ', floor: 0, color: '#c9a86a', teams: ['PM'] } },
        { id: 'shop', data: { name: 'Shop', floor: 1, color: '#6ea8fe', teams: ['Products'] } },
      ]),
    );
    const fixture = TestBed.createComponent(StudioPage);
    const page = fixture.componentInstance as unknown as { pick(floor: number): void };
    const root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    const click = async (selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      await fixture.whenStable();
    };
    const pick = async (floor: number) => {
      page.pick(floor);
      await fixture.whenStable();
    };
    await pick(0);
    return { root, click, pick };
  }

  it('closes to a small button and opens again, moving focus along', async () => {
    const { root, click } = await setup();
    expect(root.querySelector('.hf-s-project h2')?.textContent).toBe('HQ');

    await click('.hf-s-close');
    expect(root.querySelector('.hf-s-project')).toBeNull();
    expect(document.activeElement).toBe(root.querySelector('.hf-s-reopen'));

    await click('.hf-s-reopen');
    expect(root.querySelector('.hf-s-project h2')?.textContent).toBe('HQ');
    expect(document.activeElement).toBe(root.querySelector('.hf-s-close'));
  });

  it('stays closed when another floor is picked', async () => {
    const { root, click, pick } = await setup();
    await click('.hf-s-close');
    await pick(1);
    expect(root.querySelector('.hf-s-project')).toBeNull();
    expect(root.querySelector('.hf-s-reopen')?.textContent).toContain('1');
  });
});
