import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * True once the element behind the returned ref is within about a screen of the viewport. It stays
 * true afterwards, and is true at once where IntersectionObserver is missing (jsdom, old browsers),
 * so nothing waits on an observer that cannot fire.
 */
export function useNearViewport<T extends Element>(rootMargin = '800px 0px'): [RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (near || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near, rootMargin]);
  return [ref, near];
}
