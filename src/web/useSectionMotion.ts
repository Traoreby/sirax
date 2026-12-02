import { useEffect } from 'react';
import type { RefObject } from 'react';

export function useSectionMotion(main: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = main.current;
    if (!root || !('IntersectionObserver' in window)) return;

    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const lead = 56;
    const observer = new IntersectionObserver((entries, activeObserver) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        activeObserver.unobserve(target);
        if (motion.matches && !target.matches(':focus-within')) target.classList.add('section-enter');
      }
    }, { rootMargin: '0px 0px ' + lead + 'px 0px' });

    for (const section of root.querySelectorAll(':scope > .section > .wrap')) {
      if (section.getBoundingClientRect().top > window.innerHeight + lead) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [main]);
}
