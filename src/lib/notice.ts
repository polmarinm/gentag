/** Something that went wrong while the learner was doing something else: said once, without getting in the way. */
let listener: ((message: string) => void) | null = null;

export function onNotice(show: (message: string) => void) {
  listener = show;
  return () => {
    if (listener === show) listener = null;
  };
}
export const notify = (message: string) => listener?.(message);
