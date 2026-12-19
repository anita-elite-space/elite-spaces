// Progress through the space form: done steps show ✓, the current one is highlighted; any step can be opened.
// Before the space exists (Add a space), only step 1 is active.
import Link from 'next/link';
import type { OwnerSpace } from '@elite/shared';
import { SPACE_STEPS, stepPath } from '@/lib/spaceSteps';

export function SpaceStepBar({ space, current }: { space?: OwnerSpace; current: number }) {
  return (
    <nav aria-label="Steps" className="space-steps">
      <ol>
        {SPACE_STEPS.map((st) => {
          const done = space ? st.n !== current && st.done(space) && st.n < SPACE_STEPS.length : false;
          const cls = `${st.n === current ? 'now' : ''} ${done ? 'done' : ''}`.trim();
          const content = (
            <>
              <span className="dot" aria-hidden>{done ? '✓' : st.n}</span>
              <span className="label">{st.label}{st.optional ? <span className="faint"> (optional)</span> : null}</span>
            </>
          );
          return (
            <li key={st.n} className={cls} aria-current={st.n === current ? 'step' : undefined}>
              {space && st.n !== current ? <Link href={stepPath(space.id, st.n)}>{content}</Link> : <span className="step-off">{content}</span>}
            </li>
          );
        })}
      </ol>
      <p className="faint space-steps-count">Step {current} of {SPACE_STEPS.length}: {SPACE_STEPS[current - 1].label}</p>
    </nav>
  );
}
